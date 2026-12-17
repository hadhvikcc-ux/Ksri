/* Ksri — WhatsApp-style messenger.
   Sign-in is Google only (web popup, or the native Google account
   picker on Android via @capacitor-firebase/authentication). Chats,
   calls and profiles are real: Cloud Firestore via www/firebase.js
   (window.KsriFirebase), with offline persistence. Local state
   (settings, notes, todos, events, reminders) lives in localStorage
   under key ksri_v1. If Firebase cannot be reached at boot, the app
   shows a plain connection error with a Retry button — there is no
   demo fallback and no fake content anywhere. */
'use strict';

var KEY = 'ksri_v1';
var AVATAR_COLORS = ['#BC6C4A', '#8A7B66', '#7C4DFF', '#FF7043', '#29B6F6', '#EC407A', '#FFA000', '#00ACC1'];
var EMOJIS = ['😀','😂','❤️','👍','🙏','😮','😢','😡','🎉','🔥','👏','😊','😍','🤔','👀','🥳','💯','🙌','😴','🤝','🌹','☕','🎂','✈️','⚽','🎵','📷','💡','👋','😎'];
var REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
var CANNED = [
  'Haha, nice one! 😄', 'Sounds good to me 👍', 'Let me check and get back to you.',
  'Absolutely! Let\'s do it.', 'Hmm, interesting… tell me more.', 'Okay, noted! ✅',
  'That works for me.', 'I was just thinking the same thing!', 'Give me 5 minutes ⏰',
  'Great idea! Let\'s go with that.'
];
var SMART_REPLIES = ['Sure! 👍', 'Sounds good', 'Let me check', 'Haha 😂', 'On my way!', 'Thanks! 🙏', 'Okay ✅', 'Call you later?'];
var TRANSLATE_DICT = {
  hi: { 'hello': 'नमस्ते', 'good morning': 'शुभ प्रभात', 'good night': 'शुभ रात्रि', 'thank you': 'धन्यवाद', 'thanks': 'धन्यवाद', 'how are you': 'आप कैसे हैं', 'i love you': 'मैं तुमसे प्यार करता हूँ', 'yes': 'हाँ', 'no': 'नहीं', 'goodbye': 'अलविदा', 'please': 'कृपया', 'sorry': 'माफ़ कीजिए', 'okay': 'ठीक है', 'great': 'बहुत बढ़िया', 'happy birthday': 'जन्मदिन मुबारक' },
  te: { 'hello': 'నమస్కారం', 'good morning': 'శుభోదయం', 'good night': 'శుభ రాత్రి', 'thank you': 'ధన్యవాదాలు', 'thanks': 'ధన్యవాదాలు', 'how are you': 'మీరు ఎలా ఉన్నారు', 'i love you': 'నేను నిన్ను ప్రేమిస్తున్నాను', 'yes': 'అవును', 'no': 'కాదు', 'goodbye': 'వీడ్కోలు', 'please': 'దయచేసి', 'sorry': 'క్షమించండి', 'okay': 'సరే', 'great': 'చాలా బాగుంది', 'happy birthday': 'పుట్టినరోజు శుభాకాంక్షలు' },
  es: { 'hello': 'Hola', 'good morning': 'Buenos días', 'good night': 'Buenas noches', 'thank you': 'Gracias', 'thanks': 'Gracias', 'how are you': '¿Cómo estás?', 'i love you': 'Te quiero', 'yes': 'Sí', 'no': 'No', 'goodbye': 'Adiós', 'please': 'Por favor', 'sorry': 'Lo siento', 'okay': 'Vale', 'great': '¡Genial!', 'happy birthday': '¡Feliz cumpleaños!' }
};
var LANG_NAMES = { en: 'English', hi: 'Hindi', te: 'Telugu', es: 'Spanish' };
var WALLPAPERS = [
  { id: 'default', label: 'Default', css: '#efeae2' },
  { id: 'forest', label: 'Forest', css: 'linear-gradient(135deg,#d9fdd3,#a8e6a1)' },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(135deg,#d0ecff,#a8d8ff)' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(135deg,#ffe0b2,#ffccbc)' },
  { id: 'lavender', label: 'Lavender', css: 'linear-gradient(135deg,#e1bee7,#d1c4e9)' },
  { id: 'dark', label: 'Midnight', css: '#0b141a' }
];

/* ---------- helpers ---------- */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
/* ---------- CLICKABLE LINKS IN MESSAGES ----------
   linkifyHtml turns URLs in ALREADY-ESCAPED text into tappable links.
   Escape FIRST, then linkify — linkifying raw text would let a
   message smuggle markup through a URL. Only http://, https:// and
   www. are linked (www. gets https://); javascript:, data: and every
   other scheme stay plain text, so a crafted message can never run
   code from a tap. A trailing . , ; : ! ? or unmatched ) is sentence
   punctuation, not part of the URL, and stays outside the link. */
function linkifyHtml(escaped) {
  return String(escaped || '').replace(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi, function (url) {
    var tail = '';
    while (/[.,;:!?)]$/.test(url) && !(url.charAt(url.length - 1) === ')' && url.indexOf('(') !== -1)) {
      tail = url.charAt(url.length - 1) + tail;
      url = url.slice(0, -1);
    }
    if (!url) return tail;
    var href = /^https?:\/\//i.test(url) ? url : 'https://' + url;
    /* The tap never navigates the app's own WebView (that would lose
       the app): openExternalLink opens the system browser, or a
       copy modal where no browser plugin exists. this.href reads the
       resolved URL back, so no quote-escaping of the URL is needed. */
    return '<a class="msg-link" href="' + href + '" onclick="event.stopPropagation();return openExternalLink(this.href,event)">' + url + '</a>' + tail;
  });
}
/* Open a link from a message in the SYSTEM browser, never inside the
   app's WebView (a plain href tap would navigate Ksri away and the
   user would lose the app). @capacitor/browser opens a system
   browser tab on the installed app (and a new tab on the web); with
   no plugin at all, a modal shows the URL with a Copy button. */
var browserPluginCache = null;
function getBrowserPlugin() {
  if (browserPluginCache) return browserPluginCache;
  var p = getCapacitorPlugin('Browser');
  if (p) browserPluginCache = p;
  return p;
}
function openExternalLink(url, ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  var safe = String(url || '');
  if (!/^https?:\/\//i.test(safe)) { toast('That link cannot be opened.'); return false; }
  var plugin = getBrowserPlugin();
  if (plugin && plugin.open) {
    try {
      var r = plugin.open({ url: safe });
      if (r && r.catch) r.catch(function () { offerLinkFallback(safe); });
      return false;
    } catch (e) { /* fall through to the modal */ }
  }
  if (!isNativeApp() && typeof window !== 'undefined' && window.open) {
    try { window.open(safe, '_blank', 'noopener'); return false; } catch (e) { /* fall through */ }
  }
  offerLinkFallback(safe);
  return false;
}
function offerLinkFallback(url) {
  openModal('<h3>' + ic('link') + ' Open link</h3><p class="small" style="word-break:break-all">' + esc(url) + '</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="copyLinkText(\'' + esc(url).replace(/'/g, "\\'") + '\')">Copy link</button></div>');
}
function copyLinkText(url) {
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Link copied'); });
  else toast('Link: ' + url);
  closeModal();
}
/* ---------- LINK PREVIEWS ----------
   A URL in a text message renders as a preview card (title + image
   + domain) above the link, in the chat screen and the floating
   window alike — both render through messageHtml, so the card is
   built there. The fetch usually fails (CORS blocks most pages
   from the app), so every failure degrades to a rich fallback
   card: the site's favicon from Google's free favicon service
   (no key), the domain, and the URL itself as the title. A failed
   fetch never breaks the message — the card degrades and the link
   stays tappable through the existing openExternalLink path. */
var linkPreviewCache = {};
function linkPreviewHost(url) {
  var m = String(url || '').match(/^https?:\/\/([^\/:?#]+)/i);
  return m ? m[1].toLowerCase() : '';
}
function linkPreviewFaviconUrl(host) {
  return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=64';
}
function linkPreviewFallback(url) {
  var host = linkPreviewHost(url);
  return { url: url, host: host, title: url, description: '', image: null, favicon: linkPreviewFaviconUrl(host), fetched: false };
}
/* First http(s)/www. URL in a message's raw text, or null. Same
   trailing-punctuation rule as linkifyHtml, so the card and the
   link always agree on where the URL ends. Only the first URL in
   a message gets a card. */
function firstUrlInText(text) {
  var m = String(text || '').match(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/i);
  if (!m) return null;
  var url = m[0];
  while (/[.,;:!?)]$/.test(url) && !(url.charAt(url.length - 1) === ')' && url.indexOf('(') !== -1)) url = url.slice(0, -1);
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : 'https://' + url;
}
/* An og:image is untrusted page content: resolve a relative value
   against the page, then accept only an https:// URL. Anything
   else (http, javascript:, data:, a broken value) is dropped and
   the card falls back to the favicon. */
function safePreviewImage(src, pageUrl) {
  var s = String(src || '').trim();
  if (!s) return null;
  if (typeof URL === 'function') {
    try { s = new URL(s, pageUrl).href; } catch (e) { return null; }
  } else if (!/^https:\/\//i.test(s)) return null;
  if (!/^https:\/\//i.test(s)) return null;
  if (/[<>"'`\s\\]/.test(s)) return null;
  return s;
}
function parseOpenGraph(htmlText, pageUrl) {
  var doc = new DOMParser().parseFromString(htmlText, 'text/html');
  function meta(prop) {
    var el = doc.querySelector('meta[property="' + prop + '"]') || doc.querySelector('meta[name="' + prop + '"]');
    return el && el.getAttribute ? String(el.getAttribute('content') || '').trim() : '';
  }
  var host = linkPreviewHost(pageUrl);
  return {
    url: pageUrl, host: host,
    title: meta('og:title') || (doc.title || '').trim() || pageUrl,
    description: meta('og:description') || meta('description') || '',
    image: safePreviewImage(meta('og:image'), pageUrl),
    favicon: linkPreviewFaviconUrl(host), fetched: true
  };
}
/* Fetch a page and parse its Open Graph tags; on ANY failure
   (no fetch, no DOMParser, CORS, a bad status, a bad page) resolve
   the fallback card instead of throwing. Previews are cached by
   URL in memory so scrolling and re-rendering never re-fetch.
   Non-http(s) URLs are never fetched. */
function linkPreviewFor(url) {
  var safe = String(url || '');
  if (!/^https?:\/\//i.test(safe)) return Promise.resolve(null);
  if (linkPreviewCache[safe]) return Promise.resolve(linkPreviewCache[safe]);
  var fallback = linkPreviewFallback(safe);
  if (typeof fetch !== 'function' || typeof DOMParser === 'undefined') {
    linkPreviewCache[safe] = fallback;
    return Promise.resolve(fallback);
  }
  return fetch(safe).then(function (res) {
    if (!res || !res.ok || typeof res.text !== 'function') throw new Error('no page');
    return res.text();
  }).then(function (html) {
    var preview = parseOpenGraph(html, safe);
    linkPreviewCache[safe] = preview;
    return preview;
  }).catch(function () {
    linkPreviewCache[safe] = fallback;
    return fallback;
  });
}
/* Synchronous card HTML for a message: the cached preview when one
   was fetched, else the fallback card. A cache miss kicks off the
   fetch; when a real preview lands, the open chat (and the
   floating window) re-render once so the card upgrades in place.
   All parsed text goes through esc() — raw page HTML is never
   injected into the page. */
function linkPreviewCardHtml(text) {
  var url = firstUrlInText(text);
  if (!url) return '';
  var preview = linkPreviewCache[url];
  if (!preview) {
    preview = linkPreviewFallback(url);
    linkPreviewFor(url).then(function (p) {
      if (p && p.fetched) {
        try { if (currentChatId) renderMessages(); } catch (e) {}
        try { if (floatChatId) renderFloatMessages(); } catch (e) {}
      }
    });
  }
  var thumb = preview.image
    ? '<img class="link-preview-thumb" src="' + preview.image + '" alt="" onerror="this.style.display=\'none\'">'
    : '';
  return '<a class="link-preview" href="' + esc(preview.url) + '" onclick="event.stopPropagation();return openExternalLink(this.href,event)">' +
    thumb +
    '<span class="link-preview-body">' +
    '<span class="link-preview-title">' + esc(preview.title) + '</span>' +
    (preview.description ? '<span class="link-preview-desc">' + esc(preview.description) + '</span>' : '') +
    '<span class="link-preview-domain"><img class="link-preview-favicon" src="' + preview.favicon + '" alt="" onerror="this.style.display=\'none\'">' + esc(preview.host) + '</span>' +
    '</span></a>';
}
/* ---------- ICONS: one line-icon set (liquid glass) ----------
   Every UI button uses the same inline-SVG line icons (1.75px
   stroke, currentColor) from a single <svg> sprite in index.html —
   no emoji icons anywhere in the chrome. Emoji stay only where they
   ARE content: the emoji picker, reactions, and message text.
   ic(name) returns the <svg><use> string for app.js-generated HTML;
   static buttons embed the same <svg> in index.html. The optional
   second argument adds a class (e.g. 'ic-end' rotates the phone
   icon for the End button). */
function ic(name, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
/* Media URLs from OTHER users arrive via Firestore and are interpolated
   into <img>/<audio src="..."> — an unvalidated value is a stored-XSS
   hole (e.g. src="x" onerror="..."). Only accept base64 data URLs of
   the kinds this app itself produces (FileReader / canvas compression);
   anything else renders as unavailable and is never put in the page.
   Returns the URL when it is safe, or null. */
function safeMediaSrc(src, kind) {
  var s = String(src || '');
  if (kind === 'audio') {
    if (/^data:audio\/(mpeg|wav|ogg|mp4|webm|x-wav);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
    return null;
  }
  if (kind === 'video') {
    if (/^data:video\/(mp4|webm|ogg|quicktime|x-matroska);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
    return null;
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
  return null;
}
/* Download URLs for file attachments. A URL from another user is
   untrusted input — it must never be interpolated into the page
   unchecked (stored-XSS, same hole safeMediaSrc closes for data
   URLs). Only accept this project's own Firebase Storage URLs for
   files under chat-files/; anything else renders as a plain
   "unavailable" label and is never put in the page. */
function safeFileUrl(url) {
  var s = String(url || '');
  var bucket = (window.KSRI_FIREBASE_CONFIG && window.KSRI_FIREBASE_CONFIG.storageBucket) || 'ksri-8974b.firebasestorage.app';
  var prefix = 'https://firebasestorage.googleapis.com/v0/b/' + bucket + '/o/chat-files%2F';
  if (s.indexOf(prefix) !== 0) return null;
  if (/[<>"'`\s\\]/.test(s)) return null;
  return s;
}
function uid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function nowTime(d) { var t = d ? new Date(d) : new Date(); var h = t.getHours(), m = ('0' + t.getMinutes()).slice(-2); var ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + ':' + m + ' ' + ap; }
function todayLabel(ts) { var d = new Date(ts), n = new Date(); if (d.toDateString() === n.toDateString()) return 'Today'; var y = new Date(n); y.setDate(y.getDate() - 1); if (d.toDateString() === y.toDateString()) return 'Yesterday'; return d.toLocaleDateString(); }
function initials(name) { return name.split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase(); }
/* ---------- PROFILE PHOTOS ----------
   A photo is a small compressed data URL (≤200 KB) stored on the
   Firestore profile doc as avatarPhoto — never Firebase Storage
   (blocked on the free Spark plan). Your own photo lives in
   state.user.photo (demo mode: localStorage); a peer's photo lives
   on their profile doc and is cached in realUserCache + chat.photo.
   PRIVACY RULE (enforced on every phone from the same doc fields):
   - your own photo is always shown to you;
   - no photo stored, or the owner's photoVisibility is 'Nobody' →
     never show the photo (coloured initials instead);
   - 'Everyone' (or unset, for older profiles) → show;
   - 'My contacts' → show only if you have a real 1:1 chat (a DM)
     with that person. Group members you have no DM with see initials. */
function canSeePhoto(uid, p) {
  if (!p || !p.avatarPhoto) return false;
  if (uid && uid === myUid()) return true;
  var vis = normalizeVisibility(p.photoVisibility);
  if (vis === 'Nobody') return false;
  if (vis === 'Everyone') return true;
  return state.chats.some(function (c) { return c.real && !c.isGroup && c.otherUid === uid; });
}
/* The photo of a peer, if their privacy allows it — null otherwise. */
function photoForUid(uid) {
  var p = realUserCache[uid];
  return canSeePhoto(uid, p) ? p.avatarPhoto : null;
}
/* STATUS PRIVACY — the same rule as the profile photo, but for
   statuses (see canSeePhoto above): your own statuses always show
   to you; no profile doc yet (or unset) means Everyone; 'Nobody'
   hides them from everyone else; 'My contacts' shows them only to
   people you have a real 1:1 DM with. The Firestore rules enforce
   the same rule server-side; this is the client-side half, so a
   status whose owner's profile just changed to Nobody disappears
   without waiting for the statuses listener to re-fire. */
function canSeeStatus(uid, p) {
  if (uid && uid === myUid()) return true;
  if (!p) return true;
  var vis = normalizeVisibility(p.statusVisibility);
  if (vis === 'Nobody') return false;
  if (vis === 'Everyone') return true;
  return state.chats.some(function (c) { return c.real && !c.isGroup && c.otherUid === uid; });
}
/* Privacy values are stored in one canonical spelling everywhere.
   Older builds seeded lowercase 'everyone', while the Privacy UI and
   profile docs use 'Everyone' — that mismatch made the select lose
   the saved value on round-trip. Normalize at every boundary. */
function normalizeVisibility(v) {
  var x = String(v || 'Everyone').trim().toLowerCase();
  if (x === 'nobody') return 'Nobody';
  if (x === 'my contacts' || x === 'contacts') return 'My contacts';
  return 'Everyone';
}
function canSeeLastSeen(uid, p) {
  if (uid && uid === myUid()) return true;
  if (!p) return true; /* older profile without the field: previous behaviour */
  var vis = normalizeVisibility(p.lastSeenVisibility || p.lastSeenPrivacy || 'Everyone');
  if (vis === 'Nobody') return false;
  if (vis === 'Everyone') return true;
  return state.chats.some(function (c) { return c.real && !c.isGroup && c.otherUid === uid; });
}
/* One avatar renderer for every screen: a round photo (object-fit
   cover) when one is allowed, otherwise the ink initials — a
   thin-ring monogram (see .avatar in styles.css). The per-user
   colour still travels in state, it is just never painted as a
   big colour blob. `extra` is extra HTML inside the circle
   (e.g. the online dot). */
function avatarHtml(color, name, photo, cls, extra) {
  var c = 'avatar' + (cls ? ' ' + cls : '');
  if (photo) return '<div class="' + c + '"><img src="' + esc(photo) + '" alt="">' + (extra || '') + '</div>';
  return '<div class="' + c + '">' + esc(initials(name)) + (extra || '') + '</div>';
}
/* Same, for the static avatar elements in index.html (chat header,
   floating window, Settings, Status) — swaps the photo in or out. */
function setAvatarEl(el, color, name, photo) {
  if (!el) return;
  el.style.background = '';
  if (photo) { el.innerHTML = '<img src="' + esc(photo) + '" alt="">'; }
  else { el.textContent = initials(name); }
}
/* One toast at a time, with a single timer: the old version started a
   fresh 2.2s timer on every call and never cleared the previous one,
   so an earlier toast's timer hid a LATER toast almost instantly —
   an error message could flash and vanish before it could be read
   ("something message unreadable"). Errors stay up longer via
   toastError(). Default is now 3.5s so a full sentence can be read. */
var toastTimer = null;
function toast(msg, ms) {
  var t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.remove('hidden');
  /* Restart the slide-up each time, so every toast animates in. */
  t.classList.remove('toast-in'); void t.offsetWidth; t.classList.add('toast-in');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.add('hidden'); toastTimer = null; }, ms || 3500);
}
function toastError(msg) { toast(msg, 6000); }
/* One short, plain, readable sentence for anything the user sees —
   never a raw Firebase code ("auth/invalid-credential"), a raw SDK
   message ("Firebase: Error (auth/…)."), "[object Object]" or a
   stack. Auth errors go through Firebase's friendly map (which now
   also sanitises its fallback); anything else is stripped and
   trimmed to one short line. */
function plainError(err, fallback) {
  if (err && err.code && String(err.code).indexOf('auth/') === 0 && window.KsriFirebase && window.KsriFirebase.friendlyAuthError) {
    return window.KsriFirebase.friendlyAuthError(err);
  }
  var msg = '';
  if (typeof err === 'string') msg = err;
  else if (err && err.message) msg = String(err.message);
  msg = msg.replace(/^Firebase:\s*Error\s*\([^)]*\)\.?\s*/i, '').trim();
  if (/missing or insufficient permissions/i.test(msg)) msg = 'You do not have access to that chat yet.';
  if (/longer than 1048487/i.test(msg)) msg = 'That file is too large to send — try a smaller one.';
  if (!msg || msg === '[object Object]') return fallback || 'Something went wrong. Please try again.';
  if (msg.length > 140) msg = msg.slice(0, 137) + '…';
  return msg;
}
function save() {
  /* Pending upload bubbles are local-only UI — never persist them:
     a reload mid-upload would otherwise resurrect a stuck
     "Uploading…" bubble for a file that already sent (or failed). */
  var pending = [];
  state.chats.forEach(function (c) {
    (c.messages || []).forEach(function (m, i) { if (m.pendingUpload) pending.push([c, m, i]); });
  });
  pending.forEach(function (p) { p[0].messages.splice(p[2], 1); });
  /* View-once media must never persist on this phone: strip the
     media fields before serialising (the in-memory copy keeps them
     for this session, so the viewer can still open it — restored
     below). The Firestore copy is the source of truth until viewed. */
  var viewOnceMedia = [];
  state.chats.forEach(function (c) {
    (c.messages || []).forEach(function (m) {
      if (m.viewOnce && (m.dataUrl || m.fileUrl)) viewOnceMedia.push([m, m.dataUrl || null, m.fileUrl || null]);
    });
  });
  viewOnceMedia.forEach(function (p) { delete p[0].dataUrl; delete p[0].fileUrl; });
  /* Real-chat history is paged from Firestore; persisting every
     older page ever loaded would bloat localStorage without bound.
     Serialize only the newest 200 real messages per chat — the
     in-memory window (including loaded older pages) is restored
     untouched below, and older history re-pages on demand. */
  var trimmedReal = [];
  state.chats.forEach(function (c) {
    if (c.real && Array.isArray(c.messages) && c.messages.length > 200) {
      trimmedReal.push([c, c.messages]);
      c.messages = c.messages.slice(-200);
    }
  });
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Storage full — some media was not saved'); }
  trimmedReal.forEach(function (p) { p[0].messages = p[1]; });
  viewOnceMedia.forEach(function (p) { if (p[1]) p[0].dataUrl = p[1]; if (p[2]) p[0].fileUrl = p[2]; });
  pending.forEach(function (p) { p[0].messages.splice(p[2], 0, p[1]); });
}
/* Demo-seed migration: older installs saved the fake seeded chats,
   channels and statuses in localStorage. They are not real data, so a
   saved state is purged of them on load — exact seed ids/names only.
   Real chats use dm_* / Firestore ids, so nothing real can match.
   Call history is left alone: a seeded call row is indistinguishable
   from a real one by name, and deleting real history would be worse.
   Notes to Self messages are also left alone — they are the user's
   own notes, not demo content. */
var DEMO_SEED_CHAT_IDS = ['c-amma', 'c-arjun', 'c-family', 'c-old', 'c-priya', 'c-rahul', 'c-sneha', 'c-team'];
var DEMO_SEED_CHANNEL_IDS = ['ch-tech', 'ch-cricket', 'ch-food', 'ch-news'];
var DEMO_SEED_STATUS_USERS = ['Rahul Sharma', 'Priya Nair', 'Sneha Reddy'];
function purgeDemoSeed(s) {
  if (!s) return s;
  if (Array.isArray(s.chats)) s.chats = s.chats.filter(function (c) { return DEMO_SEED_CHAT_IDS.indexOf(c.id) === -1; });
  /* Channels were local-only with invented followers/discover data.
     The tab is removed until a real backend exists; drop the dead
     state so it cannot resurrect in backups or future renders. */
  delete s.channels;
  /* Remove only call rows this app itself marked simulated/seeded.
     Unmarked historical rows are left alone: deleting a real call
     would be worse than keeping an ambiguous old row. */
  if (Array.isArray(s.calls)) s.calls = s.calls.filter(function (c) { return !(c && (c.simulated || c.seeded)); });
  if (Array.isArray(s.statuses)) s.statuses = s.statuses.filter(function (st) { return st.mine || DEMO_SEED_STATUS_USERS.indexOf(st.user) === -1; });
  if (Array.isArray(s.broadcasts)) s.broadcasts = s.broadcasts.filter(function (b) { return !(b.name === 'Weekend Plans' && Array.isArray(b.recipients) && b.recipients.join('|') === 'Rahul Sharma|Priya Nair|Arjun Mehta'); });
  return s;
}
function load() { try { var raw = localStorage.getItem(KEY); return raw ? purgeAiChat(purgeDemoSeed(JSON.parse(raw))) : null; } catch (e) { return null; } }
/* On-device AI was removed (2026-12-06): older installs saved the
   seeded Ksri AI chat in localStorage. Remove it by its seed id so
   a dead AI chat does not linger on upgraded phones; Notes to Self
   stays. Same shape as purgeDemoSeed — exact seed id only, so no
   real chat can match. */
var AI_SEED_CHAT_IDS = ['c-ai'];
function purgeAiChat(s) {
  if (!s) return s;
  if (Array.isArray(s.chats)) s.chats = s.chats.filter(function (c) { return AI_SEED_CHAT_IDS.indexOf(c.id) === -1; });
  return s;
}

/* ---------- seed data ---------- */
function msg(from, text, minsAgo, extra) {
  var m = Object.assign({ id: uid(), from: from, text: text, time: Date.now() - minsAgo * 60000, type: 'text', ticks: 2, starred: false, reactions: {}, edited: false, deleted: false }, extra || {});
  return m;
}
function seed() {
  /* Fresh state: NO fake content. Real chats, statuses, calls and
     channels come from Firestore once signed in. The local space
     below is a real feature, not demo data: Notes to Self (your
     personal space). It starts empty; notes, events and todos are
     the user's own data and start empty too. */
  return {
    user: null,
    folder: 'all',
    showArchived: false,
    settings: {
      theme: 'light',
      fontSize: 'medium',
      wallpaper: 'none',
      notifications: true,
      notifMessages: true,
      notifCalls: true,
      readReceipts: true,
      lastSeen: 'Everyone',
      profilePhoto: 'Everyone',
      statusVisibility: 'Everyone',
      statusPrivacy: 'contacts',
      ringtone: true,
      keepAlive: true,
      autoSave: true,
      appLockEnabled: false,
      appLockPin: null,
      appLockBiometric: false
    },
    lockPin: null,
    unlocked: false,
    notes: [],
    scheduled: [],
    reminders: [],
    events: [],
    todos: [],
    chats: [
      { id: 'c-notes', name: 'Notes to Self \uD83D\uDCDD', color: '#667781', folder: 'personal', pinned: false, muted: false, archived: false, locked: false, online: false, typing: false, unread: 0, disappearing: 'off', wallpaper: 'default', isNotes: true, members: null, admin: null, messages: [] }
    ],
    statuses: [],
    calls: [],
    deletedChats: [],
    broadcasts: []
  };
}

var state = load() || seed();
/* Corrupt-state hardening: a damaged saved state (wrong shapes from
   an old build or a failed write) must not crash the app on boot.
   Validate the shapes and reset invalid pieces to seed / empty
   defaults instead of trusting them. */
if (!state || typeof state !== 'object') state = seed();
if (!Array.isArray(state.chats)) state.chats = seed().chats;
if (!Array.isArray(state.notes)) state.notes = [];
if (!Array.isArray(state.events)) state.events = [];
if (!Array.isArray(state.todos)) state.todos = [];
if (!Array.isArray(state.reminders)) state.reminders = [];
if (!Array.isArray(state.scheduled)) state.scheduled = [];
if (!Array.isArray(state.statuses)) state.statuses = [];
if (!Array.isArray(state.calls)) state.calls = [];
delete state.channels;
if (!Array.isArray(state.deletedChats)) state.deletedChats = [];
if (!Array.isArray(state.broadcasts)) state.broadcasts = [];
if (!state.settings || typeof state.settings !== 'object') state.settings = seed().settings;
/* Migration: notes saved before target dates existed get the new fields. */
state.notes.forEach(function (n) { if (n.targetDate === undefined) n.targetDate = ''; if (n.targetTime === undefined) n.targetTime = '09:00'; });
if (!state.settings) state.settings = {};
state.settings.lastSeen = normalizeVisibility(state.settings.lastSeen);
state.settings.profilePhoto = normalizeVisibility(state.settings.profilePhoto);
state.settings.statusVisibility = normalizeVisibility(state.settings.statusVisibility);
state.chats.forEach(function (c) {
  if (!c || typeof c !== 'object') return;
  if (typeof c.draft !== 'string') c.draft = '';
  if (c.markedUnread === undefined) c.markedUnread = false;
  if (c.mutedUntil === undefined) c.mutedUntil = c.muted ? -1 : 0;
  if (!c.notifTone) c.notifTone = 'default';
  if (c.notifVibrate === undefined) c.notifVibrate = true;
});
if (state.settings.screenShare === undefined) state.settings.screenShare = true;
if (state.settings.ringtone === undefined) state.settings.ringtone = true;
if (state.settings.appLockEnabled === undefined) state.settings.appLockEnabled = false;
if (state.settings.appLockBiometric === undefined) state.settings.appLockBiometric = false;
var screenShare = { active: false, demo: false, stream: null, seconds: 0, timerInt: null, sharer: null, isGroup: false, chatName: null };
var nativeScreenSharePluginCache = null; /* KsriScreenShare plugin proxy, once looked up */
var keepAlivePluginCache = null; /* KsriKeepAlive plugin proxy, once looked up */
var keepAliveStarted = false; /* keep-alive service started for this page load */
var calView = (function () { var n = new Date(); return { y: n.getFullYear(), m: n.getMonth(), selected: null }; })();
var todoFilter = 'all';
var todoChatFilter = 'all';
var activeReminderId = null;
var currentChatId = null;
var replyToId = null;
var pendingMethod = 'google';
var pendingValue = '';
var avatarColorIdx = 0;
var mediaRecorder = null, voiceChunks = [], voiceTimer = null, voiceStart = 0;
var callTimerInt = null, callSeconds = 0;
var longPressTimer = null;

/* ---------- REAL MODE (Firebase) globals ---------- */
/* firebaseReady: true once www/firebase.js has initialised with a REAL
   config (false if the config is a placeholder or the CDN is
   unreachable — boot then shows a connection error, never a demo).
   realMode: true only when signed in with Firebase — real Firestore
   chats take over. */
var firebaseReady = false;
var realMode = false;
var realUserCache = {};   /* uid -> Firestore user profile */
var profileUnsubs = {};  /* uid -> onSnapshot unsubscriber for users/{uid} */
var profileSeen = {};   /* uid -> the profile listener has fired at least once (even with no doc) */
var realChatsUnsub = null;
var realMsgsUnsub = null;
var realMsgsChatId = null;
var realStatusesUnsub = null; /* onSnapshot unsubscriber for statuses */
var realStatusesUidsKey = ''; /* sorted uid list the listener covers */
var realTypingSent = false;

/* ---------- NOTIFICATIONS (messages + calls) ----------
   Local notifications only: @capacitor/local-notifications on the
   installed app, the browser Notification API on the web. There is
   NO push when the app is fully closed — that needs a sender
   (Cloud Functions on the Blaze plan), which the user declined.
   chatMsgBaselineDone + lastSeenChatMsg dedupe: the first chat-list
   snapshot after boot marks every lastMessageId as seen (all old),
   later snapshots notify only when a chat's lastMessageId CHANGES
   to a message from someone else. */
var chatMsgBaselineDone = false;
var lastSeenChatMsg = {}; /* chatId -> lastMessageId already seen */
var notifTapListenerOn = false;
var nextNotifId = 1;

/* ---------- REAL 1:1 CALLS (WebRTC) ---------- */
var realCall = null;   /* active real call: { callId, chatId, peerUid,
                          peerName, type, pc, localStream, remoteStream,
                          unsubs, seenCandidates, role, connected, ended } */
var incomingCallUnsub = null;
var incomingCallShown = null; /* callId of the incoming prompt on screen */
var incomingCallDoc = null; /* the ringing doc, for the caller's name */
var incomingCallRetryTimer = null; /* resubscribe timer after a listener error */
var incomingCallRetries = 0; /* capped so a dead listener does not spin forever */

/* ---------- DIRECT (P2P) FILE TRANSFERS (WebRTC data channel) ----------
   Big files travel phone-to-phone with no server storage (see the
   P2P section below). Session-only state: p2pBlobs holds the received
   file bytes for this session, keyed by message id; the durable copy
   is the Documents/Ksri auto-save made on receipt. */
var p2pTransfers = {}; /* transferId -> active transfer state */
var p2pBlobs = {}; /* message id -> { blob, url, fileName, fileSize } */
var p2pBlobByTransfer = {}; /* transferId -> blob entry, until the message echo lands */
var p2pGroupSends = {}; /* groupSendId -> { chatId, meta, file, members: { uid: { transferId, status, sentBytes } }, onlineCount, doneCount } */
var p2pPartialReceives = {}; /* (fromUid, fileName, fileSize) -> { chunks, receivedBytes, at } — a transfer
  that broke mid-way, kept for this session only so a re-send can resume instead of starting over */
var P2P_PARTIAL_MAX_AGE_MS = 60 * 60 * 1000; /* a partial older than an hour is stale — re-send from the start */
var P2P_PARTIAL_MAX_KEPT = 5; /* keep at most this many partials; the oldest goes first */
var incomingTransferUnsub = null;
var incomingTransferShown = null; /* transferId of the incoming prompt on screen */
var incomingTransferDoc = null; /* the offered doc, for the sender + file */
var incomingTransferRetryTimer = null; /* resubscribe timer after a listener error */
var incomingTransferRetries = 0; /* capped so a dead listener does not spin forever */

/* ---------- REAL GROUP CALLS (mesh WebRTC) ---------- */
var realGroupCall = null; /* active real group call: { groupCallId,
                          chatId, groupName, type, participants, members,
                          peers, localStream, unsubs, role, connected,
                          ended, remoteEnded, ringTimeout, pairDocs } */
var incomingGroupCallUnsub = null;
var incomingGroupCallShown = null; /* groupCallId of the incoming prompt */
var incomingGroupCallDoc = null; /* the ringing doc, for the group name */
var incomingGroupRingTimeout = null; /* 45s incoming-group-call ringtone-silence timer */

/* ---------- persistence helpers ---------- */
function getChat(id) { return state.chats.find(function (c) { return c.id === id; }); }
function lastMsg(chat) { var ms = (chat.messages || []).filter(function (m) { return !m.deleted; }); return ms[ms.length - 1]; }
/* ---------- CHAT POLISH: drafts / unread / mute / tone ---------- */
function isChatMuted(chat, now) {
  if (!chat) return false;
  var until = Number(chat.mutedUntil || 0);
  if (until === -1) return true;
  if (until > (now || Date.now())) return true;
  if (until && until !== -1) { chat.mutedUntil = 0; chat.muted = false; }
  return !!chat.muted && !until;
}
function muteLabel(chat) {
  if (!isChatMuted(chat)) return 'Mute notifications';
  if (Number(chat.mutedUntil) === -1) return 'Muted always — tap to change';
  return 'Muted until ' + new Date(chat.mutedUntil).toLocaleString() + ' — tap to change';
}
function setChatMute(id, durationMs) {
  var c = getChat(id); if (!c) return;
  if (!durationMs) { c.muted = false; c.mutedUntil = 0; }
  else if (durationMs < 0) { c.muted = true; c.mutedUntil = -1; }
  else { c.muted = true; c.mutedUntil = Date.now() + durationMs; }
  save(); closeModal(); renderChats(); syncChatNotifPrefsToNative();
  toast(durationMs ? 'Notifications muted 🔇' : 'Notifications on 🔔');
}
function openMuteOptions(id) {
  var c = getChat(id); if (!c) return;
  openModal('<h3>' + ic('bell-off') + ' Mute ' + esc(c.name) + '</h3>' +
    '<p class="muted small">Muted chats stay silent in Ksri and when the app is closed. Calls still ring.</p>' +
    '<button class="menu-item" onclick="setChatMute(\'' + id + '\',' + (8 * 3600000) + ')">8 hours</button>' +
    '<button class="menu-item" onclick="setChatMute(\'' + id + '\',' + (7 * 24 * 3600000) + ')">1 week</button>' +
    '<button class="menu-item" onclick="setChatMute(\'' + id + '\',-1)">Always</button>' +
    (isChatMuted(c) ? '<button class="menu-item" onclick="setChatMute(\'' + id + '\',0)">' + ic('bell') + ' Unmute</button>' : '') +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>');
}
function markUnread(id) {
  var c = getChat(id); if (!c) return;
  c.markedUnread = true; c.unread = Math.max(1, c.unread || 0);
  save(); closeModal(); renderChats(); toast('Marked as unread');
}
function openChatNotifOptions(id) {
  var c = getChat(id); if (!c) return;
  var tones = [['default', 'Default'], ['chime', 'Chime'], ['pop', 'Pop'], ['silent', 'Silent']];
  openModal('<h3>' + ic('bell') + ' Notifications — ' + esc(c.name) + '</h3>' +
    '<label>Tone</label><select id="chat-notif-tone">' + tones.map(function (t) {
      return '<option value="' + t[0] + '"' + ((c.notifTone || 'default') === t[0] ? ' selected' : '') + '>' + t[1] + '</option>';
    }).join('') + '</select>' +
    '<label style="display:flex;gap:8px;align-items:center"><input id="chat-notif-vibrate" type="checkbox" style="width:auto"' + (c.notifVibrate !== false ? ' checked' : '') + '> Vibrate</label>' +
    '<p class="muted small">Applies to message notifications for this chat, including when Ksri is closed.</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="storeChatNotifOptions(\'' + id + '\')">Save</button></div>');
}
function storeChatNotifOptions(id) {
  var c = getChat(id); if (!c) return;
  c.notifTone = ($('chat-notif-tone') && $('chat-notif-tone').value) || 'default';
  c.notifVibrate = !!($('chat-notif-vibrate') && $('chat-notif-vibrate').checked);
  save(); closeModal(); syncChatNotifPrefsToNative(); toast('Notification tone saved');
}
function syncChatNotifPrefsToNative() {
  var p = (typeof getKeepAlivePlugin === 'function') ? getKeepAlivePlugin() : null;
  if (!p || !p.setChatNotificationPrefs) return;
  var chats = state.chats.filter(function (c) { return c.real; }).map(function (c) {
    return { id: c.id, mutedUntil: isChatMuted(c) ? Number(c.mutedUntil || -1) : 0, tone: c.notifTone || 'default', vibrate: c.notifVibrate !== false };
  });
  try { var r = p.setChatNotificationPrefs({ chats: chats }); if (r && r.catch) r.catch(function () {}); } catch (e) {}
}
var draftSaveTimer = null;
function persistCurrentDraft() {
  var c = getChat(currentChatId); var input = $('msg-input');
  if (!c || !input) return;
  c.draft = input.value || '';
}
function scheduleDraftSave() {
  persistCurrentDraft();
  if (draftSaveTimer) clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(function () { draftSaveTimer = null; save(); renderChats(); }, 350);
}
function clearChatDraft(chat) { if (chat) chat.draft = ''; }
function applyTheme() { document.body.classList.toggle('dark', state.settings.theme === 'dark'); }
function applyFontSize() { var s = state.settings.fontSize; document.documentElement.style.fontSize = s === 'small' ? '14px' : s === 'large' ? '18px' : '16px'; }

/* ---------- AUTH: Google sign-in only ---------- */
function showStep(id) {
  /* A step IS the auth screen: showing one must always leave the auth
     screen visible. The boot "Signing you in…" wait hides it, and a
     failed profile lookup used to call showStep('step-profile') while
     it was still hidden — boot-loading, auth and app all hidden, a
     blank screen with no buttons at all. */
  var authEl = $('auth-screen'); if (authEl) authEl.classList.remove('hidden');
  var appEl = $('app-screen'); if (appEl) appEl.classList.add('hidden');
  ['step-method', 'step-profile'].forEach(function (s) { $(s).classList.toggle('hidden', s !== id); });
  /* Every step change clears stale auth errors — an error from a
     previous attempt must never sit under the new screen. */
  var e1 = $('id-error');
  if (e1) { e1.textContent = ''; e1.classList.add('hidden'); }
  var e3 = $('profile-error');
  if (e3) { e3.textContent = ''; e3.classList.add('hidden'); }
  var r = $('profile-retry');
  if (r) r.classList.add('hidden');
}
function normalizePhone(v) {
  /* Turn anything the user types into a valid E.164 number for Firebase.
     Firebase rejects a bare 10-digit number ('+9876543210' has no country
     code) so no SMS is ever sent — that was the "OTP has not sent" bug.
     Indian numbers: bare 10 digits -> +91 added; 0-prefixed 11 digits ->
     drop the 0, then +91; 12 digits starting with 91 -> +91... */
  var digits = String(v || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return '+91' + digits;
  if (digits.length === 11 && digits.charAt(0) === '0') return '+91' + digits.slice(1);
  if (digits.length === 12 && digits.indexOf('91') === 0) return '+' + digits;
  return '+' + digits;
}
function enterAfterSignIn() {
  /* After a successful sign-in: RETURNING users (a Firestore profile
     WITH AN IDENTITY — a display name, phone or email — already
     exists for this uid) go straight into the app — they must NOT
     see profile setup again. Only FIRST-TIME users (no profile, or a
     doc with no identity — e.g. one minted by a lastSeen touch before
     setup ran) see the profile screen. This was the "email login
     always asks for creating account after logout" bug: both sign-in
     paths used to go to step-profile unconditionally. */
  var fbUser = window.KsriFirebase && window.KsriFirebase.user;
  if (!fbUser) { showStep('step-method'); return; }
  if (authEnterInFlight) return; authEnterInFlight = true;
  window.KsriFirebase.getUserProfile(fbUser.uid).then(function (p) {
    if (p && (p.displayName || p.phone || p.email)) {
      state.user = {
        name: p.displayName || 'Ksri user', bio: p.bio || '',
        color: p.avatarColor || '#BC6C4A',
        method: p.phone ? 'phone' : 'email', value: p.phone || p.email || '',
        uid: fbUser.uid, joinedAt: (state.user && state.user.joinedAt) || Date.now()
      };
      save();
      authEnterInFlight = false;
      enterApp();
      toast('Welcome back, ' + state.user.name + '!');
    } else {
      authEnterInFlight = false;
      /* Google sign-in (no password): prefill the display name from
         the Google account so a first-time user only confirms it. */
      if (pendingMethod === 'google') {
        if (fbUser.displayName) { var n0 = $('profile-name'); if (n0 && !n0.value) n0.value = fbUser.displayName; }
        if (!pendingValue && fbUser.email) pendingValue = fbUser.email;
      }
      showStep('step-profile');
      var n = $('profile-name'); if (n) n.focus();
    }
  }).catch(function () {
    /* Profile lookup failed (e.g. offline) — the shared fallback
       either enters from the saved local user or shows profile setup
       on a visible screen with a message and a retry. */
    showProfileAfterFailedLookup(fbUser);
  });
}
/* Fallback for a failed profile lookup (offline, or the 10s timeout
   in getUserProfile): never strand the user on a blank screen. If
   this user is already saved on this device, enter the app with that
   local profile. Otherwise show profile setup on the VISIBLE auth
   screen (showStep un-hides it) with a plain message and a retry
   button — profile setup still works offline, and "Start chatting"
   below enters the app. */
function showProfileAfterFailedLookup(fbUser) {
  authEnterInFlight = false;
  if (state.user && state.user.uid === fbUser.uid) { enterApp(); return; }
  showStep('step-profile');
  var err = $('profile-error');
  if (err) { err.textContent = 'Couldn\u2019t load your saved profile — check your connection. You can still set up your profile below and tap Start chatting.'; err.classList.remove('hidden'); }
  var retry = $('profile-retry');
  if (retry) retry.classList.remove('hidden');
  toastError('Couldn\u2019t load your profile — check your connection and try again.');
}
function retryProfileLookup() {
  /* Re-run the profile lookup after a failed one: the Firebase user
     is still signed in, so enterAfterSignIn re-checks Firestore and
     either enters the app or shows profile setup again. */
  var r = $('profile-retry'); if (r) r.classList.add('hidden');
  var err = $('profile-error'); if (err) { err.textContent = ''; err.classList.add('hidden'); }
  enterAfterSignIn();
}
function cycleAvatarColor() {
  avatarColorIdx = (avatarColorIdx + 1) % AVATAR_COLORS.length;
  var av = $('profile-avatar');
  av.style.background = ''; /* ink monogram: the colour still saves to state, it is just never painted as a blob */
  var name = $('profile-name').value.trim();
  av.textContent = name ? initials(name) : 'K';
}
function finishRegistration() {
  var name = $('profile-name').value.trim();
  var bio = $('profile-bio').value.trim() || "Hey there! I'm using Ksri.";
  var err = $('profile-error');
  if (!name) { err.textContent = 'Please enter a display name.'; err.classList.remove('hidden'); return; }
  err.classList.add('hidden');
  state.user = { name: name, bio: bio, color: AVATAR_COLORS[avatarColorIdx], method: pendingMethod, value: pendingValue, joinedAt: Date.now() };
  /* REAL MODE: save the profile to Firestore so other real users can
     find this person by phone/email, and chats can show their name. */
  if (firebaseReady && window.KsriFirebase && window.KsriFirebase.user) {
    state.user.uid = window.KsriFirebase.user.uid;
    window.KsriFirebase.upsertUserProfile({
      displayName: name, bio: bio, avatarColor: AVATAR_COLORS[avatarColorIdx],
      phone: '',
      email: pendingValue
    }).catch(function () { /* best effort — a failed save must not block entering the app */ });
  }
  save();
  enterApp();
  toast('Welcome to Ksri, ' + name + '! 🎉');
}
function signOutNow() {
  /* Shared by Log out and "Forgot App Lock PIN": the local session
     ends here. The app lock is always cleared with the session — a
     lock that survived sign-out would brick the next sign-in. */
  clearAppLockSettings();
  /* The lock overlay itself goes away with the session — the
     sign-in screen must never sit behind it. */
  appLockUnlocked = false;
  appLockShown = false;
  var lockEl = $('app-lock'); if (lockEl) lockEl.classList.add('hidden');
  /* REAL MODE: sign out of Firebase and stop live listeners. */
  if (realCall) endRealCall();
  if (realGroupCall) endGroupCall();
  /* A floated demo call is not ended above — hide its float (and
     leave PiP) so nothing floats over the sign-in screen. */
  hideCallFloat();
  exitPipMode();
  stopIncomingCallListener();
  stopIncomingGroupCallListener();
  stopIncomingTransferListener();
  /* A live location share must not outlive the session: clear the
     watch and delete the doc while still signed in. */
  stopLiveLocation(true);
  /* A signed-out account must not keep listening: stop the
     keep-alive service (its notification goes away too). */
  stopKeepAlive();
  /* Presence: mark us away and stop the heartbeat. */
  markPresenceOffline();
  stopPresenceHeartbeat();
  authEnterInFlight = false;
  if (firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.signOut();
    stopRealChats();
    stopRealStatuses();
    stopRealMessages();
    realMode = false;
  }
  state.user = null;
  save();
  $('app-screen').classList.add('hidden');
  $('chat-screen').classList.add('hidden');
  $('auth-screen').classList.remove('hidden');
  showStep('step-method');
}
function logout() {
  confirmModal('Log out? Your chats stay on this device, but you will need to sign in again.', signOutNow);
}
/* ---------- ONLINE PRESENCE (heartbeat) ----------
   Presence writes are deliberately sparse for the Spark quota:
   one write when the app becomes visible, then one every 5 minutes
   while visible; hiding writes online:false once. Readers use a
   6-minute freshness window, so a killed/swiped app still ages out
   honestly without a 45-second write loop. */
var PRESENCE_HEARTBEAT_MS = 5 * 60 * 1000;
var presenceTimer = null;
var presenceWriteCount = 0; /* test/diagnostic counter */
function writePresence(online) {
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.setPresence) return;
  presenceWriteCount++;
  window.KsriFirebase.setPresence(!!online);
}
function startPresenceHeartbeat() {
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.setPresence) return;
  stopPresenceHeartbeat();
  writePresence(true);
  presenceTimer = setInterval(function () {
    if (!document.hidden) writePresence(true);
  }, PRESENCE_HEARTBEAT_MS);
}
function stopPresenceHeartbeat() { if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; } }
function markPresenceOffline() {
  writePresence(false);
}
function enterApp() {
  $('auth-screen').classList.add('hidden');
  $('chat-screen').classList.add('hidden');
  $('app-screen').classList.remove('hidden');
  /* REAL MODE: subscribe to the user's real Firestore chats. */
  if (firebaseReady && window.KsriFirebase && window.KsriFirebase.user) {
    realMode = true;
    startRealChats();
    startRealStatuses();
    startIncomingCallListener();
    startIncomingGroupCallListener();
    startIncomingTransferListener();
    /* Presence: tell the other phones we are online. */
    startPresenceHeartbeat();
  }
  applyTheme(); applyFontSize();
  renderAll();
  /* Premium minimal: hide the header/pill while scrolling, swipe
     between spaces, stagger the chat rows in on first render. */
  wireChromeHideAndSwipe();
  armChatStagger();
  /* Keep listening while backgrounded: start the keep-alive
     foreground service (installed app only, setting on). */
  maybeStartKeepAlive();
  /* Ask for the notification permission while the app is OPEN, so a
     call or message arriving later while backgrounded can actually
     notify (see requestNotifPermissionOnEnter). */
  requestNotifPermissionOnEnter();
  /* Fetch fresh TURN credentials for your own relay, if configured
     in turn-config.js (fire-and-forget — calls use direct STUN until
     the fetch lands). */
  maybeFetchMeteredTurn();
  /* Probe picture-in-picture support (installed app only): the
     pop-out button on a floated call appears once it answers. */
  maybeCheckPipSupport();
  /* Software updates: read the installed build (and confirm a
     just-installed update), then auto-check at most once per
     6 hours. A newer build only shows a banner — downloading
     always waits for a tap. */
  maybeAutoCheckForUpdates();
  setupShareTarget();
  if (pendingShare) openSharePicker();
  /* App Lock: the lock overlay goes up over the entered app — the
     funnel is single (every sign-in path ends in enterApp), so the
     lock cannot be skipped by navigating. */
  if (appLockNeedsUnlock()) showAppLock();
}

/* ---------- TABS & CHAT LIST ---------- */
function switchTab(tab) {
  document.querySelectorAll('.pill-btn[data-tab]').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); });
  /* A tab switch brings the chrome back and replays the row stagger. */
  var app = $('app-screen'); if (app) app.classList.remove('chrome-hidden');
  if (tab === 'chats') armChatStagger();
  ['chats', 'status', 'calls', 'calendar', 'tasks', 'settings'].forEach(function (t) { $('tab-' + t).classList.toggle('hidden', t !== tab); });
  if (tab === 'status') renderStatus();
  if (tab === 'calls') renderCalls();
  if (tab === 'calendar') renderCalendar();
  if (tab === 'tasks') renderTodos();
  if (tab === 'settings') renderSettings();
  if (tab === 'chats') renderChats();
}
function setFolder(f) {
  state.folder = f; save();
  document.querySelectorAll('#folder-chips .chip').forEach(function (c) { c.classList.toggle('active', c.dataset.folder === f); });
  renderChats();
}

/* Row stagger: on first render of the chat list (entering the app
   or switching back to Chats), rows drift in one by one — CSS-only,
   capped at ~8 rows. The class is removed after the entrance so
   later re-renders (a new message, a rename) never replay it. */
function armChatStagger() {
  var cl = $('chat-list'); if (!cl) return;
  cl.classList.add('stagger-in');
  setTimeout(function () { cl.classList.remove('stagger-in'); }, 1100);
}
var chromeWired = false, chromeLastY = 0, swipeX0 = 0, swipeY0 = 0;
/* Chrome that disappears: the home header and the pill fade/slide
   away on a downward scroll and return on an upward one — transform
   + opacity only, so the list never jumps. Horizontal swipe between
   the six spaces, from a list page only (never from a chat, a
   call, a modal or a floating window, and never on a mostly-vertical
   drag). Wired once, from enterApp. */
function wireChromeHideAndSwipe() {
  if (chromeWired) return; chromeWired = true;
  var app = $('app-screen'); if (!app) return;
  var tabs = ['chats', 'status', 'calls', 'calendar', 'tasks', 'settings'];
  document.querySelectorAll('.tab-page').forEach(function (p) {
    p.addEventListener('scroll', function () {
      var y = p.scrollTop || 0;
      if (y > chromeLastY && y > 60) app.classList.add('chrome-hidden');
      else if (y < chromeLastY - 8 || y <= 0) app.classList.remove('chrome-hidden');
      chromeLastY = y;
    }, { passive: true });
  });
  app.addEventListener('touchstart', function (e) {
    if (!e.touches || !e.touches[0]) return;
    swipeX0 = e.touches[0].clientX; swipeY0 = e.touches[0].clientY;
  }, { passive: true });
  app.addEventListener('touchend', function (e) {
    if (!e.changedTouches || !e.changedTouches[0]) return;
    var dx = e.changedTouches[0].clientX - swipeX0, dy = e.changedTouches[0].clientY - swipeY0;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (!$('chat-screen').classList.contains('hidden')) return;
    if (!$('learning-screen').classList.contains('hidden')) return;
    if (document.querySelector && document.querySelector('.modal:not(.hidden)')) return;
    var cur = -1;
    tabs.forEach(function (t, i) { if (!$('tab-' + t).classList.contains('hidden')) cur = i; });
    if (cur < 0) return;
    var next = cur + (dx < 0 ? 1 : -1);
    if (next < 0 || next >= tabs.length) return;
    switchTab(tabs[next]);
  }, { passive: true });
}

function toggleGlobalSearch() {
  var el = $('global-search');
  el.classList.toggle('hidden');
  if (!el.classList.contains('hidden')) $('global-search-input').focus();
  else { $('global-search-input').value = ''; renderChats(); }
}
function toggleArchived() { state.showArchived = !state.showArchived; save(); renderChats(); }

function chatMatches(chat, q) {
  if (!q) return true;
  q = q.toLowerCase();
  if (chat.name.toLowerCase().indexOf(q) !== -1) return true;
  return (chat.messages || []).some(function (m) { return (m.text || '').toLowerCase().indexOf(q) !== -1; });
}
function renderChats() {
  var q = ($('global-search-input') ? $('global-search-input').value.trim() : '');
  var list = state.chats.filter(function (c) { return !c.archived; });
  /* REAL MODE: seeded demo contacts are not real people — hide them and
     show only real Firestore chats (plus the local Notes chat). */
  if (realMode) list = list.filter(function (c) { return c.real || c.isNotes || c.restored; }); /* restored backup copies are local, read-only */
  if (state.folder === 'unread') list = list.filter(function (c) { return c.unread > 0; });
  if (state.folder === 'personal') list = list.filter(function (c) { return c.folder === 'personal'; });
  if (state.folder === 'work') list = list.filter(function (c) { return c.folder === 'work'; });
  if (state.folder === 'groups') list = list.filter(function (c) { return c.isGroup; });
  if (q) list = list.filter(function (c) { return chatMatches(c, q); });
  list = list.slice().sort(function (a, b) {
    if ((b.pinned ? 1 : 0) !== (a.pinned ? 1 : 0)) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    var la = lastMsg(a), lb = lastMsg(b);
    return (lb ? lb.time : 0) - (la ? la.time : 0);
  });
  var locked = list.filter(function (c) { return c.locked; });
  var visible = list.filter(function (c) { return !c.locked || state.unlocked; });

  var ls = $('locked-section');
  if (locked.length && !state.unlocked) {
    ls.innerHTML = '<div class="row" onclick="unlockLockedChats()"><div class="avatar">' + ic('lock') + '</div>' +
      '<div class="body"><div class="top"><span class="name">Locked chats</span></div>' +
      '<div class="sub">' + locked.length + ' locked chat' + (locked.length > 1 ? 's' : '') + ' · tap to unlock with PIN</div></div></div>';
  } else if (locked.length && state.unlocked) {
    ls.innerHTML = '<div class="row" onclick="lockAllChats()"><div class="avatar">' + ic('unlock') + '</div>' +
      '<div class="body"><div class="top"><span class="name">Locked chats (unlocked)</span></div>' +
      '<div class="sub">Tap to lock again</div></div></div>';
  } else ls.innerHTML = '';

  $('chat-list').innerHTML = visible.map(chatRow).join('') ||
    '<p class="muted center" style="padding:30px 16px">No chats here yet.<br>Tap ＋ to start a new chat.</p>';

  var arch = state.chats.filter(function (c) { return c.archived; });
  if (realMode) arch = arch.filter(function (c) { return c.real || c.isNotes || c.restored; });
  $('archived-row').innerHTML = arch.length ? (ic('archive') + ' Archived (' + arch.length + ')' + (state.showArchived ? ' ▾' : ' ▸')) : '';
  $('archived-list').classList.toggle('hidden', !state.showArchived);
  $('archived-list').innerHTML = arch.map(chatRow).join('');

  var totalUnread = state.chats.reduce(function (s, c) { return s + (c.archived ? 0 : c.unread); }, 0);
  var badge = $('nav-unread');
  badge.textContent = totalUnread;
  badge.classList.toggle('hidden', totalUnread === 0);
  renderToday(totalUnread);
}

/* TODAY HOME: one calm section at the top of the Chats home — who's
   online now, today's events, pinned chats, unread in one line.
   Built from existing state only (presence, state.events, pinned
   chats, unread counts); every line has an honest empty state, and
   in real mode only real chats are counted, so no demo content
   leaks into real mode. Names and counts are tappable shortcuts
   to the chat, the calendar, or the Unread filter. */
function renderToday(totalUnread) {
  var el = $('today-section'); if (!el) return;
  var list = state.chats.filter(function (c) { return !c.archived; });
  if (realMode) list = list.filter(function (c) { return c.real || c.isNotes || c.restored; }); /* restored backup copies are local, read-only */
  var online = list.filter(function (c) { return !c.isGroup && !c.isNotes && chatIsOnline(c); }).slice(0, 3);
  var today = fmtDateStr(new Date());
  var todaysEvents = (state.events || []).filter(function (e) { return e.date === today; }).slice(0, 3);
  var pinned = list.filter(function (c) { return c.pinned; }).slice(0, 3);
  var unread = (typeof totalUnread === 'number') ? totalUnread : list.reduce(function (s, c) { return s + (c.unread || 0); }, 0);
  var h = new Date().getHours();
  var greet = h < 12 ? 'Good morning' : (h < 18 ? 'Good afternoon' : 'Good evening');
  var firstName = state.user && state.user.name ? esc(state.user.name.split(' ')[0]) : '';
  var onlineLine = online.length ? online.map(function (c) {
    return '<button class="today-name today-tap" onclick="openChat(\'' + c.id + '\')">' + esc(c.name) + '</button>';
  }).join(', ') : '<span class="muted">Nobody online right now</span>';
  var eventsLine = todaysEvents.length ? todaysEvents.map(function (e) {
    return '<button class="today-name today-tap" onclick="switchTab(\'calendar\')">' + esc(e.title) + (e.time ? ' · ' + esc(e.time) : '') + '</button>';
  }).join(', ') : '<span class="muted">Nothing scheduled today</span>';
  var pinnedLine = pinned.length ? pinned.map(function (c) {
    return '<button class="today-name today-tap" onclick="openChat(\'' + c.id + '\')">' + esc(c.name) + '</button>';
  }).join(', ') : '<span class="muted">Nothing pinned</span>';
  var unreadLine = unread > 0
    ? '<button class="today-name today-tap" onclick="setFolder(\'unread\')">' + unread + ' unread message' + (unread > 1 ? 's' : '') + '</button>'
    : '<span class="muted">All caught up</span>';
  el.innerHTML = '<div class="today-hello">' + greet + (firstName ? ', ' + firstName : '') + '</div>' +
    '<div class="micro-label">Online now</div><div class="today-line">' + onlineLine + '</div>' +
    '<div class="micro-label">Today</div><div class="today-line">' + eventsLine + '</div>' +
    '<div class="micro-label">Pinned</div><div class="today-line">' + pinnedLine + '</div>' +
    '<div class="micro-label">Unread</div><div class="today-line">' + unreadLine + '</div>' +
    '<div class="micro-label">Learn</div><div class="today-line"><button class="today-name today-tap" onclick="openLearningHub()">' + ic('book') + 'English learning · phrases, idioms & meetings</button></div>';
}

function chatRow(c) {
  var lm = lastMsg(c);
  var preview = '';
  if (lm) {
    if (lm.deleted) preview = ic('x-circle') + ' This message was deleted';
    else if (lm.type === 'image') preview = ic('image') + ' Photo';
    else if (lm.type === 'voice') preview = ic('mic') + ' Voice message';
    else if (lm.type === 'poll') preview = ic('chart') + ' ' + esc(lm.poll.question);
    else preview = (c.isGroup && lm.from !== 'me' ? esc(lm.from) + ': ' : '') + esc(lm.text);
  }
  if (c.draft) { preview = '<span class="draft-label">Draft:</span> ' + esc(c.draft); }
  var ticks = '';
  if (!c.draft && lm && lm.from === 'me' && !lm.deleted) {
    ticks = lm.ticks >= 2 ? '<span class="ticks">✓✓</span>' : '<span class="ticks" style="color:var(--muted)">✓</span>';
  }
  return '<div class="row" onclick="openChat(\'' + c.id + '\')" oncontextmenu="event.preventDefault();openChatMenuFor(\'' + c.id + '\')">' +
    avatarHtml(c.color, c.name, c.photo, '', chatIsOnline(c) ? '<span class="dot"></span>' : '') +
    '<div class="body"><div class="top"><span class="name">' + esc(c.name) + (c.pinned ? ' ' + ic('bookmark') : '') + (c.locked ? ' ' + ic('lock') : '') + '</span>' +
    '<span class="time">' + (lm ? nowTime(lm.time) : '') + '</span></div>' +
    '<div class="sub">' + ticks + preview + '</div></div>' +
    '<div class="meta">' + (c.unread > 0 ? '<span class="unread-badge">' + c.unread + '</span>' : '') +
    (isChatMuted(c) ? '<span class="mute-ico">' + ic('bell-off') + '</span>' : '') + '</div></div>';
}
function renderAll() { renderChats(); renderStatus(); renderCalls(); renderCalendar(); renderTodos(); renderSettings(); updateMyAvatar(); updatePlannerBadges(); }
function updateMyAvatar() {
  if (!state.user) return;
  ['my-status-avatar', 'settings-avatar'].forEach(function (id) { setAvatarEl($(id), state.user.color, state.user.name, state.user.photo); });
  $('settings-name').textContent = state.user.name;
  $('settings-bio').textContent = state.user.bio;
  $('settings-id').textContent = state.user.value;
}

/* ---------- OPEN / CLOSE CHAT ---------- */
function openChat(id) {
  var chat = getChat(id);
  if (!chat) return;
  if (chat.locked && !state.unlocked) { unlockLockedChats(); return; }
  currentChatId = id;
  chat.unread = 0; chat.markedUnread = false;
  save();
  /* REAL MODE: mark the other person's messages read, and subscribe to
     this chat's messages live. */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    if (state.settings.readReceipts !== false) window.KsriFirebase.markChatRead(id);
    else if (window.KsriFirebase.markChatDelivered) window.KsriFirebase.markChatDelivered(id);
    startRealMessages(id);
  }
  $('app-screen').classList.add('hidden');
  $('chat-screen').classList.remove('hidden');
  setAvatarEl($('chat-avatar'), chat.color, chat.name, chat.photo);
  $('chat-name').textContent = chat.name;
  updateChatStatus(chat);
  var wp = WALLPAPERS.find(function (w) { return w.id === chat.wallpaper; }) || WALLPAPERS[0];
  $('chat-screen').style.background = wp.css;
  var note = $('chat-wallpaper-note');
  if (chat.wallpaper !== 'default') { note.textContent = 'Wallpaper: ' + wp.label + ' · Disappearing messages: ' + (chat.disappearing === 'off' ? 'off' : chat.disappearing); note.classList.remove('hidden'); }
  else note.classList.add('hidden');
  var input = $('msg-input'); if (input) input.value = chat.draft || '';
  onTypingInput();
  renderMessages();
  renderSmartReplies();
  renderChats();
  renderSharedFilesBar();
}
function updateChatStatus(chat) {
  if (chat.restored) { $('chat-status').textContent = 'Restored backup · read-only copy on this phone'; return; }
  if (chat.typing) { $('chat-status').textContent = 'typing…'; return; }
  if (chat.isNotes) { $('chat-status').textContent = 'Your personal space'; return; }
  /* Real 1:1 — live presence from the profile listener (online only
     while the heartbeat is fresh; otherwise last seen). */
  if (chat.real && !chat.isGroup && chat.otherUid) { $('chat-status').textContent = presenceText(realUserCache[chat.otherUid], chat.otherUid); return; }
  $('chat-status').textContent = chat.online ? 'online' : 'last seen ' + nowTime(Date.now() - 3600000);
}
function closeChat() {
  persistCurrentDraft(); save();
  stopRealMessages();
  currentChatId = null;
  $('chat-screen').classList.add('hidden');
  $('app-screen').classList.remove('hidden');
  renderChats();
}

/* ---------- MESSAGES ---------- */
/* How many messages were shown the last time this chat rendered —
   only messages past that count animate in (see .msg-new). */
var lastMsgChatId = null;
var lastMsgShown = -1;
function renderMessages() {
  var chat = getChat(currentChatId);
  if (!chat) return;
  var q = '';
  var box = $('messages');
  var hs = histState(chat.id);
  var wasNearBottom = !box || (box.scrollHeight - box.scrollTop - box.clientHeight < 160);
  var prevTop = box ? box.scrollTop : 0;
  var html = '<div class="day-chip">' + ic('lock') + ' Messages are secured in transit and stored in Firebase · ' + todayLabel(Date.now()) + '</div>' +
    (chat.real && hs.hasMoreOlder ? '<button class="btn-outline load-older" onclick="loadOlderMessages(\'' + chat.id + '\')">' + (hs.loadingOlder ? 'Loading older…' : 'Load older messages') + '</button>' : '');
  var shown = 0;
  var prevShown = (currentChatId === lastMsgChatId) ? lastMsgShown : -1;
  chat.messages.forEach(function (m) {
    if (m._hiddenForMe) return; /* deleted for me in a real chat */
    if (q && (m.text || '').toLowerCase().indexOf(q) === -1) return;
    shown++;
    html += messageHtml(chat, m, prevShown >= 0 && shown > prevShown);
  });
  if (chat.typing) html += '<div class="typing"><i></i><i></i><i></i></div>';
  box.innerHTML = html;
  if (hs.highlightId) {
    var hel = box.querySelector ? box.querySelector('[data-mid="' + hs.highlightId + '"]') : null;
    if (hel) { hel.classList.add('msg-highlight'); if (hel.scrollIntoView) hel.scrollIntoView({ block: 'center' }); }
    else box.scrollTop = wasNearBottom ? box.scrollHeight : prevTop;
  } else {
    box.scrollTop = (prevShown < 0 || wasNearBottom) ? box.scrollHeight : prevTop;
  }
  lastMsgChatId = currentChatId;
  lastMsgShown = shown;
  updateChatStatus(chat);
  /* A floating window showing any chat stays in sync with the main
     screen's renders (its own send path renders it directly). */
  if (floatChatId) renderFloatMessages();
}
function messageHtml(chat, m, isNew) {
  var out = m.from === 'me';
  var cls = 'msg ' + (out ? 'out' : 'in') + (m.deleted ? ' deleted' : '') + (isNew ? ' msg-new' : '');
  var sender = '';
  if (!out && chat.isGroup) sender = '<div class="sender" style="color:' + (chat.color || '#8A7B66') + '">' + esc(m.from) + '</div>';
  var reply = '';
  if (m.replyTo) {
    var orig = chat.messages.find(function (x) { return x.id === m.replyTo; });
    if (orig) reply = '<div class="reply-box">↩ ' + esc(orig.from === 'me' ? 'You' : orig.from) + ': ' + esc(orig.text || '[media]').slice(0, 60) + '</div>';
  }
  var body = '';
  if (m.deleted) body = ic('x-circle') + ' This message was deleted';
  else if (m.viewOnce) body = viewOnceHtml(chat, m);
  else if (m.type === 'image') {
    var imgSrc = safeMediaSrc(m.dataUrl, 'image');
    body = imgSrc
      ? '<img class="attached" src="' + imgSrc + '" alt="photo">' + linkifyHtml(esc(m.text || '')) +
        '<button class="btn-link" style="text-align:left;margin:2px 0 0" onclick="event.stopPropagation();saveSharedPhoto(\'' + m.id + '\')">' + ic('download') + ' Save photo</button>'
      : ic('image') + ' Photo unavailable' + linkifyHtml(esc(m.text || ''));
  }
  else if (m.type === 'video') {
    /* A received direct-transfer video plays from the in-memory blob
       for this session (p2pBlobUrl) — after a restart the blob is
       gone and the durable Documents/Ksri copy is the file. */
    var videoSrc = p2pBlobUrl(m) || safeMediaSrc(m.dataUrl, 'video') || safeFileUrl(m.fileUrl);
    /* A video still arriving over a direct transfer shows a live
       progress bar instead of the Save button: there is nothing to
       save yet. */
    var vProg = m.pendingUpload ? '<div class="upload-progress"><i style="width:' + (m.uploadPct || 0) + '%"></i></div><span class="tiny muted">' + (m.p2pGroupLabel || (m.p2pDirection === 'receiving' ? 'Receiving… ' : 'Uploading… ')) + (m.uploadPct || 0) + '%</span>' : '';
    body = videoSrc
      ? '<video class="attached-video" controls preload="metadata" src="' + videoSrc + '"></video>' + linkifyHtml(esc(m.text || '')) + vProg +
        (m.pendingUpload ? '' : '<button class="btn-link" style="text-align:left;margin:2px 0 0" onclick="event.stopPropagation();saveSharedFile(\'' + m.id + '\')">' + ic('download') + ' Save video</button>') +
        (m._autoSaved ? '<span class="tiny muted"> ✓ Saved to Ksri folder</span>' : '')
      : (m.pendingUpload ? vProg + linkifyHtml(esc(m.text || '')) : ic('video') + ' Video unavailable' + linkifyHtml(esc(m.text || '')));
  }
  else if (m.type === 'file') {
    var icon = FILE_ICONS[m.fileKind] || ic('file');
    var fname = esc(m.fileName || 'File');
    var fsize = m.fileSize ? formatFileSize(m.fileSize) : '';
    /* A received direct-transfer file plays from the in-memory blob
       for this session (p2pBlobUrl) — after a restart the blob is
       gone and the durable Documents/Ksri copy is the file. */
    var p2pUrl = p2pBlobUrl(m);
    var open = '';
    if (m.fileKind === 'image' && (m.dataUrl || p2pUrl)) {
      var fImg = p2pUrl || safeMediaSrc(m.dataUrl, 'image');
      if (fImg) open = '<img class="attached" src="' + fImg + '" alt="photo">';
    } else if (m.fileKind === 'video') {
      var fVid = p2pUrl || safeMediaSrc(m.dataUrl, 'video') || safeFileUrl(m.fileUrl);
      if (fVid) open = '<video class="attached-video" controls preload="metadata" src="' + fVid + '"></video>';
    } else if (m.fileKind === 'audio') {
      var fAud = p2pUrl || safeMediaSrc(m.dataUrl, 'audio') || safeFileUrl(m.fileUrl);
      if (fAud) open = '<audio controls preload="metadata" src="' + fAud + '"></audio>';
      else if (m.fileUrl) {
        var fAudUrl = safeFileUrl(m.fileUrl);
        if (fAudUrl) open = '<a class="btn-link" style="display:block;margin:2px 0" href="' + fAudUrl + '" target="_blank" rel="noopener">' + ic('download') + ' Open / download</a>';
      }
    } else if (m.fileUrl) {
      var fUrl = safeFileUrl(m.fileUrl);
      if (fUrl) open = '<a class="btn-link" style="display:block;margin:2px 0" href="' + fUrl + '" target="_blank" rel="noopener">' + ic('download') + ' Open / download</a>';
    } else if (m.dataUrl) {
      open = ''; /* small inline file — the Save button below downloads it */
    }
    if (!open && !m.dataUrl && !m.fileUrl && !p2pUrl && !m.pendingUpload) open = '<span class="muted tiny">File unavailable</span>';
    /* A file still uploading — or still arriving over a direct
       transfer — shows a live progress bar instead of the Save
       button: there is nothing to save yet. */
    var prog = m.pendingUpload ? '<div class="upload-progress"><i style="width:' + (m.uploadPct || 0) + '%"></i></div><span class="tiny muted">' + (m.p2pGroupLabel || (m.p2pDirection === 'receiving' ? 'Receiving… ' : 'Uploading… ')) + (m.uploadPct || 0) + '%</span>' : '';
    var saveBtn = m.pendingUpload ? '' : '<button class="btn-link" style="text-align:left;margin:2px 0 0" onclick="event.stopPropagation();saveSharedFile(\'' + m.id + '\')">' + ic('download') + ' Save file</button>';
    body = '<div class="file-card"><span class="file-ic">' + icon + '</span> <b>' + fname + '</b> <span class="muted tiny">' + esc(fsize) + '</span>' + open + prog +
      saveBtn +
      (m._autoSaved ? '<span class="tiny muted"> ✓ Saved to Ksri folder</span>' : '') + '</div>' + linkifyHtml(esc(m.text || ''));
  }
  else if (m.type === 'voice') {
    var audioSrc = safeMediaSrc(m.dataUrl, 'audio');
    var vSecs = voiceSecsOf(m);
    body = audioSrc
      ? '<div class="voice-note">' + ic('mic') + ' <audio controls src="' + audioSrc + '"></audio>' +
        /* The native player's own duration reads 00:00 for a
           MediaRecorder webm (no duration metadata) — show the
           length the sender stored instead, so the note's real
           duration is visible at a glance. */
        (vSecs != null ? '<span class="muted tiny" style="margin-left:6px">' + fmtDur(vSecs) + '</span>' : '') + '</div>'
      : ic('mic') + ' Voice message unavailable';
  }
  else if (m.type === 'poll') body = pollHtml(chat, m);
  else if (m.type === 'live-location') body = liveLocationHtml(chat, m);
  else body = linkPreviewCardHtml(m.text) + linkifyHtml(esc(m.text));
  if (m.translated) body += '<div class="translated">' + ic('globe') + ' ' + esc(LANG_NAMES[m.translated.lang]) + ': ' + esc(m.translated.text) + '</div>';
  if (m.edited && !m.deleted) body += ' <span class="muted tiny">(edited)</span>';
  if (m.backupNote) body += '<div class="muted tiny">' + esc(m.backupNote) + '</div>';
  var reacts = '';
  var keys = Object.keys(m.reactions || {});
  if (keys.length) reacts = '<span class="reactions">' + keys.join(' ') + '</span>';
  var ticks = '';
  if (out && !m.deleted) ticks = '<span class="ticks"' + (m.status === 'delivered' ? ' style="color:var(--muted)" title="Delivered"' : '') + '>' + (m.ticks >= 2 || m.status === 'delivered' ? '✓✓' : '✓') + '</span>';
  var star = m.starred ? '<span class="star">★</span> ' : '';
  return '<div class="' + cls + '" data-mid="' + m.id + '" onclick="onMsgTap(\'' + m.id + '\',event)" oncontextmenu="event.preventDefault();openMessageMenu(\'' + m.id + '\')">' +
    sender + reply + body + reacts +
    '<span class="meta">' + star + nowTime(m.time) + ' ' + ticks + '</span></div>';
}
/* ---------- VIEW-ONCE PHOTOS & VIDEOS ----------
   A view-once photo/video is seen exactly once, then it is gone:
   - Sending: type image/video + viewOnce: true + viewOnceState:
     'unopened'. Photos go inline (compressed, as before); videos
     always travel direct (P2P) in a real 1:1 chat — never inline,
     never Storage — and need the peer online.
   - Receiving: an unopened message renders as a "Tap to view once"
     placeholder — no thumbnail, no auto-play, no Save button.
   - Viewing: one full-screen look. Closing the viewer marks the
     message viewed on BOTH phones (Firestore update via
     markViewOnceViewed, which also deletes the media fields) and
     drops the local copy + revokes any blob URL.
   - Enforcement: view-once media is excluded from the Documents/Ksri
     auto-save (attachmentOf), from localStorage (save()) and from
     backups (exportBackup), and cannot be saved or forwarded.
   - NOT implemented: screenshot detection. Android/WebView cannot
     reliably tell the app a screenshot was taken, so a determined
     recipient can still capture the screen — say so, don't pretend
     otherwise. */
var viewOnceOpen = null; /* { chatId, mid } while the viewer is open */
function viewOnceHtml(chat, m) {
  var kind = m.type === 'video' ? 'video' : 'photo';
  if (m.viewOnceState === 'viewed') return '<div class="viewonce">' + ic('eye-off') + ' Viewed once</div>';
  if (m.pendingUpload) {
    return '<div class="viewonce">' + ic('eye') + ' View-once ' + kind +
      '<div class="upload-progress"><i style="width:' + (m.uploadPct || 0) + '%"></i></div>' +
      '<span class="tiny muted">' + (m.p2pDirection === 'receiving' ? 'Receiving… ' : 'Uploading… ') + (m.uploadPct || 0) + '%</span></div>';
  }
  /* The sender never re-opens their own view-once media (real chat);
     in a local chat the sender IS the only viewer, so it opens once. */
  if (m.from === 'me' && chat.real) return '<div class="viewonce">' + ic('eye') + ' View-once ' + kind + ' — sent</div>';
  return '<button class="viewonce-tap" onclick="event.stopPropagation();openViewOnce(\'' + m.id + '\')">' + ic('eye') + ' Tap to view once</button>';
}
/* The viewer may open from the chat or the floating window, so find
   the message across chats instead of assuming currentChatId. */
function findViewOnceMessage(mid) {
  var order = [];
  if (currentChatId) { var c0 = getChat(currentChatId); if (c0) order.push(c0); }
  if (typeof floatChatId !== 'undefined' && floatChatId && floatChatId !== currentChatId) { var cf = getChat(floatChatId); if (cf) order.push(cf); }
  state.chats.forEach(function (c) { if (order.indexOf(c) === -1) order.push(c); });
  for (var i = 0; i < order.length; i++) {
    var m = (order[i].messages || []).find(function (x) { return x.id === mid; });
    if (m) return { chat: order[i], m: m };
  }
  return null;
}
/* Media source for the one view: the received direct-transfer blob
   first (P2P video), then the inline data URL, then a Storage link.
   Every source is validated exactly like normal rendering — an
   untrusted value never reaches the page. */
function viewOnceMediaSrc(m) {
  var p2p = p2pBlobUrl(m);
  if (p2p) return { src: p2p, kind: m.type === 'video' ? 'video' : 'image' };
  if (m.dataUrl) {
    var s = safeMediaSrc(m.dataUrl, m.type === 'video' ? 'video' : 'image');
    if (s) return { src: s, kind: m.type === 'video' ? 'video' : 'image' };
  }
  if (m.fileUrl) {
    var f = safeFileUrl(m.fileUrl);
    if (f) return { src: f, kind: 'video' };
  }
  return null;
}
function openViewOnce(mid) {
  if (viewOnceOpen) return;
  var found = findViewOnceMessage(mid); if (!found) return;
  var m = found.m;
  if (!m.viewOnce || m.viewOnceState === 'viewed') return;
  var media = viewOnceMediaSrc(m);
  if (!media) { toast(m.pendingUpload ? 'Still arriving — wait for it to finish.' : 'This photo is no longer available.'); return; }
  viewOnceOpen = { chatId: found.chat.id, mid: m.id };
  var inner = media.kind === 'video'
    ? '<video class="viewonce-media" controls autoplay playsinline src="' + media.src + '"></video>'
    : '<img class="viewonce-media" src="' + media.src + '" alt="view-once photo">';
  openModal('<div class="viewonce-viewer">' + inner +
    '<button class="btn-outline viewonce-close" onclick="closeModal()">Close</button>' +
    '<p class="muted small">One view only — closing removes it everywhere.</p></div>');
  $('modal').classList.add('modal-viewonce');
}
/* The one view is spent: flip the state locally, drop the media and
   any session blob, and tell Firestore (which deletes the media
   fields there too, so the other phone's copy flips to "Viewed
   once" through the live listener). */
function markViewOnceViewed(chatId, mid) {
  var chat = getChat(chatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m || !m.viewOnce) return;
  if (m.viewOnceState === 'viewed') return;
  m.viewOnceState = 'viewed';
  delete m.dataUrl; delete m.fileUrl;
  if (p2pBlobs[mid]) {
    try { if (typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(p2pBlobs[mid].url); } catch (e) { /* ignore */ }
    delete p2pBlobs[mid];
  }
  if (m.p2pTransferId && p2pBlobByTransfer[m.p2pTransferId]) delete p2pBlobByTransfer[m.p2pTransferId];
  if (chat.real && firebaseReady && window.KsriFirebase && window.KsriFirebase.markViewOnceViewed) {
    window.KsriFirebase.markViewOnceViewed(chat.id, mid).catch(function () { /* best effort */ });
  }
  save(); renderMessages();
  if (typeof floatChatId !== 'undefined' && floatChatId === chat.id) renderFloatMessages();
  renderChats();
}
function pollHtml(chat, m) {
  var total = m.poll.options.reduce(function (s, o) { return s + o.votes; }, 0) || 1;
  var html = '<b>' + ic('chart') + ' ' + esc(m.poll.question) + '</b>';
  m.poll.options.forEach(function (o, i) {
    var pct = Math.round(o.votes / total * 100);
    html += '<div class="poll-opt' + (m.poll.voted === i ? ' voted' : '') + '" onclick="event.stopPropagation();votePoll(\'' + m.id + '\',' + i + ')">' +
      esc(o.text) + ' · ' + o.votes + ' vote' + (o.votes === 1 ? '' : 's') + ' (' + pct + '%)' +
      '<div class="poll-bar"><i style="width:' + pct + '%"></i></div></div>';
  });
  html += '<div class="tiny muted">Tap an option to vote · ' + total + ' total votes</div>';
  return html;
}
function votePoll(mid, idx) {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m || !m.poll) return;
  if (m.poll.voted === idx) { m.poll.options[idx].votes = Math.max(0, m.poll.options[idx].votes - 1); m.poll.voted = null; }
  else {
    if (m.poll.voted !== null) m.poll.options[m.poll.voted].votes = Math.max(0, m.poll.options[m.poll.voted].votes - 1);
    m.poll.options[idx].votes++; m.poll.voted = idx;
  }
  /* REAL MODE: poll votes are shared — write the counts to Firestore.
     (Your own vote highlight is local; counts are what sync.) */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.updateMessageFields(chat.id, mid, { poll: m.poll }).catch(function () { /* best effort */ });
  }
  save(); renderMessages();
}
function onMsgTap(mid, ev) {
  // Single tap: toggle reaction bar on long-press only; plain tap does nothing.
  if (ev && ev.detail === 2) openMessageMenu(mid);
}
function renderSmartReplies() {
  var chat = getChat(currentChatId);
  var bar = $('smart-replies');
  if (!chat || chat.isNotes) { bar.innerHTML = ''; return; }
  /* Keyword replies only — the model smart-reply path was removed
     with on-device AI, so these never change after render. */
  bar.innerHTML =
    SMART_REPLIES.slice(0, 4).map(function (r) { return '<button onclick="sendSmartReply(\'' + esc(r).replace(/'/g, "\\'") + '\')">' + esc(r) + '</button>'; }).join('');
}
function sendSmartReply(text) { $('msg-input').value = text; sendMessage(); }
function onTypingInput() {
  scheduleDraftSave();
  var v = $('msg-input').value.trim();
  $('send-btn').style.display = v ? 'block' : 'none';
  $('mic-btn').style.display = v ? 'none' : 'block';
  /* REAL MODE: broadcast a typing indicator (only when it changes, so we
     do not write to Firestore on every keystroke). */
  if (firebaseReady && realMode && currentChatId) {
    var c = getChat(currentChatId);
    if (c && c.real && realTypingSent !== !!v) {
      realTypingSent = !!v;
      window.KsriFirebase.setTyping(currentChatId, !!v);
    }
  }
}

/* ---------- SEND + SIMULATED REPLIES ---------- */
function pushMessage(chat, m) {
  chat.messages.push(m);
  if (chat.disappearing !== 'off') {
    var hours = chat.disappearing === '24h' ? 24 : 168;
    setTimeout(function () {
      var i = chat.messages.indexOf(m);
      if (i !== -1) { chat.messages.splice(i, 1); save(); if (currentChatId === chat.id) renderMessages(); }
    }, hours * 3600000);
  }
}
function sendMessage() {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  var input = $('msg-input');
  var text = input.value.trim();
  if (!text) return;
  /* REAL MODE: send to Firestore — the live listener echoes it back, and
     the other phone receives it. No simulated reply in real chats. */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    var extra = {};
    if (replyToId) extra.replyTo = replyToId;
    input.value = ''; clearChatDraft(chat); replyToId = null; $('reply-preview').classList.add('hidden');
    onTypingInput();
    realTypingSent = false;
    window.KsriFirebase.sendChatMessage(chat.id, text, extra).catch(function (e) {
      toastError('Could not send: ' + plainError(e));
    });
    return;
  }
  var m = msg('me', text, 0, { ticks: 1, replyTo: replyToId || undefined });
  pushMessage(chat, m);
  input.value = ''; clearChatDraft(chat); replyToId = null; $('reply-preview').classList.add('hidden');
  onTypingInput();
  save(); renderMessages();
  setTimeout(function () { m.ticks = 2; save(); if (currentChatId === chat.id) renderMessages(); }, 900);
  if (chat.isNotes) return;
  setTimeout(function () {
    chat.typing = true; save(); if (currentChatId === chat.id) renderMessages();
    setTimeout(function () {
      chat.typing = false;
      var reply = CANNED[Math.floor(Math.random() * CANNED.length)];
      pushMessage(chat, msg(chat.isGroup ? (chat.members ? chat.members[0] : chat.name) : chat.id, reply, 0, { ticks: 2 }));
      save(); if (currentChatId === chat.id) { renderMessages(); renderSmartReplies(); }
      renderChats();
    }, 1400 + Math.random() * 800);
  }, 1200 + Math.random() * 800);
}
/* ---------- EMOJI / ATTACH / VOICE ---------- */
function toggleEmojiPicker() {
  var p = $('emoji-picker');
  if (p.classList.contains('hidden')) {
    p.innerHTML = EMOJIS.map(function (e) { return '<button onclick="insertEmoji(\'' + e + '\')">' + e + '</button>'; }).join('');
    p.classList.remove('hidden');
  } else p.classList.add('hidden');
}
function insertEmoji(e) { var i = $('msg-input'); i.value += e; i.focus(); onTypingInput(); }
/* ---------- PHOTO COMPRESSION (Firestore ~1 MB/message cap) ----------
   A photo bigger than ~1 MB cannot be a Firestore message, and the
   old code just refused it. Downscale to 1280px (640px if needed) and
   step the JPEG quality down until the result fits under
   PHOTO_MAX_BYTES. The budget is measured on the STORED data-URL
   string: Firestore's limit counts the base64 string, not the decoded
   bytes, so measuring decoded bytes let a "900,000-byte" photo through
   as a ~1,200,000-character string that Firestore refused. */
var PHOTO_MAX_DIMENSION = 1280;
var PHOTO_MAX_BYTES = 900000;
var PHOTO_QUALITIES = [0.9, 0.75, 0.6, 0.5, 0.4];
/* Profile photos are stored INSIDE the Firestore profile doc (1 MB
   doc limit, shared with the name/bio), so the budget is much
   tighter than an attachment: a square 256px JPEG, ~200 KB max. */
var AVATAR_SIZE = 256;
var AVATAR_MAX_BYTES = 200000;
var AVATAR_QUALITIES = [0.75, 0.6, 0.5, 0.4];
function estimateDataUrlBytes(dataUrl) {
  /* The stored string is ASCII, so its length IS its byte size.
     Do NOT measure decoded bytes here — see the header comment. */
  return String(dataUrl || '').length;
}
function scaledDimensions(w, h, maxDim) {
  if (w <= maxDim && h <= maxDim) return { width: w, height: h };
  var s = Math.min(maxDim / w, maxDim / h);
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}
function nextCompressionQuality(q) {
  var i = PHOTO_QUALITIES.indexOf(q);
  if (i === -1 || i + 1 >= PHOTO_QUALITIES.length) return null;
  return PHOTO_QUALITIES[i + 1];
}
function compressImageDataUrl(dataUrl, done) {
  /* Already small enough — send as-is. Without a canvas (tests, very
     old WebView) the original is returned and the size check in
     attachPhoto decides. */
  if (estimateDataUrlBytes(dataUrl) <= PHOTO_MAX_BYTES) { done(dataUrl); return; }
  if (typeof document === 'undefined' || typeof Image === 'undefined') { done(dataUrl); return; }
  var img = new Image();
  img.onload = function () {
    try {
      var canvas = document.createElement('canvas');
      var ctx2 = canvas.getContext && canvas.getContext('2d');
      if (!ctx2) { done(dataUrl); return; }
      /* Try full size first, then half size: a very detailed photo can
         still exceed the budget at 1280px / quality 0.4, and halving
         the dimensions almost always brings it under. */
      var dims = [PHOTO_MAX_DIMENSION, 640];
      var out = null;
      for (var di = 0; di < dims.length && !(out && estimateDataUrlBytes(out) <= PHOTO_MAX_BYTES); di++) {
        var dim = scaledDimensions(img.width, img.height, dims[di]);
        canvas.width = dim.width; canvas.height = dim.height;
        ctx2.drawImage(img, 0, 0, dim.width, dim.height);
        var quality = PHOTO_QUALITIES[0];
        while (quality !== null) {
          try { out = canvas.toDataURL('image/jpeg', quality); } catch (e) { break; }
          if (!out || estimateDataUrlBytes(out) <= PHOTO_MAX_BYTES) break;
          quality = nextCompressionQuality(quality);
        }
      }
      done(out || dataUrl);
    } catch (e) { done(dataUrl); }
  };
  img.onerror = function () { done(dataUrl); };
  img.src = dataUrl;
}
function compressAvatarDataUrl(dataUrl, done) {
  /* Already small enough — send as-is. Without a canvas (tests, very
     old WebView) the original is returned; the caller still checks
     the budget and refuses an oversized photo plainly. */
  if (estimateDataUrlBytes(dataUrl) <= AVATAR_MAX_BYTES) { done(dataUrl); return; }
  if (typeof document === 'undefined' || typeof Image === 'undefined') { done(dataUrl); return; }
  var img = new Image();
  img.onload = function () {
    try {
      var canvas = document.createElement('canvas');
      var ctx2 = canvas.getContext && canvas.getContext('2d');
      if (!ctx2) { done(dataUrl); return; }
      /* Centre-crop to a square, then step down (256 → 192 → 128)
         and through the qualities until it fits the 200 KB budget.
         The raw full-size image is never stored. */
      var side = Math.min(img.width, img.height);
      var sx = Math.floor((img.width - side) / 2), sy = Math.floor((img.height - side) / 2);
      var out = null;
      var sizes = [AVATAR_SIZE, 192, 128];
      for (var si = 0; si < sizes.length && !(out && estimateDataUrlBytes(out) <= AVATAR_MAX_BYTES); si++) {
        canvas.width = sizes[si]; canvas.height = sizes[si];
        ctx2.drawImage(img, sx, sy, side, side, 0, 0, sizes[si], sizes[si]);
        var qi = 0;
        while (qi < AVATAR_QUALITIES.length) {
          try { out = canvas.toDataURL('image/jpeg', AVATAR_QUALITIES[qi]); } catch (e) { break; }
          if (!out || estimateDataUrlBytes(out) <= AVATAR_MAX_BYTES) break;
          qi++;
        }
      }
      done(out || dataUrl);
    } catch (e) { done(dataUrl); }
  };
  img.onerror = function () { done(dataUrl); };
  img.src = dataUrl;
}
function attachPhoto(ev) {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) { ev.target.value = ''; return; }
  var file = ev.target.files[0]; if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    var original = String(reader.result);
    try {
      compressImageDataUrl(original, function (dataUrl) {
        if (estimateDataUrlBytes(dataUrl) > PHOTO_MAX_BYTES) {
          toastError('This photo is still too large after compression — try a smaller photo.');
          return;
        }
        openMediaPreview(chat, 'image', dataUrl, { dataUrl: dataUrl });
      });
    } catch (e) {
      if (estimateDataUrlBytes(original) > PHOTO_MAX_BYTES) { toastError('This photo is still too large after compression — try a smaller photo.'); return; }
      openMediaPreview(chat, 'image', original, { dataUrl: original });
    }
  };
  reader.readAsDataURL(file);
  ev.target.value = '';
}
function sendPhoto(chat, dataUrl, viewOnce, caption) {
  /* REAL MODE: photos go into the Firestore message (compressed above
     so they fit the ~1 MB document limit). */
  if (viewOnce && chat.isGroup) { toastError('View-once photos work in 1:1 chats for now.'); return; }
  var extra = { type: 'image', dataUrl: dataUrl };
  if (viewOnce) { extra.viewOnce = true; extra.viewOnceState = 'unopened'; }
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.sendChatMessage(chat.id, caption || 'Photo', extra).catch(function (e) {
      toastError('Could not send photo: ' + plainError(e));
    });
    save(); renderChats();
    toast(viewOnce ? 'View-once photo sent' : 'Photo sent');
    return;
  }
  pushMessage(chat, msg('me', caption || 'Photo', 0, Object.assign({ ticks: 1 }, extra)));
  save(); renderMessages(); renderChats();
  toast(viewOnce ? 'View-once photo sent' : 'Photo sent');
}
/* ---------- MEDIA PREVIEW + VIEW-ONCE TOGGLE ----------
   Photos and videos are previewed before sending — the preview is
   where the sender flips view-once on. The toggle is a circled "1"
   (WhatsApp-style); off by default, so a normal send is unchanged.
   On Send, photos go through sendPhoto and videos through
   sendFileMessage / sendBigFile with the flag threaded through. */
var mediaPreview = null; /* { chatId, kind, previewUrl, dataUrl, file, meta, viewOnce } */
function openMediaPreview(chat, kind, src, ctx) {
  mediaPreview = {
    chatId: chat.id, kind: kind,
    previewUrl: (src && src.indexOf('blob:') === 0) ? src : null,
    dataUrl: (ctx && ctx.dataUrl) || null, file: (ctx && ctx.file) || null,
    meta: (ctx && ctx.meta) || null, viewOnce: false
  };
  var media = kind === 'video'
    ? (src ? '<video class="preview-media" controls preload="metadata" src="' + src + '"></video>' : '<p class="muted">' + esc((mediaPreview.meta && mediaPreview.meta.fileName) || 'Video') + '</p>')
    : '<img class="preview-media" src="' + src + '" alt="photo preview">';
  openModal('<h3>' + (kind === 'video' ? 'Send video?' : 'Send photo?') + '</h3>' + media +
    '<button id="viewonce-toggle" class="viewonce-toggle" onclick="toggleMediaPreviewViewOnce()"><span class="vo-1">1</span> View once</button>' +
    '<p class="muted small">View-once photos and videos disappear after they are viewed once, and are never saved to the phone.</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="sendMediaPreview()">Send</button></div>');
}
function toggleMediaPreviewViewOnce() {
  if (!mediaPreview) return;
  mediaPreview.viewOnce = !mediaPreview.viewOnce;
  var b = $('viewonce-toggle'); if (b) b.classList.toggle('on', mediaPreview.viewOnce);
}
function sendMediaPreview() {
  var ctx = mediaPreview; if (!ctx) return;
  var chat = getChat(ctx.chatId); if (!chat) { closeModal(); return; }
  var viewOnce = !!ctx.viewOnce;
  if (viewOnce && chat.isGroup) { toastError('View-once photos and videos work in 1:1 chats for now.'); return; }
  closeModal();
  if (ctx.kind === 'image') { sendPhoto(chat, ctx.dataUrl, viewOnce); return; }
  /* Video: view-once always travels direct (P2P) in a real chat —
     never inline, never Storage. In a local chat there is no peer,
     so a small view-once video goes inline (it never leaves the
     phone); a big one cannot go anywhere — say so plainly. */
  if (viewOnce) {
    if (chat.real) { sendBigFile(chat, ctx.meta, ctx.file, true); return; }
    if (!ctx.dataUrl) { toastError('That video is too large for a view-once message in this chat.'); return; }
    sendFileMessage(chat, ctx.meta, ctx.dataUrl, null, null, true); return;
  }
  if (ctx.dataUrl && estimateDataUrlBytes(ctx.dataUrl) <= PHOTO_MAX_BYTES) { sendFileMessage(chat, ctx.meta, ctx.dataUrl, null); return; }
  sendBigFile(chat, ctx.meta, ctx.file, false);
}
/* A video's preview source: the inline data URL when it fits, else
   an object URL for the file (never read a big file into memory just
   to preview it). */
function previewUrlFor(file) {
  try { if (typeof URL !== 'undefined' && URL.createObjectURL) return URL.createObjectURL(file); } catch (e) { /* ignore */ }
  return null;
}
function openVideoPreview(chat, meta, file) {
  if (fitsInline(file.size)) {
    readFileAsDataURL(file, function (dataUrl) {
      if (!dataUrl) { toastError('Could not read that file — try again.'); return; }
      /* A file from a cloud provider can report size 0 and still read
         bigger than the budget — preview it for the direct send
         instead of blaming the read. */
      if (estimateDataUrlBytes(dataUrl) > PHOTO_MAX_BYTES) { openMediaPreview(chat, 'video', previewUrlFor(file), { file: file, meta: meta }); return; }
      openMediaPreview(chat, 'video', dataUrl, { file: file, meta: meta, dataUrl: dataUrl });
    });
    return;
  }
  openMediaPreview(chat, 'video', previewUrlFor(file), { file: file, meta: meta });
}

/* ---------- VIDEO EDITOR (auto-edit, not generation) ----------
   www/video-editor.js builds a storyboard from the chat's own photos
   and clips from a text instruction, using its template path only
   (the on-device AI engine seam was removed with on-device AI).
   The MP4 render is the native Media3 plugin (ksri-video-export):
   it can only open real files (file://, content://, http(s):// or an
   absolute path) — a data: URL or a blob: URL is skipped there, so
   shots are materialised into the app cache first (below). Captions
   export in one style only and transitions export as hard cuts
   (Transformer cannot crossfade) — the preview is prettier than the
   export, and the UI says so instead of promising otherwise.
   Sending reuses the EXISTING file-send path (sendFileMessage for a
   small video, sendBigFile for a big one) — never a reimplemented
   one. Exported MP4s land in Documents/Ksri via the plugin. */
var videoEditorState = null; /* { chatId, media, editor, storyboard, previewCtl, exportResult, exporting, pollId } */
function videoEditorMediaOf(chat) {
  /* Photos and clips already in this chat. View-once media is never
     gathered (it must never be saved or exported). */
  var out = [];
  (chat.messages || []).forEach(function (m) {
    if (!m || m.deleted || m.viewOnce) return;
    var kind = null, src = null;
    if (m.type === 'image' && m.dataUrl) {
      kind = 'photo'; src = safeMediaSrc(m.dataUrl, 'image');
    } else if (m.type === 'video') {
      kind = 'video'; src = safeMediaSrc(m.dataUrl, 'video') || safeFileUrl(m.fileUrl);
    } else if (m.type === 'file' && (m.fileKind === 'image' || m.fileKind === 'video')) {
      kind = m.fileKind === 'image' ? 'photo' : 'video';
      if (kind === 'photo') src = p2pBlobUrl(m) || safeMediaSrc(m.dataUrl, 'image');
      else src = p2pBlobUrl(m) || safeMediaSrc(m.dataUrl, 'video') || safeFileUrl(m.fileUrl);
    }
    if (kind && src) out.push({ id: 've_' + m.id, kind: kind, src: src, name: m.fileName || (kind === 'photo' ? 'photo' : 'video'), msgId: m.id });
  });
  return out;
}
function openVideoEditor(chatId) {
  var chat = getChat(chatId); if (!chat) { toastError('Chat not found.'); return; }
  if (!window.KsriVideoEditor) { toastError('The video editor is not available — update to the newest build.'); return; }
  var media = videoEditorMediaOf(chat);
  if (!media.length) { toast('No photos or clips in this chat yet — send some first.'); return; }
  videoEditorState = { chatId: chatId, media: media, editor: null, storyboard: null, previewCtl: null, exportResult: null, exporting: false, pollId: null };
  openModal('<h3>' + ic('video') + ' Create video — ' + esc(chat.name) + '</h3>' +
    '<p class="muted small">Auto-edit from your photos and clips — not AI video generation. ' + media.length + ' photo(s) / clip(s) from this chat. Transitions export as hard cuts.</p>' +
    '<input id="ve-instruction" type="text" placeholder="Describe the story — e.g. fast happy birthday story" maxlength="120">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="buildVideoEditorStory()">Build story</button></div>' +
    '<div id="ve-editor"></div>');
}
function buildVideoEditorStory() {
  var st = videoEditorState; if (!st) return;
  var VE = window.KsriVideoEditor; if (!VE) { toastError('The video editor is not available — update to the newest build.'); return; }
  var instruction = ($('ve-instruction') && $('ve-instruction').value) || '';
  toast('Building your story…');
  /* Template-only: buildStoryboardAsync builds the storyboard from
     its mood/template path — no AI engine is passed any more. */
  VE.buildStoryboardAsync(st.media, instruction, {}).then(function (sb) {
    if (!sb || !sb.shots || !sb.shots.length) { toastError('Could not build the story — try again.'); return; }
    st.storyboard = sb;
    st.editor = VE.createEditor(sb);
    st.exportResult = null;
    renderVideoEditor();
  }).catch(function () {
    toastError('Could not build the story — try again.');
  });
}
function videoEditorShotRowHtml(sb, shot, i) {
  var VE = window.KsriVideoEditor;
  var moves = (VE && VE.MOVES) || ['none', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'dolly'];
  var transitions = (VE && VE.TRANSITIONS) || ['cut', 'fade', 'slide', 'zoom', 'whip-pan', 'cross-dissolve'];
  var opts = function (list, cur) {
    return list.map(function (v) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + v + '</option>'; }).join('');
  };
  var secs = ((shot.durationMs || 2000) / 1000).toFixed(1);
  var trim = '';
  if (shot.kind === 'video') {
    trim = '<label class="tiny muted">Trim (s) <input id="ve-trim-start-' + shot.id + '" type="number" min="0" step="0.1" value="0" style="width:56px"> – ' +
      '<input id="ve-trim-end-' + shot.id + '" type="number" min="0.1" step="0.1" value="' + secs + '" style="width:56px"></label>' +
      '<button class="btn-outline" onclick="videoEditorTrimShot(\'' + shot.id + '\')">Apply trim</button>';
  }
  return '<div class="ve-shot" style="border-top:1px solid var(--border);padding:8px 0">' +
    '<b>' + (i + 1) + '. ' + (shot.kind === 'video' ? 'Clip' : 'Photo') + '</b> <span class="muted tiny">' + esc(shot.caption || '') + '</span><br>' +
    '<input id="ve-cap-' + shot.id + '" type="text" maxlength="120" value="' + esc(shot.caption || '') + '" placeholder="Caption" onchange="videoEditorSetShot(\'' + shot.id + '\',\'caption\',this.value)">' +
    '<label class="tiny muted">Secs <input id="ve-dur-' + shot.id + '" type="number" min="0.5" max="10" step="0.5" value="' + secs + '" style="width:56px" onchange="videoEditorSetShot(\'' + shot.id + '\',\'duration\',this.value)"></label> ' +
    '<label class="tiny muted">Move <select onchange="videoEditorSetShot(\'' + shot.id + '\',\'move\',this.value)">' + opts(moves, shot.move) + '</select></label> ' +
    '<label class="tiny muted">Transition <select onchange="videoEditorSetShot(\'' + shot.id + '\',\'transition\',this.value)">' + opts(transitions, shot.transition) + '</select></label><br>' +
    trim +
    '<button class="btn-outline" onclick="videoEditorMoveShot(\'' + shot.id + '\',-1)">↑</button> ' +
    '<button class="btn-outline" onclick="videoEditorMoveShot(\'' + shot.id + '\',1)">↓</button> ' +
    '<button class="btn-outline" onclick="videoEditorRemoveShot(\'' + shot.id + '\')">✕ Remove</button>' +
    '</div>';
}
function renderVideoEditor() {
  var st = videoEditorState; if (!st || !st.editor) return;
  var VE = window.KsriVideoEditor; if (!VE) return;
  var sb = st.editor.getStoryboard();
  var box = $('ve-editor'); if (!box) return;
  if (st.previewCtl) { try { st.previewCtl.stop(); } catch (e) {} st.previewCtl = null; }
  var aspects = (VE.ASPECTS || ['9:16', '16:9', '1:1']).map(function (a) {
    return '<option value="' + a + '"' + (a === sb.aspect ? ' selected' : '') + '>' + a + '</option>';
  }).join('');
  var sent = '';
  if (st.exportResult) {
    sent = '<p class="muted small">Saved to Documents/Ksri as ' + esc(st.exportResult.fileName || 'video.mp4') + '.</p>' +
      '<div class="modal-actions"><button class="btn-primary" onclick="sendVideoEditorExport()">Send to chat</button></div>';
  }
  box.innerHTML =
    '<div id="ve-preview"></div>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="previewVideoEditor()">▶ Preview</button>' +
    '<button class="btn-outline" onclick="stopVideoEditorPreview()">■ Stop</button></div>' +
    '<p class="muted small">Story: ' + esc(sb.title || '') + ' · ' + sb.shots.length + ' shot(s) · ' + Math.round((sb.totalMs || 0) / 1000) + 's · ' + esc(sb.aspect) + ' · template</p>' +
    '<label class="tiny muted">Aspect <select onchange="videoEditorSetAspect(this.value)">' + aspects + '</select></label> ' +
    '<label class="tiny muted">Music <input type="file" id="ve-music" accept="audio/*" onchange="videoEditorPickMusic()"></label>' +
    sb.shots.map(function (shot, i) { return videoEditorShotRowHtml(sb, shot, i); }).join('') +
    '<p id="ve-export-status" class="muted small">' + (st.exporting ? 'Exporting…' : '') + '</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Close</button>' +
    '<button class="btn-primary" onclick="exportVideoEditor()">' + (st.exporting ? 'Exporting…' : 'Export video') + '</button></div>' +
    sent;
  var prev = $('ve-preview');
  if (prev) st.previewCtl = VE.previewStoryboard(sb, prev);
}
function renderVideoEditorExportState(text) {
  var el = $('ve-export-status'); if (el) el.textContent = text || '';
}
function previewVideoEditor() {
  var st = videoEditorState; if (!st || !st.previewCtl) return;
  try { st.previewCtl.play(); } catch (e) { /* preview is best-effort */ }
}
function stopVideoEditorPreview() {
  var st = videoEditorState; if (!st || !st.previewCtl) return;
  try { st.previewCtl.stop(); } catch (e) { /* preview is best-effort */ }
}
function videoEditorSetShot(id, field, value) {
  var st = videoEditorState; if (!st || !st.editor) return;
  var ok = false;
  if (field === 'caption') ok = st.editor.setShotCaption(id, String(value || ''));
  else if (field === 'duration') {
    var secs = parseFloat(value);
    if (!isNaN(secs)) ok = st.editor.setShotDuration(id, Math.round(secs * 1000));
  }
  else if (field === 'move') ok = st.editor.setShotMove(id, String(value || ''));
  else if (field === 'transition') ok = st.editor.setShotTransition(id, String(value || ''));
  if (ok) renderVideoEditor();
}
function videoEditorTrimShot(id) {
  var st = videoEditorState; if (!st || !st.editor) return;
  var startEl = $('ve-trim-start-' + id), endEl = $('ve-trim-end-' + id);
  var start = startEl ? parseFloat(startEl.value) : NaN;
  var end = endEl ? parseFloat(endEl.value) : NaN;
  if (isNaN(start) || isNaN(end) || !(end > start)) { toastError('Enter a trim range — end after start.'); return; }
  if (!st.editor.trimShot(id, Math.round(start * 1000), Math.round(end * 1000))) { toastError('Only video clips can be trimmed.'); return; }
  renderVideoEditor();
}
function videoEditorMoveShot(id, dir) {
  var st = videoEditorState; if (!st || !st.editor) return;
  var shots = st.editor.getStoryboard().shots || [];
  var idx = -1;
  for (var i = 0; i < shots.length; i++) if (shots[i].id === id) { idx = i; break; }
  if (idx === -1) return;
  if (st.editor.moveShot(id, idx + dir)) renderVideoEditor();
}
function videoEditorRemoveShot(id) {
  var st = videoEditorState; if (!st || !st.editor) return;
  if (!st.editor.removeShot(id)) { toast('A story needs at least one shot.'); return; }
  renderVideoEditor();
}
function videoEditorSetAspect(value) {
  var st = videoEditorState; if (!st || !st.editor) return;
  if (st.editor.setAspect(String(value || ''))) renderVideoEditor();
}
function videoEditorPickMusic() {
  var st = videoEditorState; if (!st || !st.editor) return;
  var input = $('ve-music');
  var file = input && input.files && input.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    var dataUrl = String(reader.result || '');
    if (!dataUrl || dataUrl.indexOf('data:') !== 0) { toastError('Could not read that audio file.'); return; }
    /* The exporter opens files, not data: URLs — stage the track in
       the app cache on native (on the web the data URL is kept for
       the preview; export refuses there anyway). */
    if (!isNativeApp()) {
      if (st.editor.setMusic({ name: file.name, src: dataUrl })) { toast('Music set'); renderVideoEditor(); }
      return;
    }
    var Fs = getCapacitorPlugin('Filesystem');
    if (!Fs) { toastError('Could not save the music file.'); return; }
    var base64 = dataUrl.split(',')[1] || '';
    Fs.writeFile({ path: 'ksri-video/music-' + safeFileName(file.name || 'music'), data: base64, directory: 'CACHE', recursive: true }).then(function (res) {
      if (st.editor.setMusic({ name: file.name, src: (res && res.uri) || dataUrl })) { toast('Music set'); renderVideoEditor(); }
      else toastError('Could not use that music file.');
    }).catch(function () { toastError('Could not save the music file.'); });
  };
  try { reader.readAsDataURL(file); } catch (e) { toastError('Could not read that audio file.'); }
}
/* Materialise every shot into something the native exporter can
   open: file://, content:// and http(s):// pass through; data: URLs
   and P2P blob: URLs are staged into the app cache (native only).
   On the web the srcs stay as-is for the preview — export refuses
   plainly there, so no staging is ever needed. */
function videoEditorCacheDataUrl(dataUrl, kind, index) {
  if (!isNativeApp()) return Promise.resolve(dataUrl);
  var Fs = getCapacitorPlugin('Filesystem');
  if (!Fs) return Promise.resolve(dataUrl);
  var base64 = dataUrl.split(',')[1] || '';
  if (!base64) return Promise.resolve(dataUrl);
  /* The staged filename's extension must match the bytes: Media3
     picks its image decoder from the extension, so a PNG staged
     as .jpg is detected as JPEG and fails to decode ("Asset
     loader error"). Pick the extension from the data URL's own
     MIME type. */
  var mime = (dataUrl.match(/^data:([^;,]+);/) || [])[1] || '';
  var ext;
  if (kind === 'video') {
    ext = mime === 'video/webm' ? 'webm' : (mime === 'video/quicktime' ? 'mov' : 'mp4');
  } else {
    ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : (mime === 'image/gif' ? 'gif' : ((mime === 'image/heic' || mime === 'image/heif') ? 'heic' : 'jpg')));
  }
  var path = 'ksri-video/shot-' + index + '.' + ext;
  return Fs.writeFile({ path: path, data: base64, directory: 'CACHE', recursive: true }).then(function (res) {
    var uri = (res && res.uri) ? res.uri : dataUrl;
    if (!res || !res.uri || typeof Fs.stat !== 'function') return uri;
    /* Confirm the staged file really landed and is non-empty. A
       failed stat or a 0-byte file means the URI would only fail
       inside Media3 — hand back the original data URL instead,
       which the native side skips with a plain reason. */
    return Fs.stat({ path: path, directory: 'CACHE' }).then(function (st) {
      return (st && typeof st.size === 'number' && st.size > 0) ? uri : dataUrl;
    }).catch(function () { return dataUrl; });
  }).catch(function () { return dataUrl; });
}
function videoEditorMaterializeSrc(shot, index) {
  var src = shot.src || '';
  if (/^(file|content|https?):\/\//.test(src)) return Promise.resolve(src);
  if (src.indexOf('data:') === 0) return videoEditorCacheDataUrl(src, shot.kind, index);
  if (src.indexOf('blob:') === 0) {
    var entry = null;
    try {
      var msgId = String(shot.mediaId || '').replace(/^ve_/, '');
      entry = (typeof p2pBlobs !== 'undefined' && p2pBlobs) ? p2pBlobs[msgId] : null;
    } catch (e) { entry = null; }
    if (!entry || !entry.blob || typeof FileReader === 'undefined') return Promise.resolve(src);
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        if (!dataUrl || dataUrl.indexOf('data:') !== 0) { resolve(src); return; }
        videoEditorCacheDataUrl(dataUrl, shot.kind, index).then(resolve, function () { resolve(src); });
      };
      reader.onerror = function () { resolve(src); };
      try { reader.readAsDataURL(entry.blob); } catch (e) { resolve(src); }
    });
  }
  return Promise.resolve(src);
}
function videoEditorMaterialize(sb) {
  var jobs = (sb.shots || []).map(function (shot, i) {
    return videoEditorMaterializeSrc(shot, i).then(function (src) {
      var copy = Object.assign({}, shot); copy.src = src; return copy;
    });
  });
  return Promise.all(jobs).then(function (shots) {
    var out = Object.assign({}, sb); out.shots = shots; return out;
  });
}
function videoEditorStopExportPoll() {
  var st = videoEditorState;
  if (st && st.pollId) { try { clearInterval(st.pollId); } catch (e) {} st.pollId = null; }
}
function exportVideoEditor() {
  var st = videoEditorState; if (!st || !st.editor || st.exporting) return;
  var VE = window.KsriVideoEditor;
  if (!VE) { toastError('The video editor is not available — update to the newest build.'); return; }
  st.exporting = true;
  renderVideoEditor();
  renderVideoEditorExportState('Exporting…');
  /* Progress is polled — the plugin has no push channel (see
     plugins/ksri-video-export). Best-effort: a failed poll never
     fails the export itself. */
  var plugin = null;
  try { plugin = VE.getVideoExportPlugin ? VE.getVideoExportPlugin() : null; } catch (e) { plugin = null; }
  if (plugin && typeof plugin.progress === 'function') {
    st.pollId = setInterval(function () {
      try {
        plugin.progress().then(function (r) {
          if (r && typeof r.progress === 'number') renderVideoEditorExportState('Exporting… ' + Math.round(r.progress * 100) + '%');
          if (r && (r.state === 'done' || r.state === 'error')) videoEditorStopExportPoll();
        }).catch(function () { /* poll failure is not an export failure */ });
      } catch (e) { videoEditorStopExportPoll(); }
    }, 500);
  }
  var sb = st.editor.getStoryboard();
  videoEditorMaterialize(sb).then(function (matSb) {
    return VE.exportStoryboard(matSb);
  }).then(function (result) {
    videoEditorStopExportPoll();
    st.exporting = false;
    st.exportResult = result;
    renderVideoEditor();
    renderVideoEditorExportState('Exported — saved to Documents/Ksri.');
    /* Shots the native side left out during pre-validation
       (unreadable photo/clip): the export itself succeeded, so
       say plainly what was left out instead of a bare success. */
    var skipped = (result && result.skippedShots) || [];
    if (skipped.length) {
      var nPhotos = skipped.filter(function (s) { return s && s.kind !== 'video'; }).length;
      var nClips = skipped.length - nPhotos;
      var parts = [];
      if (nPhotos) parts.push(nPhotos + ' photo' + (nPhotos > 1 ? 's' : ''));
      if (nClips) parts.push(nClips + ' clip' + (nClips > 1 ? 's' : ''));
      toast('Video exported — ' + parts.join(' and ') + ' could not be read and ' + (skipped.length > 1 ? 'were' : 'was') + ' left out');
    } else {
      toast('Video exported');
    }
  }).catch(function (err) {
    videoEditorStopExportPoll();
    st.exporting = false;
    renderVideoEditor();
    /* No plugin (web / preview): the module rejects without
       toasting, so say it plainly here. Every other failure the
       module already toasted — do not toast twice. */
    if (err && err.code === 'no-plugin') {
      renderVideoEditorExportState('');
      toastError(err.message || 'Video export needs the installed app — preview only on the web.');
    } else {
      renderVideoEditorExportState('');
    }
  });
}
function sendVideoEditorExport() {
  var st = videoEditorState; if (!st || !st.exportResult) return;
  var chat = getChat(st.chatId); if (!chat) { toastError('Chat not found.'); return; }
  var VE = window.KsriVideoEditor;
  var send = VE ? VE.prepareSendToChat(st.exportResult) : null;
  if (!send || !send.fileName) { toastError('Could not send this video — the export did not return a file.'); return; }
  var Fs = getCapacitorPlugin('Filesystem');
  if (!Fs || !isNativeApp()) { toastError('Could not read the exported video to send it — find it in Documents/Ksri.'); return; }
  toast('Sending video…');
  Fs.readFile({ path: 'Ksri/' + send.fileName, directory: 'DOCUMENTS' }).then(function (res) {
    var base64 = res && res.data ? String(res.data) : '';
    if (!base64) { toastError('Could not read the exported video to send it.'); return; }
    var dataUrl = 'data:video/mp4;base64,' + base64;
    var size = estimateDataUrlBytes(dataUrl);
    var meta = { fileName: send.fileName, fileSize: size, fileType: 'video/mp4', fileKind: 'video' };
    if (fitsInline(size)) { sendFileMessage(chat, meta, dataUrl, null); closeModal(); return; }
    /* Big video: build a File and route through the existing
       direct-transfer path (sendBigFile) — same as any big video. */
    if (typeof fetch !== 'function' || typeof File === 'undefined') {
      toastError('Could not send this video — find it in Documents/Ksri.');
      return;
    }
    fetch(dataUrl).then(function (r) { return r.blob(); }).then(function (blob) {
      sendBigFile(chat, meta, new File([blob], send.fileName, { type: 'video/mp4' }));
      closeModal();
    }).catch(function () { toastError('Could not send this video — try again.'); });
  }).catch(function () { toastError('Could not read the exported video to send it.'); });
}

/* ---------- FILE ATTACHMENTS (any type) ----------
   Photos keep the path above (compress → inline). Anything else the
   📎 picker returns — videos, PDF, Word/Excel/PowerPoint, text, ZIP —
   goes through attachFile:
   - Small enough to fit the Firestore ~1 MB message budget: inline
     as a data URL, exactly like a photo (videos play in the message).
   - Bigger: sent DIRECT phone-to-phone over a WebRTC data channel
     (sendBigFile) — no server storage, no paid plan. Both phones
     must be online at the same time.
   - The Firebase Storage path (uploadBigFile) stays in the code for
     a possible future Blaze decision, but the UI no longer routes
     big files to it. */
var FILE_MAX_BYTES = 500 * 1024 * 1024; /* Storage rules cap: 500 MB (Blaze plan) */
var P2P_CHUNK_BYTES = 16 * 1024; /* data-channel chunk: 16 KB */
var P2P_BUFFERED_MAX = 1024 * 1024; /* pause sending while >1 MB is buffered */
var P2P_BUFFERED_LOW = 256 * 1024; /* resume once the buffer drains below this */
var FILE_ICONS = { image: ic('image'), video: ic('video'), pdf: ic('file-text'), doc: ic('file-text'), sheet: ic('chart'), slide: ic('file'), zip: ic('archive'), text: ic('file-text'), audio: ic('music'), other: ic('file') };
function fileKindFor(name, mime) {
  var n = String(name || '').toLowerCase();
  var t = String(mime || '').toLowerCase();
  var ext = n.indexOf('.') !== -1 ? n.split('.').pop() : '';
  if (t.indexOf('image/') === 0 || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'].indexOf(ext) !== -1) return 'image';
  if (t.indexOf('video/') === 0 || ['mp4', 'mov', 'webm', 'mkv', 'avi'].indexOf(ext) !== -1) return 'video';
  if (t.indexOf('audio/') === 0 || ['mp3', 'wav', 'ogg', 'm4a'].indexOf(ext) !== -1) return 'audio';
  if (t === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (t.indexOf('word') !== -1 || ['doc', 'docx'].indexOf(ext) !== -1) return 'doc';
  if (t.indexOf('sheet') !== -1 || t.indexOf('excel') !== -1 || t === 'text/csv' || ['xls', 'xlsx', 'csv'].indexOf(ext) !== -1) return 'sheet';
  if (t.indexOf('presentation') !== -1 || t.indexOf('powerpoint') !== -1 || ['ppt', 'pptx'].indexOf(ext) !== -1) return 'slide';
  if (t.indexOf('zip') !== -1 || ['zip', 'rar', '7z'].indexOf(ext) !== -1) return 'zip';
  if (t.indexOf('text/') === 0 || ext === 'txt') return 'text';
  return 'other';
}
function formatFileSize(bytes) {
  var n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n % 1024 === 0 ? 0 : 1) + ' KB';
  return (n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1) + ' MB';
}
/* A raw file becomes a base64 data URL, which is ~4/3 the size —
   inline only when the data URL still fits the message budget. */
function fitsInline(fileSize) {
  return Math.ceil((Number(fileSize) || 0) * 4 / 3) + 64 <= PHOTO_MAX_BYTES;
}
/* A filename from another user (or the picker) must never carry a
   path or shell-hostile characters into the phone's storage. */
function safeFileName(name) {
  var n = String(name || 'file').replace(/[^A-Za-z0-9._\- ]/g, '_').replace(/^\.+/, '').trim();
  if (!n) n = 'file';
  return n.slice(0, 120);
}
function readFileAsDataURL(file, done) {
  if (typeof FileReader === 'undefined') { done(null); return; }
  var reader = new FileReader();
  reader.onload = function () { done(String(reader.result || '')); };
  reader.onerror = function () { done(null); };
  reader.readAsDataURL(file);
}
function attachFile(ev) {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) { ev.target.value = ''; return; }
  var file = ev.target.files && ev.target.files[0]; if (!file) return;
  /* Images keep the existing photo path (compress → inline). */
  if ((file.type || '').indexOf('image/') === 0) { attachPhoto(ev); return; }
  ev.target.value = '';
  var name = file.name || 'file';
  var kind = fileKindFor(name, file.type);
  if (file.size > FILE_MAX_BYTES) { toastError('That file is over 500 MB — too large to send.'); return; }
  var meta = { fileName: name, fileSize: file.size, fileType: file.type || '', fileKind: kind };
  /* Videos get a preview with a view-once toggle before sending. */
  if (kind === 'video') { openVideoPreview(chat, meta, file); return; }
  if (fitsInline(file.size)) {
    readFileAsDataURL(file, function (dataUrl) {
      if (!dataUrl) { toastError('Could not read that file — try again.'); return; }
      /* A file from a cloud provider can report size 0 and still read
         bigger than the budget — send it direct instead of blaming
         the read. */
      if (estimateDataUrlBytes(dataUrl) > PHOTO_MAX_BYTES) { sendBigFile(chat, meta, file); return; }
      sendFileMessage(chat, meta, dataUrl, null);
    });
    return;
  }
  sendBigFile(chat, meta, file);
}
/* Big files travel DIRECT phone-to-phone (WebRTC data channel) — no
   server storage, no paid plan. Both phones must be online at the
   same time: the file has nowhere to wait for an offline peer.
   1:1 real chats send to the peer; real groups fan out to every
   online member (one transfer each) and skip offline members
   plainly; local chats have no real peer. */
function sendBigFile(chat, meta, file, viewOnce) {
  if (viewOnce && chat.isGroup) { toastError('View-once videos work in 1:1 chats for now.'); return; }
  if (!chat.real) {
    toastError('That file is too large to send inline — check your connection and try again.');
    return;
  }
  if (chat.isGroup) {
    startP2pGroupSend(chat, meta, file);
    return;
  }
  if (!firebaseReady || !window.KsriFirebase) {
    toastError('That file is too large to send inline — check your connection and try again.');
    return;
  }
  if (!p2pSupported()) {
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  if (viewOnce && !chatIsOnline(chat)) {
    toastError('View-once video needs them online right now.');
    return;
  }
  if (!chatIsOnline(chat)) {
    toastError((chat.name || 'They') + " is offline — direct transfer needs them online. Try again when they're online.");
    return;
  }
  startP2pFileSend(chat, meta, file, viewOnce);
}
/* Too big to inline: Firebase Storage (real mode only), resumable
   with a live progress bubble in the open chat. DORMANT: the UI no
   longer routes big files here (direct transfer instead) — this
   stays for a possible future Blaze decision, when Storage would
   give offline delivery. The upload keeps running if the user
   navigates away — the message still sends when it finishes. The
   pending bubble is local-only UI: it is never persisted (see
   save()) and a fresh message snapshot from Firestore replaces the
   chat's messages, which also clears it. */
function uploadBigFile(chat, meta, file) {
  if (!(chat.real && firebaseReady && window.KsriFirebase)) {
    toastError('That file is too large to send inline — check your connection and try again.');
    return;
  }
  var pending = msg('me', meta.fileKind === 'video' ? 'Video' : meta.fileName, 0, {
    type: 'file', fileName: meta.fileName, fileSize: meta.fileSize,
    fileType: meta.fileType, fileKind: meta.fileKind,
    uploadPct: 0, pendingUpload: true, ticks: 1
  });
  chat.messages.push(pending);
  var lastRender = 0;
  renderUploadChat(chat);
  var fileId = uid();
  window.KsriFirebase.uploadChatFile(chat.id, file, fileId, function (pct) {
    pending.uploadPct = pct;
    /* Throttle re-renders to at most one every 200 ms — the SDK can
       fire progress many times a second on a fast connection. */
    var now = Date.now();
    if (now - lastRender < 200) return;
    lastRender = now;
    renderUploadChat(chat);
  }).then(function (url) {
    removePendingUpload(chat, pending);
    sendFileMessage(chat, meta, null, url);
    toast('File sent');
  }).catch(function (e) {
    removePendingUpload(chat, pending);
    var m = plainError(e);
    var plain = storageSetupMessage(m);
    if (plain) { toastError(plain); return; }
    toastError(m.indexOf('Could not send this file') === 0 ? m : 'Could not send this file: ' + m);
  });
}
/* Drop the pending upload bubble (success or failure) and re-render
   wherever the chat is currently open — main screen or floating
   window. If the user already navigated away, there is nothing to
   re-render; the upload itself is unaffected. */
function removePendingUpload(chat, pending) {
  var i = chat.messages.indexOf(pending);
  if (i !== -1) chat.messages.splice(i, 1);
  renderUploadChat(chat);
}
function renderUploadChat(chat) {
  if (currentChatId === chat.id) renderMessages();
  else if (floatChatId === chat.id) renderFloatMessages();
}
/* A storage failure means the bucket is not set up (free plan, no
   Blaze) — say so plainly instead of the raw server error, which
   reads like gibberish ("storage/unknown", "bucket-not-found"…).
   Returns the plain sentence, or null when it is not a storage
   failure and the caller should show the original error. */
function storageSetupMessage(m) {
  if (/storage|bucket|not found|unknown error|set up yet/i.test(m || '')) return 'That file is too big to send inline (over ~675 KB) and file storage is not set up yet.';
  return null;
}
function sendFileMessage(chat, meta, dataUrl, fileUrl, p2p, viewOnce, caption) {
  var isVideo = meta.fileKind === 'video';
  var label = caption || (isVideo ? 'Video' : meta.fileName);
  var extra = {
    type: isVideo ? 'video' : 'file',
    fileName: meta.fileName, fileSize: meta.fileSize,
    fileType: meta.fileType, fileKind: meta.fileKind
  };
  if (dataUrl) extra.dataUrl = dataUrl;
  if (fileUrl) extra.fileUrl = fileUrl;
  if (viewOnce) {
    if (chat.isGroup) { toastError('View-once videos work in 1:1 chats for now.'); return; }
    extra.viewOnce = true; extra.viewOnceState = 'unopened';
  }
  /* Direct transfer: the message carries the transfer id + status so
     both phones can find it from the transfer doc (progress on the
     sender/receiver, the delivered mark). */
  if (p2p && p2p.transferId) { extra.p2pTransferId = p2p.transferId; extra.p2pStatus = p2p.status || 'sending'; }
  if (p2p && p2p.groupId) { extra.p2pGroupId = p2p.groupId; extra.p2pStatus = p2p.status || 'sending'; }
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.sendChatMessage(chat.id, label, extra).catch(function (e) {
      toastError('Could not send this file: ' + plainError(e));
    });
    save(); renderChats();
    if (dataUrl) toast(viewOnce && isVideo ? 'View-once video sent' : isVideo ? 'Video sent' : 'File sent');
    return;
  }
  pushMessage(chat, msg('me', label, 0, Object.assign({ ticks: 1 }, extra)));
  save(); renderMessages(); renderChats();
  toast(viewOnce && isVideo ? 'View-once video sent' : isVideo ? 'Video sent' : 'File sent');
}
/* ---------- MEDIA PERMISSIONS (mic / camera) ----------
   In the installed Android app, getUserMedia only works when the
   native side declares CAMERA / RECORD_AUDIO / MODIFY_AUDIO_SETTINGS
   in AndroidManifest.xml AND the WebView permission request is
   granted (Capacitor's BridgeWebChromeClient requests the runtime
   permission when the WebView asks). If the permission is missing or
   denied, Android denies getUserMedia with NotAllowedError and the
   call/voice note used to silently do nothing. Pre-check here and
   show exact guidance instead of failing silently. */
function mediaSettingsHint() {
  return 'Allow it in Android Settings → Apps → Ksri → Permissions → Microphone and Camera, then try again. If you installed an older APK, install the newest build — it declares the permissions.';
}
function mediaDeniedMessage(err, kind) {
  var what = kind === 'video' ? 'camera' : kind === 'audio' ? 'microphone' : 'camera and microphone';
  var name = err && err.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Ksri could not use your ' + what + ' — permission was denied. ' + mediaSettingsHint();
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'No ' + what + ' was found on this device.';
  if (name === 'NotReadableError')
    return 'Your ' + what + ' is busy in another app — close that app and try again.';
  return 'Could not access your ' + what + (err && err.message ? ': ' + plainError(err) : '.');
}
/* Request mic/camera. The rejection message is already user-facing —
   callers show it (modal for denials) instead of a raw DOMException. */
function requestMedia(kind) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    return Promise.reject(new Error('Microphone/camera are not available here — use the installed app.'));
  var constraints = kind === 'audio' ? { audio: true } : kind === 'video' ? { video: true } : { audio: true, video: true };
  return navigator.mediaDevices.getUserMedia(constraints).catch(function (err) {
    throw new Error(mediaDeniedMessage(err, kind));
  });
}
function showMediaDenied(kind, friendlyMessage) {
  /* A denial needs the full guidance (which setting to open) — a
     short toast cannot carry it. Show it once, in a modal. */
  var title = kind === 'video' ? 'Camera permission needed' : kind === 'audio' ? 'Microphone permission needed' : 'Camera and microphone permission needed';
  openModal('<h3>' + ic('mic') + ' ' + title + '</h3><p>' + esc(friendlyMessage) + '</p>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">OK</button>');
}
/* Voice-note duration: MediaRecorder's webm has no usable duration
   metadata (a player shows 00:00), so the sender stores the length
   in seconds and the bubble shows it. voiceSecsOf also reads the
   "(12s)" the message text has always carried, for older notes. */
function fmtDur(secs) {
  secs = Math.max(0, Math.round(secs || 0));
  return Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2);
}
function voiceSecsOf(m) {
  if (m && typeof m.voiceSecs === 'number') return m.voiceSecs;
  var mm = m && m.text && String(m.text).match(/\((\d+)s\)/);
  return mm ? Number(mm[1]) : null;
}
function startVoiceNote(ev) {
  ev.preventDefault();
  if (restoredChatGuard(getChat(currentChatId))) return;
  requestMedia('audio').then(function (stream) {
    voiceChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = function (e) { voiceChunks.push(e.data); };
    mediaRecorder.start();
    voiceStart = Date.now();
    /* Live duration on the mic button while recording: the timer
       variable existed but was never wired, so recording showed
       nothing at all until the message arrived. */
    clearInterval(voiceTimer);
    var mb = $('mic-btn');
    if (mb) mb.innerHTML = '<span style="font-size:13px">● 0:00</span>';
    voiceTimer = setInterval(function () {
      var b = $('mic-btn');
      if (b) b.innerHTML = '<span style="font-size:13px">● ' + fmtDur((Date.now() - voiceStart) / 1000) + '</span>';
    }, 500);
    $('mic-btn').classList.add('recording');
    toast('Recording… release to send');
  }).catch(function (err) {
    showMediaDenied('audio', err && err.message ? err.message : 'Microphone unavailable.');
  });
}
function stopVoiceNote(ev) {
  if (ev) ev.preventDefault();
  if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
  clearInterval(voiceTimer); voiceTimer = null;
  var mb = $('mic-btn'); if (mb) mb.innerHTML = ic('mic');
  var chat = getChat(currentChatId);
  var secs = Math.max(0, Math.round((Date.now() - voiceStart) / 1000));
  mediaRecorder.onstop = function () {
    var blob = new Blob(voiceChunks, { type: 'audio/webm' });
    var reader = new FileReader();
    reader.onload = function () {
      if (chat) {
        /* REAL MODE: voice note as a Firestore message (same ~1 MB guard). */
        if (chat.real && firebaseReady && window.KsriFirebase) {
          if (String(reader.result).length > 700000) { toast('Voice note too long for a real chat message. Keep it short.'); return; }
          window.KsriFirebase.sendChatMessage(chat.id, 'Voice message (' + secs + 's)', { type: 'voice', dataUrl: reader.result, voiceSecs: secs }).catch(function (e) {
            toastError('Could not send voice note: ' + plainError(e));
          });
          save(); renderChats();
          return;
        }
        pushMessage(chat, msg('me', 'Voice message (' + secs + 's)', 0, { type: 'voice', dataUrl: reader.result, voiceSecs: secs, ticks: 1 })); save(); renderMessages(); renderChats();
      }
    };
    reader.readAsDataURL(blob);
    mediaRecorder.stream.getTracks().forEach(function (t) { t.stop(); });
  };
  mediaRecorder.stop();
  $('mic-btn').classList.remove('recording');
}
/* ---------- MESSAGE MENU: reply / react / edit / delete / forward / star / copy / translate / remind ---------- */
function openMessageMenu(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var own = m.from === 'me';
  var html = '<h3>Message options</h3><div style="font-size:26px;display:flex;gap:12px;justify-content:center;padding:8px 0">' +
    REACTIONS.map(function (r) { return '<button onclick="reactToMessage(\'' + mid + '\',\'' + r + '\')">' + r + '</button>'; }).join('') + '</div>' +
     '<button class="menu-item" onclick="openMessageInfo(\'' + mid + '\')">' + ic('info') + ' Message info</button>' +
    '<button class="menu-item" onclick="setReply(\'' + mid + '\')">↩ Reply</button>' +
    '<button class="menu-item" onclick="copyMessage(\'' + mid + '\')">' + ic('copy') + ' Copy text</button>' +
    (m.type === 'image' && m.dataUrl && !m.viewOnce ? '<button class="menu-item" onclick="saveSharedPhoto(\'' + mid + '\')">' + ic('download') + ' Save photo</button>' : '') +
    ((m.type === 'video' || m.type === 'file') && (m.dataUrl || m.fileUrl) && !m.viewOnce ? '<button class="menu-item" onclick="saveSharedFile(\'' + mid + '\')">' + ic('download') + ' Save ' + (m.type === 'video' ? 'video' : 'file') + '</button>' : '') +
    '<button class="menu-item" onclick="starMessage(\'' + mid + '\')">' + ic('star') + ' ' + (m.starred ? 'Unstar message' : 'Star message') + '</button>' +
    '<button class="menu-item" onclick="translateMessage(\'' + mid + '\')">' + ic('globe') + ' Translate…</button>' +
    '<button class="menu-item" onclick="remindMessage(\'' + mid + '\')">' + ic('bell') + ' Remind me about this</button>' +
    '<button class="menu-item" onclick="forwardMessage(\'' + mid + '\')">' + ic('forward') + ' Forward…</button>' +
    (own && !m.deleted ? '<button class="menu-item" onclick="editMessage(\'' + mid + '\')">' + ic('edit') + ' Edit message</button>' : '') +
    (own && !m.deleted ? '<button class="menu-item danger" onclick="deleteMessage(\'' + mid + '\',true)">' + ic('trash') + ' Delete for everyone</button>' : '') +
    '<button class="menu-item danger" onclick="deleteMessage(\'' + mid + '\',false)">' + ic('trash') + ' Delete for me</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function reactToMessage(mid, emoji) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  m.reactions = m.reactions || {};
  if (m.reactions[emoji]) delete m.reactions[emoji]; else m.reactions[emoji] = true;
  /* REAL MODE: reactions sync to the other phone. */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.reactToMessage(chat.id, mid, emoji, !!m.reactions[emoji]).catch(function () { /* best effort */ });
  }
  save(); closeModal(); renderMessages();
}
function setReply(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  replyToId = mid; closeModal();
  var rp = $('reply-preview');
  rp.innerHTML = '<span>↩ Replying to <b>' + esc(m.from === 'me' ? 'yourself' : m.from) + '</b>: ' + esc((m.text || '[media]').slice(0, 50)) + '</span><button onclick="cancelReply()">✕</button>';
  rp.classList.remove('hidden');
  $('msg-input').focus();
}
function cancelReply() { replyToId = null; $('reply-preview').classList.add('hidden'); }
function copyMessage(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var text = m.text || '';
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Copied'); });
  else toast('Copied: ' + text.slice(0, 40));
  closeModal();
}
/* ---------- SAVE A SHARED PHOTO ----------
   There used to be no way to save a photo someone sent. The installed
   app now writes it to the cache and opens the system share sheet so
   the user can save it to Photos/Files. Filesystem has no public
   Pictures directory on modern Android, so the share sheet is the
   reliable "save to gallery" path — and it needs no storage
   permission. On the web (preview) a plain download is used. */
function getCapacitorPlugin(name) {
  /* The installed app's WebView already has window.Capacitor from the
     native bridge; registerPlugin() creates the proxy that routes to
     the native plugin (cap sync generates the plugin list from
     package.json). On the web there is no Capacitor, so this returns
     null and callers use the download fallback. No vendored bundles
     are needed. */
  try {
    var cap = window.Capacitor;
    if (!cap) return null;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    if (cap.registerPlugin) return cap.registerPlugin(name);
  } catch (e) { /* not available */ }
  return null;
}
function downloadDataUrl(dataUrl, name, label) {
  try {
    var a = document.createElement('a');
    a.href = dataUrl; a.download = name;
    if (document.body && document.body.appendChild) {
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } else if (a.click) { a.click(); }
    toast((label || 'File') + ' downloaded');
  } catch (e) { toastError('Could not save this file'); }
}
function saveSharedPhoto(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  if (m.viewOnce) { closeModal(); toast('View-once photos can’t be saved'); return; }
  if (m.type !== 'image' || !m.dataUrl) { toast('Nothing to save here'); return; }
  if (!safeMediaSrc(m.dataUrl, 'image')) { toastError('Could not save this photo'); return; }
  closeModal();
  var base64 = String(m.dataUrl).split(',')[1] || '';
  var stamp = m.time ? new Date(m.time).toISOString().slice(0, 10) : 'photo';
  var name = 'ksri-photo-' + stamp + '-' + m.id + '.jpg';
  var Filesystem = getCapacitorPlugin('Filesystem');
  var Share = getCapacitorPlugin('Share');
  var native = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
  if (native && Filesystem && Share) {
    Filesystem.writeFile({ path: name, data: base64, directory: 'CACHE' }).then(function (res) {
      return Share.share({ title: 'Save photo', files: [res.uri], dialogTitle: 'Save photo to…' });
    }).then(function () {
      toast('Photo shared — pick Photos or Files to save it');
    }).catch(function () {
      /* Native save failed — fall back to a plain download. */
      downloadDataUrl(m.dataUrl, name, 'Photo');
    });
    return;
  }
  downloadDataUrl(m.dataUrl, name, 'Photo');
}
/* ---------- SAVE A SHARED FILE / VIDEO ----------
   Manual save for any attachment that is not a photo (photos keep
   saveSharedPhoto above, with its share-sheet path). On the installed
   app the file is written straight into Documents/Ksri so it shows
   up in the phone's Files app; if that direct save is not possible
   (Android scoped storage), it falls back to the app cache and the
   user can still move it from there. On the web it downloads. */
function saveSharedFile(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  if (m.viewOnce) { closeModal(); toast('View-once videos can’t be saved'); return; }
  if (m.type === 'image') { saveSharedPhoto(mid); return; }
  /* A received direct-transfer file lives in memory as a blob this
     session: Save downloads it from the blob URL. After a restart
     the blob is gone and the durable copy is the Documents/Ksri
     auto-save made on receipt — say so instead of failing. */
  if (p2pBlobs[m.id]) {
    closeModal();
    downloadBlobUrl(p2pBlobs[m.id].url, safeFileName(m.fileName || 'file'));
    return;
  }
  if ((m.p2pTransferId || m.p2pGroupId) && loadSavedFileIds()[m.id]) { toast('Already saved in Documents/Ksri'); return; }
  if ((m.type !== 'video' && m.type !== 'file') || (!m.dataUrl && !m.fileUrl)) { toast('Nothing to save here'); return; }
  if (m.dataUrl && !safeMediaSrc(m.dataUrl, m.type === 'video' ? 'video' : 'image') && !/^data:[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+;base64,[A-Za-z0-9+/=]+$/.test(String(m.dataUrl))) { toastError('Could not save this file'); return; }
  if (m.fileUrl && !safeFileUrl(m.fileUrl)) { toastError('Could not save this file'); return; }
  closeModal();
  var name = safeFileName(m.fileName || (m.type === 'video' ? 'video.mp4' : 'file'));
  saveAttachmentBytes(chat, m, name, false).then(function (where) {
    if (where === 'documents') toast('Saved to Documents/Ksri');
    else if (where === 'cache') toast('Saved to app storage — open the chat to share it');
    else toastError('Could not save this file');
  });
}
/* Write one attachment's bytes to the phone. Returns a promise of
   'documents' | 'cache' | null. Tries the user-visible Documents/Ksri
   folder first; Android scoped storage may refuse that, so the app
   cache is the fallback. `quiet` callers (auto-save) never open a
   share sheet and never toast — they just record where it landed. */
function saveAttachmentBytes(chat, m, name, quiet) {
  var base64Promise;
  if (m.dataUrl) {
    base64Promise = Promise.resolve(String(m.dataUrl).split(',')[1] || '');
  } else if (m.fileUrl) {
    base64Promise = fetchAttachmentBase64(m.fileUrl);
  } else {
    return Promise.resolve(null);
  }
  var native = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
  var Filesystem = native ? getCapacitorPlugin('Filesystem') : null;
  if (!native || !Filesystem) {
    /* Web / preview: a plain download is the only save. */
    if (m.dataUrl) { downloadDataUrl(m.dataUrl, name, m.type === 'video' ? 'Video' : 'File'); return Promise.resolve('download'); }
    if (m.fileUrl) { downloadFileUrl(m.fileUrl, name); return Promise.resolve('download'); }
    return Promise.resolve(null);
  }
  return base64Promise.then(function (base64) {
    if (!base64) return null;
    return Filesystem.writeFile({ path: 'Ksri/' + name, data: base64, directory: 'DOCUMENTS', recursive: true }).then(function () {
      return 'documents';
    }).catch(function () {
      return Filesystem.writeFile({ path: name, data: base64, directory: 'CACHE' }).then(function () {
        return 'cache';
      }).catch(function () { return null; });
    });
  }).catch(function () { return null; });
}
function fetchAttachmentBase64(url) {
  if (typeof fetch !== 'function') return Promise.resolve('');
  return fetch(url).then(function (res) {
    if (!res || typeof res.blob !== 'function') return '';
    return res.blob();
  }).then(function (blob) {
    if (!blob) return '';
    return new Promise(function (resolve) {
      if (typeof FileReader === 'undefined') { resolve(''); return; }
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '').split(',')[1] || ''); };
      reader.onerror = function () { resolve(''); };
      reader.readAsDataURL(blob);
    });
  }).catch(function () { return ''; });
}
function downloadFileUrl(url, name) {
  try {
    var a = document.createElement('a');
    a.href = url; a.download = name; a.target = '_blank'; a.rel = 'noopener';
    if (document.body && document.body.appendChild) {
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } else if (a.click) { a.click(); }
    toast('File downloaded');
  } catch (e) { toastError('Could not save this file'); }
}
/* Download an in-memory blob (a received direct transfer) through
   its object URL — same anchor trick as a data URL / Storage link. */
function downloadBlobUrl(url, name) {
  if (!url) { toastError('Could not save this file'); return; }
  try {
    var a = document.createElement('a');
    a.href = url; a.download = name;
    if (document.body && document.body.appendChild) {
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } else if (a.click) { a.click(); }
    toast('File downloaded');
  } catch (e) { toastError('Could not save this file'); }
}
/* ---------- AUTO-SAVE ATTACHMENTS (installed app) ----------
   When a file/photo/video arrives in a real chat, the installed app
   quietly saves it into Documents/Ksri (cache fallback — see
   saveAttachmentBytes) so it is in the phone's storage without the
   user tapping anything. Dedupe by message id: a file is never saved
   twice, even when the live listener re-fires. Settings →
   "Auto-save attachments" turns it off (manual Save always stays).
   Web/demo mode never auto-saves — browsers forbid silent downloads.
   Quiet by design: no toast per file, just a "✓ Saved" mark on the
   message and at most one short toast per chat open. */
var SAVED_FILES_KEY = 'ksri_saved_files';
var savedFileIds = null;
function loadSavedFileIds() {
  if (savedFileIds) return savedFileIds;
  savedFileIds = {};
  try {
    var raw = localStorage.getItem(SAVED_FILES_KEY);
    (raw ? JSON.parse(raw) : []).forEach(function (id) { savedFileIds[id] = true; });
  } catch (e) { /* ignore */ }
  return savedFileIds;
}
function markFileSaved(id) {
  loadSavedFileIds()[id] = true;
  try {
    var ids = Object.keys(savedFileIds);
    if (ids.length > 500) ids = ids.slice(ids.length - 500);
    localStorage.setItem(SAVED_FILES_KEY, JSON.stringify(ids));
  } catch (e) { /* ignore */ }
}
function autoSaveOn() {
  return !state.settings || state.settings.autoSaveAttachments !== false;
}
function attachmentOf(m) {
  if (!m || m.deleted) return false;
  /* View-once media is never auto-saved — not to Documents/Ksri,
     not anywhere. It lives only until it is viewed once. */
  if (m.viewOnce) return false;
  if (m.type === 'image' || m.type === 'video' || m.type === 'file') return !!(m.dataUrl || m.fileUrl);
  return false;
}
function maybeAutoSaveFile(chat, m) {
  if (!autoSaveOn()) return Promise.resolve(false);
  if (!attachmentOf(m)) return Promise.resolve(false);
  if (m.senderId && m.senderId === myUid()) return Promise.resolve(false);
  if (m.from === 'me') return Promise.resolve(false);
  if (loadSavedFileIds()[m.id]) { if (!m._autoSaved) m._autoSaved = true; return Promise.resolve(false); }
  var native = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
  if (!native) return Promise.resolve(false); /* web/demo: no silent auto-save */
  var name = safeFileName(m.fileName || (m.type === 'image' ? 'photo.jpg' : m.type === 'video' ? 'video.mp4' : 'file'));
  return saveAttachmentBytes(chat, m, name, true).then(function (where) {
    if (!where || where === 'download') return false;
    markFileSaved(m.id);
    m._autoSaved = true;
    return true;
  });
}
function autoSaveNewAttachments(chat) {
  /* Called after a real chat's messages (re)load. Saves each new
     incoming attachment once, then reports the batch with a single
     short toast (never one toast per file). */
  if (!chat || !chat.messages || !autoSaveOn()) return;
  var pending = [];
  chat.messages.forEach(function (m) {
    if (!attachmentOf(m) || !m.senderId || m.senderId === myUid()) return;
    if (loadSavedFileIds()[m.id]) { m._autoSaved = true; return; } /* saved in an earlier session — just show the mark */
    pending.push(maybeAutoSaveFile(chat, m));
  });
  if (!pending.length) return;
  Promise.all(pending).then(function (results) {
    var n = results.filter(function (ok) { return !!ok; }).length;
    if (n > 0) {
      toast('Saved ' + n + ' attachment' + (n === 1 ? '' : 's') + ' to the Ksri folder');
      if (currentChatId === chat.id) renderMessages();
    }
  });
}
function starMessage(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  m.starred = !m.starred; save(); closeModal(); renderMessages();
  toast(m.starred ? 'Starred ⭐ — find it in Settings → Starred messages' : 'Unstarred');
}
/* ---------- MESSAGE TRANSLATION (built-in dictionary only) ----------
   Long-press a message → Translate → pick a language. The built-in
   dictionary below is the only translation: it covers English into
   Hindi, Telugu and Spanish for common phrases, and says plainly
   when a text is outside it. The on-device translation models were
   removed with on-device AI (2026-12-06). */
function detectMessageLang(text) {
  var s = String(text || '');
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\u0C00-\u0C7F]/.test(s)) return 'te';
  if (/[¿¡áéíóúñüÁÉÍÓÚÑÜ]/.test(s)) return 'es';
  if (/^\s*(hola|gracias|buenos d[ií]as|buenas|por favor|adi[oó]s|lo siento)\b/i.test(s)) return 'es';
  return 'en';
}
function translateMessage(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var src = detectMessageLang(m.text);
  // Only targets that differ from the detected source AND that the
  // dictionary can actually cover: it translates English into
  // hi/te/es. A non-English message offers English, and the
  // dictionary says plainly it cannot do that direction.
  var targets = Object.keys(LANG_NAMES).filter(function (lang) {
    if (lang === src) return false;
    if (src === 'en') return !!TRANSLATE_DICT[lang];
    return lang === 'en';
  });
  var html = '<h3>Translate message</h3><p class="muted small">"' + esc((m.text || '').slice(0, 80)) + '"</p>' +
    targets.map(function (lang) {
      return '<button class="menu-item" onclick="doTranslate(\'' + mid + '\',\'' + lang + '\')">' + ic('globe') + ' ' + LANG_NAMES[lang] + '</button>';
    }).join('') +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function doTranslate(mid, lang) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var src = detectMessageLang(m.text);
  if (src === lang) { closeModal(); toast('That message is already in ' + LANG_NAMES[lang]); return; }
  dictionaryTranslate(mid, lang);
}
function dictionaryTranslate(mid, lang) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var dict = TRANSLATE_DICT[lang] || {};
  var low = (m.text || '').toLowerCase().trim();
  var out = dict[low];
  if (!out) {
    var words = low.split(/\s+/).map(function (w) { return dict[w] || w; });
    out = words.join(' ');
    if (out === low) out = '[' + LANG_NAMES[lang] + ' translation unavailable offline for this text — the built-in dictionary covers common phrases like "hello", "good morning", "thank you"]';
  }
  m.translated = { lang: lang, text: out };
  save(); closeModal(); renderMessages();
  toast('Translated to ' + LANG_NAMES[lang]);
}
function remindMessage(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var html = '<h3>Remind me about this</h3><p class="muted small">"' + esc((m.text || '').slice(0, 80)) + '"</p>' +
    [[5, 'In 5 minutes'], [30, 'In 30 minutes'], [60, 'In 1 hour'], [1440, 'Tomorrow']].map(function (r) {
      return '<button class="menu-item" onclick="setReminder(\'' + mid + '\',' + r[0] + ')">' + ic('bell') + ' ' + r[1] + '</button>';
    }).join('') + '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function setReminder(mid, mins) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  state.reminders.push({ id: uid(), chatId: chat.id, msgId: mid, at: Date.now() + mins * 60000, text: m.text || '[media]', fired: false });
  save(); closeModal(); toast('Reminder set ⏰');
}
function forwardMessage(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  if (m.viewOnce) { closeModal(); toast('View-once media can’t be forwarded'); return; }
  var html = '<h3>Forward to…</h3>' + state.chats.filter(function (c) { return c.id !== chat.id; }).map(function (c) {
    return '<button class="menu-item" onclick="doForward(\'' + mid + '\',\'' + c.id + '\')">' + esc(c.name) + '</button>';
  }).join('') + '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function doForward(mid, targetId) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var target = getChat(targetId); if (!target) return;
  /* REAL MODE: forward into a real chat via Firestore. */
  if (target.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.sendChatMessage(target.id, '↪ Forwarded: ' + (m.text || ''), {}).catch(function (e) {
      toastError('Could not forward: ' + plainError(e));
    });
    save(); closeModal(); toast('Forwarded to ' + target.name);
    renderChats();
    return;
  }
  var copy = JSON.parse(JSON.stringify(m));
  copy.id = uid(); copy.from = 'me'; copy.time = Date.now(); copy.ticks = 1; copy.text = '↪ Forwarded: ' + (copy.text || '');
  target.messages.push(copy);
  save(); closeModal(); toast('Forwarded to ' + target.name);
  renderChats();
}
function editMessage(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m || m.from !== 'me') return;
  closeModal();
  var html = '<h3>Edit message</h3><input id="edit-input" type="text" value="' + esc(m.text) + '">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveEdit(\'' + mid + '\')">Save</button></div>';
  openModal(html);
  setTimeout(function () { $('edit-input').focus(); }, 50);
}
function saveEdit(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var v = $('edit-input').value.trim();
  if (!v) return;
  m.text = v; m.edited = true;
  /* REAL MODE: the edit syncs to the other phone. */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.editMessage(chat.id, mid, v).catch(function () { /* best effort */ });
  }
  save(); closeModal(); renderMessages();
}
function deleteMessage(mid, forEveryone) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  /* REAL MODE: delete-for-everyone / delete-for-me sync via Firestore. */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    if (forEveryone && m.from === 'me') {
      window.KsriFirebase.deleteMessageForEveryone(chat.id, mid).catch(function () { /* best effort */ });
      m.deleted = true; m.text = '';
    } else {
      window.KsriFirebase.deleteMessageForMe(chat.id, mid).catch(function () { /* best effort */ });
      chat.messages = chat.messages.filter(function (x) { return x.id !== mid; });
    }
    save(); closeModal(); renderMessages(); renderChats();
    return;
  }
  if (forEveryone && m.from === 'me') { m.deleted = true; m.text = ''; }
  else { chat.messages = chat.messages.filter(function (x) { return x.id !== mid; }); }
  save(); closeModal(); renderMessages(); renderChats();
}

/* ---------- SCHEDULED MESSAGES & POLLS ---------- */
function openSchedulePicker() {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  var html = '<h3>' + ic('clock') + ' Schedule a message</h3><p class="muted small">To ' + esc(chat.name) + ' — it will send automatically at the chosen time, even if you close the app (checked on next open).</p>' +
    '<label>Message</label><input id="sched-text" type="text" placeholder="Type your message…">' +
    '<label>Send at</label><input id="sched-time" type="datetime-local">' +
    '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' +
    [[5, '+5 min'], [60, '+1 hour'], [1440, 'Tomorrow 9am']].map(function (p) {
      return '<button class="chip" onclick="quickSchedule(' + p[0] + ')">' + p[1] + '</button>';
    }).join('') + '</div>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveScheduled()">Schedule</button></div>' +
    '<h3 style="margin-top:18px">Scheduled messages</h3><div id="sched-list">' + scheduledListHtml() + '</div>';
  openModal(html);
}
function scheduledListHtml() {
  if (!state.scheduled.length) return '<p class="muted small">None scheduled yet.</p>';
  return state.scheduled.map(function (s) {
    var c = getChat(s.chatId);
    return '<div class="settings-row"><div><div class="lbl">' + ic('clock') + ' ' + esc(s.text) + '</div><div class="val">To ' + esc(c ? c.name : '?') + ' · ' + new Date(s.at).toLocaleString() + '</div></div>' +
      '<button class="btn-link" style="width:auto;margin:0" onclick="cancelScheduled(\'' + s.id + '\')">Cancel</button></div>';
  }).join('');
}
function quickSchedule(mins) {
  var d = new Date(Date.now() + mins * 60000);
  var pad = function (n) { return ('0' + n).slice(-2); };
  $('sched-time').value = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function saveScheduled() {
  var chat = getChat(currentChatId); if (!chat) return;
  var text = $('sched-text').value.trim();
  var at = new Date($('sched-time').value).getTime();
  if (!text) { toast('Type a message first'); return; }
  if (!at || at <= Date.now()) { toast('Pick a future time'); return; }
  state.scheduled.push({ id: uid(), chatId: chat.id, text: text, at: at });
  save(); closeModal(); toast('Message scheduled 🕒');
  checkScheduled();
}
function cancelScheduled(id) {
  state.scheduled = state.scheduled.filter(function (s) { return s.id !== id; });
  save(); closeModal(); toast('Scheduled message cancelled');
}
function checkScheduled() {
  var now = Date.now(), due = state.scheduled.filter(function (s) { return s.at <= now; });
  if (!due.length) return;
  due.forEach(function (s) {
    var chat = getChat(s.chatId);
    if (chat) {
      /* REAL MODE: scheduled message goes to Firestore. */
      if (chat.real && firebaseReady && window.KsriFirebase) { window.KsriFirebase.sendChatMessage(chat.id, s.text, {}).catch(function () { /* best effort */ }); }
      else { pushMessage(chat, msg('me', s.text, 0, { ticks: 2 })); }
    }
  });
  state.scheduled = state.scheduled.filter(function (s) { return s.at > now; });
  save();
  if (currentChatId) renderMessages();
  renderChats();
  toast('📬 ' + due.length + ' scheduled message' + (due.length > 1 ? 's' : '') + ' sent');
}
function openPollCreator() {
  var chat = getChat(currentChatId); if (!chat) return;
  var html = '<h3>' + ic('chart') + ' Create a poll</h3><label>Question</label><input id="poll-q" type="text" placeholder="e.g. Where should we meet?">' +
    '<label>Option 1</label><input class="poll-opt-input" type="text" placeholder="Option 1">' +
    '<label>Option 2</label><input class="poll-opt-input" type="text" placeholder="Option 2">' +
    '<label>Option 3 (optional)</label><input class="poll-opt-input" type="text" placeholder="Option 3">' +
    '<label>Option 4 (optional)</label><input class="poll-opt-input" type="text" placeholder="Option 4">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="savePoll()">Post poll</button></div>';
  openModal(html);
}
function savePoll() {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  var q = $('poll-q').value.trim();
  var opts = Array.prototype.slice.call(document.querySelectorAll('.poll-opt-input')).map(function (i) { return i.value.trim(); }).filter(Boolean);
  if (!q || opts.length < 2) { toast('Add a question and at least 2 options'); return; }
  /* REAL MODE: poll goes to Firestore so everyone in the chat can vote. */
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.sendChatMessage(chat.id, '', { type: 'poll', poll: { question: q, options: opts.map(function (o) { return { text: o, votes: 0 }; }), voted: null } }).catch(function (e) {
      toastError('Could not post poll: ' + plainError(e));
    });
    save(); closeModal(); renderChats();
    return;
  }
  pushMessage(chat, msg('me', '', 0, { type: 'poll', poll: { question: q, options: opts.map(function (o) { return { text: o, votes: 0 }; }), voted: null }, ticks: 1 }));
  save(); closeModal(); renderMessages(); renderChats();
}

/* ---------- MODAL ---------- */
function openModal(html) {
  $('modal-card').innerHTML = html; $('modal').classList.remove('hidden');
  /* Restart the slide-up each time, so every modal animates in. */
  var c = $('modal-card');
  c.classList.remove('modal-in'); void c.offsetWidth; c.classList.add('modal-in');
}
function closeModal() {
  /* Closing the view-once viewer marks the media viewed — whichever
     way it closes (Close button, backdrop tap, Android Back): the
     viewer is gone, so the one view is spent. */
  if (viewOnceOpen) { var vo = viewOnceOpen; viewOnceOpen = null; markViewOnceViewed(vo.chatId, vo.mid); }
  /* A dismissed media preview drops its object URL so the preview
     bytes do not linger. */
  if (mediaPreview) {
    var pv = mediaPreview.previewUrl; mediaPreview = null;
    if (pv) { try { if (typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(pv); } catch (e) { /* ignore */ } }
  }
  openInfoChatId = null; $('modal').classList.add('hidden'); $('modal-card').innerHTML = ''; $('modal').classList.remove('modal-above-call'); $('modal').classList.remove('modal-viewonce');
}
/* In-page confirmation, replacing the native confirm() dialog. A
   sandboxed iframe without allow-modals makes confirm() return false
   immediately, so the button silently does nothing. This opens the
   same in-page modal the rest of the app uses; tapping "Yes" closes
   the modal and runs the callback. */
var _confirmCallback = null;
function confirmModal(message, onYes) {
  _confirmCallback = onYes;
  openModal('<h3>Please confirm</h3><p>' + esc(message) + '</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="ksriConfirmYes()">Yes, continue</button></div>');
}
function ksriConfirmYes() {
  var cb = _confirmCallback; _confirmCallback = null;
  closeModal();
  if (cb) cb();
}
var _modalEl = $('modal');
if (_modalEl) _modalEl.addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(); });

/* ---------- CHAT MENU / INFO / LOCK / WALLPAPER ---------- */
function openChatMenu() { if (currentChatId) openChatMenuFor(currentChatId); }
function openChatMenuFor(id) {
  var chat = getChat(id); if (!chat) return;
  if (chat.restored) {
    openModal('<h3>' + esc(chat.name) + '</h3>' +
      '<p class="muted small">A read-only copy restored from a backup. It lives on this phone only — nothing here is sent to anyone. Open the original chat to message.</p>' +
      '<button class="menu-item" onclick="togglePin(\'' + id + '\')">' + ic('bookmark') + ' ' + (chat.pinned ? 'Unpin chat' : 'Pin chat') + '</button>' +
      '<button class="menu-item" onclick="toggleArchive(\'' + id + '\')">' + (chat.archived ? ic('upload') + ' Unarchive chat' : ic('archive') + ' Archive chat') + '</button>' +
      '<button class="menu-item" onclick="toggleLock(\'' + id + '\')">' + (chat.locked ? ic('unlock') + ' Unlock chat' : ic('lock') + ' Lock chat (PIN)') + '</button>' +
      '<button class="menu-item" onclick="viewStarred()">' + ic('star') + ' View starred messages</button>' +
      '<button class="menu-item danger" onclick="deleteChat(\'' + id + '\')">' + ic('trash') + ' Delete restored copy</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>');
    return;
  }
  var html = '<h3>' + esc(chat.name) + '</h3>' +
    '<button class="menu-item" onclick="closeModal();startChatScreenShare()">' + ic('screen') + ' Share screen in call</button>' +
    '<button class="menu-item" onclick="closeModal();openLiveLocationPicker(\'' + id + '\')">' + ic('pin') + ' ' + (isLiveLocationActive(id) ? 'Sharing live location — tap to stop' : 'Share live location') + '</button>' +
    '<button class="menu-item" onclick="closeModal();openFloatingChat(\'' + id + '\')">' + ic('window') + ' Open as floating window</button>' +
    '<button class="menu-item" onclick="closeModal();openVideoEditor(\'' + id + '\')">' + ic('video') + ' Create video from photos</button>' +
    '<button class="menu-item" onclick="closeModal();openEventCreator(\'' + id + '\')">' + ic('calendar') + ' Add calendar event</button>' +
    '<button class="menu-item" onclick="closeModal();openTodoCreator(\'' + id + '\')">' + ic('check-square') + ' Add a task for this chat</button>' +
    '<button class="menu-item" onclick="closeModal();switchTab(\'calendar\')">' + ic('calendar') + ' Open calendar</button>' +
    '<button class="menu-item" onclick="closeModal();switchTab(\'tasks\')">' + ic('check-square') + ' Open to-do list</button>' +
    '<button class="menu-item" onclick="togglePin(\'' + id + '\')">' + ic('bookmark') + ' ' + (chat.pinned ? 'Unpin chat' : 'Pin chat') + '</button>' +
    '<button class="menu-item" onclick="openMuteOptions(\'' + id + '\')">' + ic('bell-off') + ' ' + esc(muteLabel(chat)) + '</button>' +
    '<button class="menu-item" onclick="openChatNotifOptions(\'' + id + '\')">' + ic('bell') + ' Notification tone &amp; vibrate</button>' +
    '<button class="menu-item" onclick="toggleArchive(\'' + id + '\')">' + (chat.archived ? ic('upload') + ' Unarchive chat' : ic('archive') + ' Archive chat') + '</button>' +
    '<button class="menu-item" onclick="toggleLock(\'' + id + '\')">' + (chat.locked ? ic('unlock') + ' Unlock chat' : ic('lock') + ' Lock chat (PIN)') + '</button>' +
    '<button class="menu-item" onclick="markRead(\'' + id + '\')">✓✓ Mark as read</button>' +
    '<button class="menu-item" onclick="markUnread(\'' + id + '\')">● Mark as unread</button>' +
    '<button class="menu-item" onclick="openWallpaperPicker(\'' + id + '\')">' + ic('image') + ' Chat wallpaper &amp; theme</button>' +
    '<button class="menu-item" onclick="openDisappearing(\'' + id + '\')">' + ic('hourglass') + ' Disappearing messages: ' + (chat.disappearing === 'off' ? 'Off' : chat.disappearing) + '</button>' +
    '<button class="menu-item" onclick="openChatInfoFor(\'' + id + '\')">' + ic('info') + ' ' + (chat.isGroup ? 'Group info' : 'Contact info') + '</button>' +
    '<button class="menu-item" onclick="viewStarred()">' + ic('star') + ' View starred messages</button>' +
    '<button class="menu-item danger" onclick="deleteChat(\'' + id + '\')">' + ic('trash') + ' Delete chat</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function togglePin(id) { var c = getChat(id); c.pinned = !c.pinned; save(); closeModal(); renderChats(); toast(c.pinned ? 'Chat pinned 📌' : 'Chat unpinned'); }
function toggleMute(id) { var c = getChat(id); if (!c) return; if (isChatMuted(c)) setChatMute(id, 0); else openMuteOptions(id); }
function toggleArchive(id) {
  var c = getChat(id); c.archived = !c.archived; save(); closeModal();
  if (currentChatId === id && c.archived) closeChat();
  renderChats(); toast(c.archived ? 'Chat archived 📦' : 'Chat unarchived');
}
function markRead(id) { var c = getChat(id); if (!c) return; c.unread = 0; c.markedUnread = false; save(); closeModal(); renderChats(); toast('Marked as read'); }
function deletedChatTombstone(id) {
  return (state.deletedChats || []).find(function (d) { return d && d.id === id; }) || null;
}
function deleteChat(id) {
  var chat = getChat(id); if (!chat) return;
  var msg = chat.restored
    ? 'Delete this restored copy from this phone? The original chat is untouched.'
    : chat.real
      ? 'Delete this chat for you? It will disappear from this phone and stay deleted when chats sync. Other people keep their copy and messages; if a new message arrives later, the chat will reappear.'
      : 'Delete this chat from this phone? This cannot be undone.';
  confirmModal(msg, function () {
    if (chat.real) {
      var lm = lastMsg(chat);
      state.deletedChats = (state.deletedChats || []).filter(function (d) { return d.id !== id; });
      state.deletedChats.push({ id: id, deletedAt: Date.now(), lastMessageId: chat.lastMessageId || (lm && lm.id) || null, lastMessageTime: lm ? lm.time : 0 });
    }
    state.chats = state.chats.filter(function (c) { return c.id !== id; });
    save(); closeModal();
    if (currentChatId === id) closeChat();
    renderChats(); syncChatNotifPrefsToNative();
    toast(chat.real ? 'Chat deleted for you' : 'Chat deleted');
  });
}
function toggleLock(id) {
  var c = getChat(id); if (!c) return;
  if (c.locked) { c.locked = false; save(); closeModal(); renderChats(); toast('Chat unlocked 🔓'); return; }
  if (!state.lockPin) {
    openModal('<h3>Set a Chat Lock PIN</h3><p class="muted small">Choose a 4-digit PIN. Locked chats hide behind this PIN.</p>' +
      '<input id="pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="4-digit PIN">' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="setLockPin(\'' + id + '\')">Set PIN &amp; lock</button></div>');
    return;
  }
  c.locked = true; save(); closeModal(); renderChats(); toast('Chat locked 🔒');
}
function setLockPin(id) {
  var pin = $('pin-input').value.trim();
  if (!/^\d{4}$/.test(pin)) { toast('Enter exactly 4 digits'); return; }
  state.lockPin = pin;
  var c = getChat(id); if (c) c.locked = true;
  save(); closeModal(); renderChats(); toast('PIN set — chat locked 🔒');
}
function unlockLockedChats() {
  openModal('<h3>' + ic('lock') + ' Locked chats</h3><p class="muted small">Enter your 4-digit Chat Lock PIN.</p>' +
    '<input id="unlock-pin" type="password" inputmode="numeric" maxlength="4" placeholder="PIN">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="checkUnlockPin()">Unlock</button></div>');
  setTimeout(function () { var el = $('unlock-pin'); if (el) el.focus(); }, 50);
}
function checkUnlockPin() {
  if ($('unlock-pin').value.trim() === state.lockPin) { state.unlocked = true; save(); closeModal(); renderChats(); toast('Locked chats unlocked 🔓'); }
  else toast('Wrong PIN');
}
function lockAllChats() { state.unlocked = false; save(); renderChats(); toast('Locked chats hidden 🔒'); }

/* ---------- APP LOCK (PIN + fingerprint) ----------
   Whole-app lock, separate from the per-chat lock above: when on,
   the app opens behind a full-screen lock overlay — no chat content,
   no call UI and no message text is visible until it unlocks.
   The PIN is the fallback and the recovery path: biometrics can only
   be switched on AFTER a PIN exists, so a phone with no fingerprint
   enrolled (or a failed sensor) can never brick the app. The PIN
   lives in localStorage next to the chat-lock PIN (same local
   deterrent, not encryption). "Forgot PIN" signs out cleanly — the
   lock settings are cleared with the session, so a fresh sign-in
   starts unlocked; nothing on the server is touched.
   Biometrics use the free @capgo/capacitor-native-biometric plugin
   (v8, Capacitor 8, Android BiometricPrompt). On web / preview there
   is no plugin, so the lock is PIN-only there. */
var APP_LOCK_GRACE_MS = 30000; /* back within 30 s stays unlocked */
var appLockUnlocked = false; /* unlocked for this foreground session */
var appLockBackgroundedAt = 0; /* Date.now() when the app last went background */
var nativeBiometricPluginCache = null; /* NativeBiometric plugin proxy, once looked up */
function appLockGraceMs() {
  /* Test override only: the harnesses set KSRI_APP_LOCK_GRACE_MS to a few ms. */
  var v = (typeof window !== 'undefined' && window.KSRI_APP_LOCK_GRACE_MS) || 0;
  return v > 0 ? v : APP_LOCK_GRACE_MS;
}
function appLockEnabled() { return !!(state.settings && state.settings.appLockEnabled && state.settings.appLockPin); }
function appLockBiometricOn() { return !!(state.settings && state.settings.appLockBiometric && state.settings.appLockPin); }
function appLockNeedsUnlock() { return appLockEnabled() && !appLockUnlocked; }
var appLockShown = false; /* JS source of truth: the overlay is up (the DOM class alone cannot be trusted in stubbed/test DOMs) */
function appLockIsShowing() { return appLockShown; }
function getNativeBiometricPlugin() {
  if (nativeBiometricPluginCache) return nativeBiometricPluginCache;
  var p = getCapacitorPlugin('NativeBiometric');
  if (p) nativeBiometricPluginCache = p;
  return p;
}

function getGeolocationPlugin() {
  /* The @capacitor/geolocation plugin: its native side requests the
     runtime permission properly, and the keep-alive plugin manifest
     declares ACCESS_COARSE_LOCATION + ACCESS_FINE_LOCATION (the
     Geolocation plugin does NOT declare them itself — without them
     Ksri never appears in Settings → Location). Null on web/preview,
     where callers fall back to navigator.geolocation. */
  return getCapacitorPlugin('Geolocation');
}
function biometricAvailable() {
  /* Async: the native check needs the plugin. Resolves false on web,
     on a phone with no biometrics enrolled, or on any error — the
     caller always falls back to the PIN. */
  var plugin = getNativeBiometricPlugin();
  if (!plugin || !plugin.isAvailable) return Promise.resolve(false);
  try {
    return plugin.isAvailable({ useFallback: false }).then(function (r) {
      return !!(r && r.isAvailable);
    }).catch(function () { return false; });
  } catch (e) { return Promise.resolve(false); }
}
function tryBiometricUnlock() {
  var plugin = getNativeBiometricPlugin();
  if (!plugin || !plugin.verifyIdentity) return Promise.resolve(false);
  try {
    return plugin.verifyIdentity({ reason: 'Unlock Ksri', title: 'Unlock Ksri', subtitle: 'Use your fingerprint to open Ksri', negativeButtonText: 'Use PIN instead' }).then(function () {
      unlockAppLock();
      return true;
    }).catch(function () { return false; }); /* cancelled / failed: stay on the PIN screen */
  } catch (e) { return Promise.resolve(false); }
}
function showAppLock() {
  var el = $('app-lock'); if (!el) return;
  var bio = appLockBiometricOn();
  el.innerHTML =
    '<div class="app-lock-card">' +
    '<div class="app-lock-logo">Ksri</div>' +
    '<h3>' + ic('lock') + ' Ksri is locked</h3>' +
    '<p class="muted small">Enter your App Lock PIN to continue.</p>' +
    '<input id="app-lock-pin" type="password" inputmode="numeric" maxlength="4" placeholder="4-digit PIN" autocomplete="off">' +
    '<div id="app-lock-error" class="app-lock-error hidden"></div>' +
    '<button class="btn-primary" onclick="checkAppLockPin()">Unlock</button>' +
    (bio ? '<button class="btn-outline" style="width:100%" onclick="tryBiometricUnlock()">Use fingerprint</button>' : '') +
    '<button class="btn-link" onclick="forgotAppLockPin()">Forgot PIN? Sign out</button>' +
    '</div>';
  el.classList.remove('hidden');
  appLockShown = true;
  setTimeout(function () { var i = $('app-lock-pin'); if (i) i.focus(); }, 50);
  /* Biometrics on: offer the sensor once, immediately — a cancel or
     failure just leaves the PIN screen up, never a retry loop. */
  if (bio) {
    biometricAvailable().then(function (ok) { if (ok && appLockIsShowing()) tryBiometricUnlock(); });
  }
}
function checkAppLockPin() {
  var input = $('app-lock-pin');
  var pin = input ? (input.value || '').trim() : '';
  if (pin && state.settings && pin === state.settings.appLockPin) { unlockAppLock(); return; }
  var err = $('app-lock-error');
  if (err) { err.textContent = 'Wrong PIN — try again.'; err.classList.remove('hidden'); }
  if (input) { input.value = ''; input.focus(); }
}
function unlockAppLock() {
  appLockUnlocked = true;
  appLockBackgroundedAt = 0;
  appLockShown = false;
  var el = $('app-lock'); if (el) el.classList.add('hidden');
}
function lockAppNow() {
  if (!appLockEnabled()) return;
  appLockUnlocked = false;
  showAppLock();
}
function appLockWentBackground() {
  appLockBackgroundedAt = Date.now();
}
function appLockCameForeground() {
  if (!appLockEnabled() || !appLockBackgroundedAt) return;
  if (Date.now() - appLockBackgroundedAt > appLockGraceMs()) lockAppNow();
  appLockBackgroundedAt = 0;
}
function setupAppStateListener() {
  /* Native background/foreground signal (the App plugin), alongside
     the visibilitychange fallback wired in DOMContentLoaded. */
  var plugin = getCapacitorPlugin('App');
  if (!plugin || !plugin.addListener) return;
  try {
    var r = plugin.addListener('appStateChange', function (s) {
      if (s && s.isActive === false) appLockWentBackground();
      else if (s && s.isActive === true) appLockCameForeground();
    });
    if (r && r.catch) r.catch(function () { /* ignore */ });
  } catch (e) { /* older build without the plugin */ }
}
function openAppLockSetup() {
  var hasPin = !!(state.settings && state.settings.appLockPin);
  openModal('<h3>' + ic('lock') + ' App Lock</h3><p class="muted small">' +
    (hasPin ? 'Change your 4-digit App Lock PIN. The PIN is always the fallback — fingerprint unlock needs a PIN first.' : 'Choose a 4-digit PIN. Ksri will ask for it on open and when you come back after 30 seconds away.') + '</p>' +
    '<label>New PIN</label><input id="app-lock-new-pin" type="password" inputmode="numeric" maxlength="4" placeholder="4-digit PIN" autocomplete="off">' +
    '<label>Confirm PIN</label><input id="app-lock-confirm-pin" type="password" inputmode="numeric" maxlength="4" placeholder="Repeat the PIN" autocomplete="off">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveAppLockPin()">Save PIN &amp; turn on</button></div>');
  setTimeout(function () { var el = $('app-lock-new-pin'); if (el) el.focus(); }, 50);
}
function saveAppLockPin() {
  var pin = ($('app-lock-new-pin').value || '').trim();
  var confirm = ($('app-lock-confirm-pin').value || '').trim();
  if (!/^\d{4}$/.test(pin)) { toast('Enter exactly 4 digits'); return; }
  if (pin !== confirm) { toast('PINs do not match'); return; }
  state.settings.appLockPin = pin;
  state.settings.appLockEnabled = true;
  save(); closeModal(); renderSettings();
  toast('App Lock on — Ksri will ask for your PIN 🔒');
  /* Lock right away so the user sees the lock they just set up. */
  appLockUnlocked = false;
  showAppLock();
}
function toggleAppLock() {
  if (appLockEnabled()) {
    state.settings.appLockEnabled = false;
    save(); renderSettings(); toast('App Lock off 🔓');
    return;
  }
  if (state.settings && state.settings.appLockPin) {
    state.settings.appLockEnabled = true;
    save(); renderSettings(); toast('App Lock on 🔒');
    appLockUnlocked = false;
    showAppLock();
    return;
  }
  openAppLockSetup();
}
function toggleAppLockBiometric() {
  /* Biometrics are a convenience on top of the PIN, never a
     replacement: without a PIN there is no fallback, so the switch
     refuses until a PIN exists. */
  if (!state.settings || !state.settings.appLockPin) { toast('Set an App Lock PIN first — fingerprint unlock needs a PIN fallback'); return; }
  if (appLockBiometricOn()) {
    state.settings.appLockBiometric = false;
    save(); renderSettings(); toast('Fingerprint unlock off'); return;
  }
  biometricAvailable().then(function (ok) {
    if (!ok) { toast('Fingerprint is not set up on this phone — enrol one in system settings first'); renderSettings(); return; }
    /* Prove the sensor works now, before promising it at unlock time. */
    tryBiometricUnlock().then(function (ok2) {
      if (!ok2) { toast('Fingerprint did not unlock — try again'); return; }
      state.settings.appLockBiometric = true;
      save(); renderSettings(); toast('Fingerprint unlock on');
    });
  });
}
function clearAppLockSettings() {
  if (!state.settings) return;
  state.settings.appLockEnabled = false;
  state.settings.appLockPin = null;
  state.settings.appLockBiometric = false;
}
function forgotAppLockPin() {
  confirmModal('Forgot your App Lock PIN? Signing out clears the lock and the saved session — your account and chats on the server are untouched, and you can sign back in with Google.', function () {
    clearAppLockSettings();
    signOutNow();
  });
}
function openWallpaperPicker(id) {
  var chat = getChat(id); if (!chat) return;
  var html = '<h3>' + ic('image') + ' Chat wallpaper</h3><p class="muted small">Applies to ' + esc(chat.name) + ' only.</p><div>' +
    WALLPAPERS.map(function (w) {
      return '<div class="wallpaper-opt' + (chat.wallpaper === w.id ? ' sel' : '') + '" style="background:' + w.css + '" title="' + w.label + '" onclick="setWallpaper(\'' + id + '\',\'' + w.id + '\')"></div>';
    }).join('') + '</div><p class="muted small" style="margin-top:8px">Tip: also change the whole app theme in Settings → Appearance.</p>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Done</button>';
  openModal(html);
}
function setWallpaper(id, wpId) {
  var chat = getChat(id); if (!chat) return;
  chat.wallpaper = wpId; save();
  if (currentChatId === id) { var w = WALLPAPERS.find(function (x) { return x.id === wpId; }); $('chat-screen').style.background = w.css; }
  closeModal(); toast('Wallpaper updated 🎨');
}
function openDisappearing(id) {
  var chat = getChat(id); if (!chat) return;
  var html = '<h3>' + ic('hourglass') + ' Disappearing messages</h3><p class="muted small">New messages in this chat disappear after the chosen time.</p>' +
    [['off', 'Off'], ['24h', '24 hours'], ['7d', '7 days']].map(function (o) {
      return '<button class="menu-item" onclick="setDisappearing(\'' + id + '\',\'' + o[0] + '\')">' + (chat.disappearing === o[0] ? '✓ ' : '') + o[1] + '</button>';
    }).join('') + '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function setDisappearing(id, val) {
  var chat = getChat(id); if (!chat) return;
  chat.disappearing = val; save(); closeModal(); renderMessages();
  toast(val === 'off' ? 'Disappearing messages off' : 'Messages will disappear after ' + val);
}
function openChatInfo() { if (currentChatId) openChatInfoFor(currentChatId); }
function openChatInfoFor(id) {
  var chat = getChat(id); if (!chat) return;
  openInfoChatId = id;
  var media = chat.messages.filter(function (m) { return m.type === 'image'; }).length;
  var starred = chat.messages.filter(function (m) { return m.starred; }).length;
  var counts = '<div class="muted small">' + ic('image') + ' ' + media + ' photos shared · ' + ic('star') + ' ' + starred + ' starred</div>';
  var closeBtn = chatMediaButtons(chat) + '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
  /* REAL 1:1 — the other person's LIVE profile (name, bio, phone /
     email) from the profile subscription, so the name shown is the
     name they have right now, not the one from when the chat was
     first opened. Loading row while the profile arrives; a rename
     re-renders this modal via refreshOpenProfileView. */
  if (chat.real && !chat.isGroup && chat.otherUid) {
    var p = realUserCache[chat.otherUid];
    if (!p) {
      subscribeToProfile(chat.otherUid);
      p = realUserCache[chat.otherUid]; /* the listener may have fired already */
      if (!p && !profileUnsubs[chat.otherUid] && window.KsriFirebase && window.KsriFirebase.getUserProfile) {
        window.KsriFirebase.getUserProfile(chat.otherUid).then(function (pp) {
          if (!pp) return;
          realUserCache[chat.otherUid] = pp;
          refreshOpenProfileView(chat.otherUid);
        }).catch(function () { /* stays on the loading row */ });
      }
    }
    var pname = p ? (p.displayName || p.phone || p.email || chat.name) : (profileSeen[chat.otherUid] ? 'Ksri user' : chat.name);
    var pcolor = (p && p.avatarColor) || chat.color;
    /* A doc with no identity fields (no name, phone, email or bio)
       is the same as no profile for display: show the plain
       "not set up yet" message instead of an empty modal. */
    var hasIdentity = !!(p && (p.displayName || p.phone || p.email || p.bio));
    openModal('<h3>' + esc(pname) + '</h3>' +
      '<div style="display:flex;gap:12px;align-items:center;margin:10px 0">' + avatarHtml(pcolor, pname, photoForUid(chat.otherUid), 'lg') +
      '<div><div class="muted small">' + presenceText(realUserCache[chat.otherUid], chat.otherUid) + '</div>' + counts + '</div></div>' +
      (hasIdentity ?
        (p.bio ? '<div class="settings-row"><div><div class="lbl">' + ic('note') + ' Bio</div><div class="val">' + esc(p.bio) + '</div></div></div>' : '') +
        (p.phone ? '<div class="settings-row"><div><div class="lbl">' + ic('phone') + ' Phone</div><div class="val">' + esc(p.phone) + '</div></div></div>' : '') +
        (p.email ? '<div class="settings-row"><div><div class="lbl">' + ic('mail') + ' Email</div><div class="val">' + esc(p.email) + '</div></div></div>' : '') :
        /* The listener fired but there is no profile doc: this person
           has not finished setting up their profile, so say so
           plainly instead of spinning on "Loading profile…" forever.
           The listener fires again the moment they save one. */
        (profileSeen[chat.otherUid] ? '<p class="muted small">This person has not set up their profile yet — their name and details will appear here once they do.</p>' : '<p class="muted small">Loading profile…</p>')) +
      closeBtn);
    return;
  }
  /* REAL GROUP — members are participant uids; show each member's
     live profile name (never a raw uid) with their online status.
     The admin (creator) can add members and remove them; the
     buttons call the real Firestore flow, not the demo names. */
  if (chat.real && chat.isGroup) {
    var isAdmin = groupAdminUid(chat) === myUid();
    var rows = realGroupMembers(chat).map(function (u) {
      subscribeToProfile(u);
      var mp = realUserCache[u];
      var mname = mp ? (mp.displayName || mp.phone || mp.email || groupPeerName(u)) : groupPeerName(u);
      return '<div class="settings-row">' + avatarHtml((mp && mp.avatarColor) || realAvatarColor(u), mname, photoForUid(u), '') + '<div style="flex:1;min-width:0"><div class="lbl">' + esc(mname) + '</div><div class="val">' + (u === groupAdminUid(chat) ? ic('crown') + ' Group admin · ' : '') + presenceText(mp, u) + '</div></div>' +
        (isAdmin ? '<button class="btn-link" style="width:auto;margin:0" onclick="removeGroupMember(\'' + id + '\',\'' + esc(u).replace(/'/g, "\\'") + '\',\'' + esc(mname).replace(/'/g, "\\'") + '\')">Remove</button>' : '') + '</div>';
    }).join('');
    openModal('<h3>' + esc(chat.name) + '</h3>' +
      '<div style="display:flex;gap:12px;align-items:center;margin:10px 0">' + avatarHtml(chat.color, chat.name, null, 'lg') +
      '<div><div class="muted small">Group · ' + (chat.participants || []).length + ' members</div>' + counts + '</div></div>' +
      '<h3 style="margin-top:10px">Members</h3>' + rows +
      '<div class="settings-row">' + avatarHtml(state.user.color, state.user.name, state.user.photo, '') + '<div style="flex:1;min-width:0"><div class="lbl">You</div><div class="val">' + (isAdmin ? ic('crown') + ' Group admin' : 'Member') + '</div></div></div>' +
      (isAdmin ? '<button class="btn-outline" onclick="openAddGroupMember(\'' + id + '\')">' + ic('plus') + ' Add member</button>' : '') +
      closeBtn);
    return;
  }
  /* Demo chats keep the current view. */
  var html = '<h3>' + esc(chat.name) + '</h3>' +
    '<div style="display:flex;gap:12px;align-items:center;margin:10px 0">' + avatarHtml(chat.color, chat.name, chat.photo, 'lg') +
    '<div><div class="muted small">' + (chat.isGroup ? 'Group · ' + (chat.members || []).length + ' members' : (chat.online ? 'online' : 'last seen recently')) + '</div>' +
    counts + '</div></div>' +
    (chat.isGroup ? '<h3 style="margin-top:10px">Members</h3>' + (chat.members || []).map(function (m) {
      return '<div class="settings-row"><div><div class="lbl">' + esc(m) + '</div><div class="val">' + (chat.admin === m ? ic('crown') + ' Group admin' : 'Member') + '</div></div>' +
        (chat.admin === 'me' && m !== 'You' ? '<button class="btn-link" style="width:auto;margin:0" onclick="removeMember(\'' + id + '\',\'' + esc(m).replace(/'/g, "\\'") + '\')">Remove</button>' : '') + '</div>';
    }).join('') + '<button class="btn-outline" onclick="addMember(\'' + id + '\')">' + ic('plus') + ' Add member</button>' : '') +
    closeBtn;
  openModal(html);
}
function addMember(id) {
  var chat = getChat(id); if (!chat) return;
  var names = ['Vikram', 'Divya', 'Kiran', 'Ananya', 'Rohan'];
  var avail = names.filter(function (n) { return (chat.members || []).indexOf(n) === -1; });
  if (!avail.length) { toast('No more contacts to add'); return; }
  chat.members.push(avail[0]);
  pushMessage(chat, msg('me', 'Added ' + avail[0] + ' to the group', 0, { ticks: 2 }));
  save(); closeModal(); renderMessages(); toast(avail[0] + ' added to the group');
}
function removeMember(id, name) {
  var chat = getChat(id); if (!chat) return;
  chat.members = (chat.members || []).filter(function (m) { return m !== name; });
  pushMessage(chat, msg('me', 'Removed ' + name + ' from the group', 0, { ticks: 2 }));
  save(); closeModal(); renderMessages(); toast(name + ' removed');
}
/* ---------- REAL GROUP MEMBERSHIP ----------
   Demo add/remove (above) push fake names into a local list. Real
   groups change the Firestore participants list instead (see
   F.addGroupMember / F.removeGroupMember) — the chat listener then
   delivers the new list to every member's phone. */
function openAddGroupMember(chatId) {
  var chat = getChat(chatId); if (!chat || !chat.real || !chat.isGroup) return;
  if (!window.KsriFirebase || !window.KsriFirebase.listUsers) { toast('Sign in to add members.'); return; }
  openModal('<h3>＋ Add member</h3><p class="muted small">Loading Ksri users…</p>');
  window.KsriFirebase.listUsers(30).then(function (users) {
    var me = myUid();
    var others = users.filter(function (u) { return u.uid !== me && (chat.participants || []).indexOf(u.uid) === -1; });
    var html = '<h3>＋ Add member</h3>' + (others.length ? others.map(function (u) {
      return '<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" class="add-group-member" value="' + esc(u.uid) + '" style="width:auto"> ' + esc(u.displayName || u.phone || u.email || '') + '</label>';
    }).join('') + '<button class="btn-primary" onclick="confirmAddGroupMembers(\'' + esc(chatId).replace(/'/g, "\\'") + '\')">Add selected</button>' : '<p class="muted small">Everyone on Ksri is already in this group.</p>') +
      '<button class="btn-outline" style="width:100%" onclick="openChatInfoFor(\'' + esc(chatId).replace(/'/g, "\\'") + '\')">Back</button>';
    openModal(html);
  }).catch(function (e) { toastError('Could not load users: ' + plainError(e)); });
}
function confirmAddGroupMembers(chatId) {
  var chat = getChat(chatId); if (!chat || !window.KsriFirebase || !window.KsriFirebase.addGroupMember) return;
  var boxes = document.querySelectorAll ? document.querySelectorAll('.add-group-member:checked') : [];
  var uids = [];
  for (var i = 0; i < boxes.length; i++) uids.push(boxes[i].value);
  if (!uids.length) { toast('Pick at least one person'); return; }
  var ok = 0, settled = 0;
  uids.forEach(function (uid) {
    window.KsriFirebase.addGroupMember(chatId, uid).then(function () {
      var p = realUserCache[uid];
      var nm = p ? (p.displayName || p.phone || p.email || 'Member') : 'Member';
      /* Optimistic: the member shows in the list at once; the chat
         listener confirms it a moment later. */
      if ((chat.participants || []).indexOf(uid) === -1) chat.participants.push(uid);
      return window.KsriFirebase.sendChatMessage(chatId, 'Added ' + nm + ' to the group');
    }).then(function () { ok++; }).catch(function (e) { toastError('Could not add member: ' + plainError(e)); })
    .then(function () {
      settled++;
      if (settled === uids.length && ok > 0) { toast(ok === 1 ? 'Member added' : ok + ' members added'); openChatInfoFor(chatId); }
    });
  });
}
function removeGroupMember(chatId, uid, name) {
  var chat = getChat(chatId); if (!chat) return;
  confirmModal('Remove ' + name + ' from ' + chat.name + '?', function () {
    if (!window.KsriFirebase || !window.KsriFirebase.removeGroupMember) return;
    window.KsriFirebase.removeGroupMember(chatId, uid).then(function () {
      chat.participants = (chat.participants || []).filter(function (u) { return u !== uid; });
      return window.KsriFirebase.sendChatMessage(chatId, 'Removed ' + name + ' from the group');
    }).then(function () { toast(name + ' removed'); openChatInfoFor(chatId); })
    .catch(function (e) { toastError('Could not remove member: ' + plainError(e)); });
  });
}
/* ---------- MESSAGE HISTORY / SEARCH / MEDIA / INFO ---------- */
var historyState = {}; /* chatId -> {hasMoreOlder,loadingOlder,highlightId,searchQuery} */
function histState(chatId) {
  if (!historyState[chatId]) historyState[chatId] = { hasMoreOlder: false, loadingOlder: false, highlightId: null, searchQuery: '' };
  return historyState[chatId];
}
function mergeChatMessages(chat, incoming) {
  var byId = {};
  (chat.messages || []).forEach(function (m) { if (m && m.id && m.id !== 'preview') byId[m.id] = m; });
  (incoming || []).forEach(function (m) {
    if (!m || !m.id || m._hiddenForMe) return;
    var old = byId[m.id];
    if (old) {
      /* Preserve local-only flags the Firestore copy cannot know. */
      ['starred','translated','_autoSaved','pendingUpload','uploadPct','p2pDirection','p2pGroupLabel'].forEach(function (k) {
        if (old[k] !== undefined) m[k] = old[k];
      });
    }
    byId[m.id] = m;
  });
  chat.messages = Object.keys(byId).map(function (id) { return byId[id]; }).sort(function (a, b) {
    return (a.time - b.time) || String(a.id).localeCompare(String(b.id));
  });
  return chat.messages;
}
function oldestLoadedMessage(chat) {
  var ms = (chat.messages || []).filter(function (m) { return m.id !== 'preview' && !m.pendingUpload; });
  return ms.length ? ms[0] : null;
}
function loadOlderMessages(chatId) {
  var chat = getChat(chatId || currentChatId); if (!chat) return Promise.resolve(false);
  var hs = histState(chat.id);
  if (!chat.real || hs.loadingOlder || !hs.hasMoreOlder) return Promise.resolve(false);
  if (!window.KsriFirebase || !window.KsriFirebase.loadOlderMessages) return Promise.resolve(false);
  var oldest = oldestLoadedMessage(chat); if (!oldest) return Promise.resolve(false);
  hs.loadingOlder = true; renderMessages();
  var box = $('messages'); var prevHeight = box ? box.scrollHeight : 0; var prevTop = box ? box.scrollTop : 0;
  return window.KsriFirebase.loadOlderMessages(chat.id, { id: oldest.id, time: oldest.time }, 100).then(function (res) {
    hs.loadingOlder = false;
    var docs = (res && res.docs) || [];
    hs.hasMoreOlder = !!(res && res.hasMoreOlder && docs.length);
    mergeChatMessages(chat, docs.map(mapRealMessage));
    stampAllP2pProgress(chat);
    if (currentChatId === chat.id) {
      renderMessages();
      var b2 = $('messages');
      if (b2 && prevHeight) b2.scrollTop = prevTop + (b2.scrollHeight - prevHeight);
    }
    save(); renderChats();
    return docs.length > 0;
  }).catch(function (e) {
    hs.loadingOlder = false; renderMessages();
    toastError('Could not load older messages: ' + plainError(e));
    return false;
  });
}
function onMessagesScroll() {
  var box = $('messages'); if (!box || !currentChatId) return;
  if (box.scrollTop < 80) loadOlderMessages(currentChatId);
}
function jumpToMessage(chatId, messageId) {
  var chat = getChat(chatId); if (!chat || !messageId) return Promise.resolve(false);
  var finish = function () {
    histState(chat.id).highlightId = messageId;
    if (currentChatId !== chat.id) openChat(chat.id);
    else renderMessages();
    setTimeout(function () {
      var el = document.querySelector ? document.querySelector('[data-mid="' + messageId + '"]') : null;
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    }, 60);
    return true;
  };
  if ((chat.messages || []).some(function (m) { return m.id === messageId; })) return Promise.resolve(finish());
  if (!chat.real || !window.KsriFirebase || !window.KsriFirebase.loadMessageContext) {
    toast('That message is not loaded on this phone.');
    return Promise.resolve(false);
  }
  return window.KsriFirebase.loadMessageContext(chat.id, messageId, 40, 40).then(function (res) {
    if (!res || !res.found) { toast('That message could not be found.'); return false; }
    histState(chat.id).hasMoreOlder = !!res.hasMoreOlder;
    mergeChatMessages(chat, (res.docs || []).map(mapRealMessage));
    stampAllP2pProgress(chat); save();
    return finish();
  }).catch(function (e) { toastError('Could not open that message: ' + plainError(e)); return false; });
}
var inChatSearchTimer = null;
var inChatSearchSeq = 0;
function openInChatSearch() {
  $('in-chat-search').classList.remove('hidden');
  var r = $('in-chat-search-results'); if (r) r.classList.remove('hidden');
  $('in-chat-search-input').focus();
  onInChatSearchInput();
}
function closeInChatSearch() {
  $('in-chat-search').classList.add('hidden');
  $('in-chat-search-input').value = '';
  var r = $('in-chat-search-results'); if (r) { r.innerHTML = ''; r.classList.add('hidden'); }
  if (currentChatId) histState(currentChatId).searchQuery = '';
  renderMessages();
}
function searchResultRow(chat, m, q) {
  var who = m.from === 'me' ? 'You' : (m.from || 'Ksri user');
  var text = m.fileName || m.text || ('[' + (m.type || 'message') + ']');
  return '<button class="menu-item search-result" onclick="jumpToMessage(\'' + chat.id + '\',\'' + m.id + '\')">' +
    '<b>' + esc(who) + '</b> <span class="muted tiny">' + esc(todayLabel(m.time)) + ' ' + esc(nowTime(m.time)) + '</span><br>' +
    '<span>' + esc(String(text).slice(0, 140)) + '</span></button>';
}
function onInChatSearchInput() {
  var chat = getChat(currentChatId); if (!chat) return;
  var q = ($('in-chat-search-input') ? $('in-chat-search-input').value.trim() : '');
  histState(chat.id).searchQuery = q.toLowerCase();
  renderMessages();
  var box = $('in-chat-search-results'); if (!box) return;
  box.classList.remove('hidden');
  if (!q) { box.innerHTML = '<p class="muted small" style="padding:8px 14px">Type to search this chat. Newest matches first.</p>'; return; }
  var ql = q.toLowerCase();
  var local = (chat.messages || []).filter(function (m) {
    return !m._hiddenForMe && ((m.text || '').toLowerCase().indexOf(ql) !== -1 || (m.fileName || '').toLowerCase().indexOf(ql) !== -1);
  }).slice().reverse();
  box.innerHTML = '<div class="micro-label" style="padding:8px 14px 0">Searching…</div>' +
    local.map(function (m) { return searchResultRow(chat, m, q); }).join('');
  if (!chat.real || !window.KsriFirebase || !window.KsriFirebase.searchChatMessages) {
    box.innerHTML = local.length ? local.map(function (m) { return searchResultRow(chat, m, q); }).join('')
      : '<p class="muted small" style="padding:10px 14px">No messages match “' + esc(q) + '”.</p>';
    return;
  }
  var seq = ++inChatSearchSeq;
  if (inChatSearchTimer) clearTimeout(inChatSearchTimer);
  inChatSearchTimer = setTimeout(function () {
    window.KsriFirebase.searchChatMessages(chat.id, q, { limit: 50, scanLimit: 1000 }).then(function (res) {
      if (seq !== inChatSearchSeq || currentChatId !== chat.id) return;
      var docs = (res && res.docs) || [];
      var msgs = docs.map(mapRealMessage).filter(function (m) { return !m._hiddenForMe; });
      /* Keep found messages available for jump/highlight without
         pretending the whole intervening history is loaded. */
      mergeChatMessages(chat, msgs);
      var note = res && res.hasMore
        ? 'Searched the newest ' + (res.scanned || 1000) + ' messages — older matches may exist.'
        : 'Searched ' + (res.scanned || msgs.length) + ' messages.';
      box.innerHTML = '<p class="muted tiny" style="padding:8px 14px 0">' + esc(note) + '</p>' +
        (msgs.length ? msgs.map(function (m) { return searchResultRow(chat, m, q); }).join('')
          : '<p class="muted small" style="padding:10px 14px">No messages match “' + esc(q) + '”.</p>');
      renderMessages();
    }).catch(function (e) {
      if (seq !== inChatSearchSeq) return;
      box.innerHTML = '<p class="muted small" style="padding:10px 14px">Search failed: ' + esc(plainError(e)) + '</p>' +
        local.map(function (m) { return searchResultRow(chat, m, q); }).join('');
    });
  }, 350);
}
var chatMediaState = null; /* {chatId,kind,items,nextBefore,hasMore,loading} */
function chatMediaButtons(chat) {
  return '<div class="micro-label">Media, links &amp; docs</div><div class="media-kind-row">' +
    [['photos','Photos'],['videos','Videos'],['links','Links'],['docs','Docs']].map(function (k) {
      return '<button class="chip" onclick="openChatMedia(\'' + chat.id + '\',\'' + k[0] + '\')">' + k[1] + '</button>';
    }).join('') + '</div>';
}
function localChatMedia(chat, kind) {
  return (chat.messages || []).filter(function (m) {
    if (m.deleted || m.viewOnce || m._hiddenForMe) return false;
    if (kind === 'photos') return m.type === 'image' || (m.type === 'file' && m.fileKind === 'image');
    if (kind === 'videos') return m.type === 'video' || (m.type === 'file' && m.fileKind === 'video');
    if (kind === 'docs') return m.type === 'file';
    return /(https?:\/\/|www\.)/i.test(m.text || '');
  }).slice().reverse();
}
function openChatMedia(chatId, kind) {
  var chat = getChat(chatId); if (!chat) return;
  chatMediaState = { chatId: chatId, kind: kind, items: [], nextBefore: null, hasMore: false, loading: false };
  openModal('<h3>' + esc(kind.charAt(0).toUpperCase() + kind.slice(1)) + ' — ' + esc(chat.name) + '</h3><div id="chat-media-body"><p class="muted small">Loading…</p></div>' +
    '<button class="btn-outline" style="width:100%" onclick="openChatInfoFor(\'' + chatId + '\')">Back</button>');
  loadMoreChatMedia(true);
}
function loadMoreChatMedia(first) {
  var st = chatMediaState; if (!st || st.loading) return Promise.resolve(false);
  var chat = getChat(st.chatId); if (!chat) return Promise.resolve(false);
  if (!chat.real || !window.KsriFirebase || !window.KsriFirebase.loadChatMedia) {
    st.items = localChatMedia(chat, st.kind); st.hasMore = false; renderChatMedia(); return Promise.resolve(true);
  }
  st.loading = true; renderChatMedia();
  return window.KsriFirebase.loadChatMedia(chat.id, st.kind, first ? null : st.nextBefore, 60).then(function (res) {
    st.loading = false;
    var msgs = ((res && res.docs) || []).map(mapRealMessage).filter(function (m) { return !m.viewOnce && !m._hiddenForMe; });
    var seen = {}; st.items.forEach(function (m) { seen[m.id] = true; });
    msgs.forEach(function (m) { if (!seen[m.id]) st.items.push(m); });
    st.nextBefore = res && res.nextBefore;
    st.hasMore = !!(res && res.hasMore);
    mergeChatMessages(chat, msgs);
    renderChatMedia();
    return true;
  }).catch(function (e) {
    st.loading = false;
    var body = $('chat-media-body');
    if (body) body.innerHTML = '<p class="muted small">Could not load: ' + esc(plainError(e)) + '</p>';
    return false;
  });
}
function renderChatMedia() {
  var st = chatMediaState; var body = $('chat-media-body'); if (!st || !body) return;
  var chat = getChat(st.chatId); if (!chat) return;
  if (!st.items.length) {
    body.innerHTML = '<p class="muted small">' + (st.loading ? 'Loading…' : 'Nothing here yet.') + '</p>';
    return;
  }
  var cells = st.items.map(function (m) {
    var inner = '';
    if (st.kind === 'photos') {
      var src = safeMediaSrc(m.dataUrl, 'image') || p2pBlobUrl(m);
      inner = src ? '<img src="' + src + '" alt="photo">' : ic('image') + '<span>Photo</span>';
    } else if (st.kind === 'videos') {
      var vsrc = safeMediaSrc(m.dataUrl, 'video') || safeFileUrl(m.fileUrl) || p2pBlobUrl(m);
      inner = vsrc ? '<video preload="metadata" src="' + vsrc + '"></video><span>▶ Video</span>' : ic('video') + '<span>Video</span>';
    } else if (st.kind === 'links') {
      inner = ic('link') + '<span>' + esc(String(m.text || '').slice(0, 90)) + '</span>';
    } else {
      inner = ic('file-text') + '<span>' + esc(m.fileName || 'File') + (m.fileSize ? ' · ' + esc(formatFileSize(m.fileSize)) : '') + '</span>';
    }
    return '<button class="media-cell" onclick="closeModal();jumpToMessage(\'' + chat.id + '\',\'' + m.id + '\')">' + inner +
      '<small>' + esc(todayLabel(m.time)) + '</small></button>';
  }).join('');
  body.innerHTML = '<div class="media-grid">' + cells + '</div>' +
    (st.hasMore ? '<button class="btn-outline" style="width:100%" onclick="loadMoreChatMedia(false)">' + (st.loading ? 'Loading…' : 'Load more') + '</button>' : '');
}
function messageInfoRows(chat, m) {
  var me = myUid();
  var participants = chat.real ? (chat.participants || []) : [];
  if (!participants.length && chat.otherUid) participants = [me, chat.otherUid];
  var others = participants.filter(function (u) { return u && u !== m.senderId; });
  if (!others.length && m.from === 'me' && chat.otherUid) others = [chat.otherUid];
  return others.map(function (uid) {
    var p = realUserCache[uid];
    var name = uid === me ? 'You' : ((p && (p.displayName || p.phone || p.email)) || groupPeerName(uid));
    var readAt = m.readBy && m.readBy[uid];
    var deliveredAt = m.deliveredBy && m.deliveredBy[uid];
    var stateText, when = 0;
    if (readAt) { stateText = 'Seen'; when = readAt; }
    else if (deliveredAt) { stateText = 'Delivered'; when = deliveredAt; }
    else if (m.status === 'read') stateText = 'Seen (exact time not stored for older messages)';
    else if (m.status === 'delivered') stateText = 'Delivered (exact time not stored for older messages)';
    else stateText = 'Sent — not delivered yet';
    return { uid: uid, name: name, state: stateText, time: when || 0 };
  });
}
function openMessageInfo(mid) {
  var chat = getChat(currentChatId); if (!chat) return;
  var m = chat.messages.find(function (x) { return x.id === mid; }); if (!m) return;
  var rows = messageInfoRows(chat, m);
  var html = '<h3>' + ic('info') + ' Message info</h3>' +
    '<p class="muted small">Sent ' + esc(todayLabel(m.time)) + ' · ' + esc(nowTime(m.time)) + '</p>';
  if (!rows.length) html += '<p class="muted small">No recipient receipt data for this message.</p>';
  else html += rows.map(function (r) {
    return '<div class="settings-row"><div><div class="lbl">' + esc(r.name) + '</div><div class="val">' + esc(r.state) +
      (r.time ? ' · ' + esc(todayLabel(r.time)) + ' ' + esc(nowTime(r.time)) : '') + '</div></div></div>';
  }).join('');
  html += '<p class="muted tiny">Per-person delivered/seen times are stored from this build onward; older messages may only show the overall status.</p>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
  openModal(html);
}

/* ---------- NEW CHAT / GROUP / BROADCAST ---------- */
function openNewChat() {
  /* REAL MODE: find a real person by phone/email instead of the demo list. */
  if (firebaseReady && realMode) { openRealNewChat(); return; }
  var existing = ['Amma ❤️', 'Rahul Sharma', 'Priya Nair', 'Arjun Mehta', 'Sneha Reddy', 'Vikram', 'Divya', 'Kiran'];
  var html = '<h3>New chat</h3>' +
    existing.map(function (n) {
      return '<button class="menu-item" onclick="startChatWith(\'' + esc(n).replace(/'/g, "\\'") + '\')">' + esc(n) + '</button>';
    }).join('') +
    '<button class="menu-item" onclick="createGroupFlow()">' + ic('users') + ' New group</button>' +
    '<button class="menu-item" onclick="createBroadcastFlow()">' + ic('megaphone') + ' New broadcast list</button>' +
    '<button class="menu-item" onclick="openNotesChat()">' + ic('note') + ' Notes to Self</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function startChatWith(name) {
  var found = state.chats.find(function (c) { return c.name === name && !c.isGroup; });
  if (!found) {
    found = { id: 'c-' + uid(), name: name, color: AVATAR_COLORS[state.chats.length % AVATAR_COLORS.length], folder: 'personal', pinned: false, muted: false, archived: false, locked: false, online: Math.random() > 0.5, typing: false, unread: 0, disappearing: 'off', wallpaper: 'default', members: null, admin: null, messages: [msg('c-new', 'Hi ' + (state.user ? state.user.name : '') + '! 👋', 1)] };
    state.chats.unshift(found);
  }
  save(); closeModal(); renderChats(); openChat(found.id);
}
function openNotesChat() { closeModal(); var n = state.chats.find(function (c) { return c.isNotes; }); if (n) openChat(n.id); }
function createGroupFlow() {
  /* REAL MODE: pick members from real Ksri users, not the demo list. */
  if (firebaseReady && realMode) {
    openModal('<h3>' + ic('users') + ' Create group</h3><p class="muted small">Loading Ksri users…</p>');
    window.KsriFirebase.listUsers(30).then(function (users) {
      var others = users.filter(function (u) { return u.uid !== myUid(); });
      var html = '<h3>' + ic('users') + ' Create group</h3><label>Group name</label><input id="group-name" type="text" placeholder="e.g. Weekend Trip">' +
        '<label>Pick members</label>' + (others.length ? others.map(function (u) {
          return '<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" class="group-member" value="' + esc(u.uid) + '" style="width:auto"> ' + esc(u.displayName || u.phone || u.email || '') + '</label>';
        }).join('') : '<p class="muted small">No other Ksri users found yet — invite someone to sign up first.</p>') +
        '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
        '<button class="btn-primary" onclick="saveGroup()">Create group</button></div>';
      openModal(html);
    }).catch(function (e) {
      openModal('<h3>' + ic('users') + ' Create group</h3><p class="error">Could not load users: ' + esc(plainError(e)) + '</p><button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
    });
    return;
  }
  var people = ['Rahul Sharma', 'Priya Nair', 'Arjun Mehta', 'Sneha Reddy', 'Vikram', 'Divya'];
  var html = '<h3>' + ic('users') + ' Create group</h3><label>Group name</label><input id="group-name" type="text" placeholder="e.g. Weekend Trip">' +
    '<label>Pick members</label>' + people.map(function (p) {
      return '<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" class="group-member" value="' + esc(p) + '" style="width:auto"> ' + esc(p) + '</label>';
    }).join('') +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveGroup()">Create group</button></div>';
  openModal(html);
}
function saveGroup() {
  /* REAL MODE: create the group in Firestore with real user IDs. */
  if (firebaseReady && realMode) {
    var rname = $('group-name').value.trim();
    var rmembers = Array.prototype.slice.call(document.querySelectorAll('.group-member:checked')).map(function (c) { return c.value; });
    if (!rname) { toast('Give the group a name'); return; }
    if (!rmembers.length) { toast('Pick at least one member'); return; }
    window.KsriFirebase.createGroup(rname, rmembers).then(function (chatId) {
      var doc = { _id: chatId, participants: [myUid()].concat(rmembers), type: 'group', name: rname, lastMessage: 'Group created 🎉', typing: {} };
      upsertRealChat(doc);
      save(); closeModal(); renderChats(); openChat(chatId);
      toast('Group "' + rname + '" created 👥');
    }).catch(function (e) { toastError('Could not create group: ' + plainError(e)); });
    return;
  }
  var name = $('group-name').value.trim();
  var members = Array.prototype.slice.call(document.querySelectorAll('.group-member:checked')).map(function (c) { return c.value; });
  if (!name) { toast('Give the group a name'); return; }
  if (!members.length) { toast('Pick at least one member'); return; }
  members.push('You');
  var g = { id: 'c-' + uid(), name: name, color: AVATAR_COLORS[state.chats.length % AVATAR_COLORS.length], folder: 'groups', pinned: false, muted: false, archived: false, locked: false, online: true, typing: false, unread: 0, disappearing: 'off', wallpaper: 'default', isGroup: true, admin: 'me', members: members, messages: [msg('me', 'Welcome to ' + name + '! 🎉', 0, { ticks: 2 })] };
  state.chats.unshift(g);
  save(); closeModal(); renderChats(); openChat(g.id);
  toast('Group "' + name + '" created 👥');
}
function createBroadcastFlow() {
  var people = ['Rahul Sharma', 'Priya Nair', 'Arjun Mehta'];
  state.broadcasts.push({ id: uid(), name: 'Broadcast ' + (state.broadcasts.length + 1), recipients: people, time: Date.now() });
  save(); closeModal();
  toast('📣 Broadcast list created — send one message to ' + people.join(', ') + '. Use any chat\'s Forward to send to them.');
}
function openAppMenu() {
  var html = '<h3>Ksri</h3>' +
    '<button class="menu-item" onclick="closeModal();createGroupFlow()">' + ic('users') + ' New group</button>' +
    '<button class="menu-item" onclick="closeModal();createBroadcastFlow()">' + ic('megaphone') + ' New broadcast</button>' +
    '<button class="menu-item" onclick="closeModal();viewStarred()">' + ic('star') + ' Starred messages</button>' +
    '<button class="menu-item" onclick="closeModal();openNotesPanel()">' + ic('note') + ' Notes &amp; reminders</button>' +
    '<button class="menu-item" onclick="closeModal();switchTab(\'settings\')">' + ic('settings') + ' Settings</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function viewStarred() {
  closeModal();
  var items = [];
  state.chats.forEach(function (c) { c.messages.forEach(function (m) { if (m.starred) items.push({ chat: c.name, m: m }); }); });
  var html = '<h3>' + ic('star') + ' Starred messages</h3>' + (items.length ? items.map(function (it) {
    return '<div class="settings-row"><div><div class="lbl">' + esc(it.chat) + '</div><div class="val">' + esc(it.m.text || '[media]') + ' · ' + nowTime(it.m.time) + '</div></div></div>';
  }).join('') : '<p class="muted">No starred messages yet. Long-press any message → Star.</p>') +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
  openModal(html);
}
/* ----- Notes with a target date picked from the calendar ----- */
function sortedNotes() {
  /* Open notes with a target date first (earliest first), then open notes
     without a target date (newest first), then done notes. */
  return state.notes.slice().sort(function (a, b) {
    if (a.done !== b.done) return a.done ? 1 : -1;
    var at = a.targetDate ? noteDateTime(a).getTime() : Infinity;
    var bt = b.targetDate ? noteDateTime(b).getTime() : Infinity;
    if (at !== bt) return at - bt;
    return b.time - a.time;
  });
}
function openNotesPanel() {
  var html = '<h3>' + ic('note') + ' Notes &amp; reminders</h3>' +
    '<p class="muted small">Give a note a target date and Ksri reminds you <b>1 day before</b> it.</p>' +
    sortedNotes().map(function (n) {
      var overdue = isNoteOverdue(n);
      var targetLine = n.targetDate
        ? '<div class="val note-target">' + ic('target') + ' ' + esc(fmtTargetDate(n)) + (overdue ? ' · <b style="color:var(--danger)">Overdue</b>' : '') + '</div>' +
          (n.done ? '' : '<div class="val">' + ic('bell') + ' Reminds 1 day before · ' + new Date(noteDateTime(n).getTime() - 24 * 3600000).toLocaleString() + '</div>')
        : '<div class="val">No target date — tap Edit to add one from the calendar</div>';
      return '<div class="settings-row"><div><div class="lbl" style="' + (n.done ? 'text-decoration:line-through;opacity:.6' : '') + '">' + esc(n.text) + '</div>' +
        '<div class="val">' + todayLabel(n.time) + '</div>' + targetLine + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:2px;flex-shrink:0">' +
        '<button class="btn-link" style="width:auto;margin:0" onclick="toggleNote(\'' + n.id + '\')">' + (n.done ? '↩ Undo' : '✓ Done') + '</button>' +
        '<button class="btn-link" style="width:auto;margin:0" onclick="openNoteCreator(\'' + n.id + '\')">' + ic('edit') + ' Edit</button>' +
        '<button class="btn-link" style="width:auto;margin:0;color:var(--danger)" onclick="deleteNote(\'' + n.id + '\')">Delete</button></div></div>';
    }).join('') +
    '<label>Add a note</label><input id="note-input" type="text" placeholder="Type a note…">' +
    '<label>Target date (optional) — pick it from the calendar</label>' +
    '<div class="note-date-row"><input id="note-target-date" type="date" value="">' +
    '<input id="note-target-time" type="time" value="09:00"></div>' +
    '<button class="btn-outline" style="width:100%" onclick="toggleNoteCalendar(\'note-target-date\',\'note-cal-wrap\',\'note-cal-grid\',\'note-cal-label\')">' + ic('calendar') + ' Pick from calendar</button>' +
    '<div id="note-cal-wrap" class="mini-cal-wrap hidden"><div class="cal-nav"><button class="cal-nav-btn" onclick="changeNoteCalMonth(-1)">‹</button><b id="note-cal-label"></b><button class="cal-nav-btn" onclick="changeNoteCalMonth(1)">›</button></div><div id="note-cal-grid" class="cal-grid"></div></div>' +
    '<p class="muted small">' + ic('bell') + ' With a target date, Ksri reminds you 1 day before — in-app banner + notification. Without one, no reminder.</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Close</button>' +
    '<button class="btn-primary" onclick="addNote()">Add note</button></div>' +
    '<h3 style="margin-top:16px">' + ic('bell') + ' Reminders</h3>' +
    (state.reminders.length ? state.reminders.map(function (r) {
      return '<div class="settings-row"><div><div class="lbl">' + ic('bell') + ' ' + esc(r.text) + '</div><div class="val">' + new Date(r.at).toLocaleString() + (r.fired ? ' · ' + ic('check') + ' fired' : '') + '</div></div></div>';
    }).join('') : '<p class="muted small">No reminders. Long-press a message → Remind me.</p>');
  openModal(html);
}
function upsertNote(text, targetDate, targetTime, editId) {
  var n = editId ? state.notes.find(function (x) { return x.id === editId; }) : null;
  if (n) {
    n.text = text; n.targetDate = targetDate || ''; n.targetTime = targetTime || '09:00';
  } else {
    n = { id: uid(), text: text, time: Date.now(), done: false, targetDate: targetDate || '', targetTime: targetTime || '09:00' };
    state.notes.unshift(n);
  }
  syncReminderForNote(n);
  save();
  return n;
}
function addNote() {
  var v = $('note-input') ? $('note-input').value.trim() : '';
  if (!v) { toast('Write the note first'); return; }
  var targetDate = $('note-target-date') ? $('note-target-date').value : '';
  var targetTime = $('note-target-time') ? $('note-target-time').value : '09:00';
  upsertNote(v, targetDate, targetTime, null);
  if (targetDate) requestNotificationPermission();
  save(); closeModal(); openNotesPanel();
  toast(targetDate ? 'Note added 📝 — reminder set for 1 day before' : 'Note added 📝');
}
function openNoteCreator(editId) {
  var n = editId ? state.notes.find(function (x) { return x.id === editId; }) : null;
  var html = '<h3>' + ic('note') + ' ' + (n ? 'Edit note' : 'Add a note') + '</h3>' +
    '<p class="muted small">Pick a target date from the calendar and Ksri reminds you <b>1 day before</b> it.</p>' +
    (n ? '<input id="note-edit-id" type="hidden" value="' + n.id + '">' : '') +
    '<label>Note</label><input id="note-edit-text" type="text" placeholder="Type a note…" value="' + (n ? esc(n.text) : '') + '">' +
    '<label>Target date (optional)</label>' +
    '<div class="note-date-row"><input id="note-target-date" type="date" value="' + (n ? esc(n.targetDate || '') : '') + '">' +
    '<input id="note-target-time" type="time" value="' + (n ? esc(n.targetTime || '09:00') : '09:00') + '"></div>' +
    '<button class="btn-outline" style="width:100%" onclick="toggleNoteCalendar(\'note-target-date\',\'note-cal-wrap\',\'note-cal-grid\',\'note-cal-label\')">' + ic('calendar') + ' Pick from calendar</button>' +
    '<div id="note-cal-wrap" class="mini-cal-wrap hidden"><div class="cal-nav"><button class="cal-nav-btn" onclick="changeNoteCalMonth(-1)">‹</button><b id="note-cal-label"></b><button class="cal-nav-btn" onclick="changeNoteCalMonth(1)">›</button></div><div id="note-cal-grid" class="cal-grid"></div></div>' +
    '<button class="btn-link" onclick="clearNoteTargetDate()">Clear target date (no reminder)</button>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal();openNotesPanel()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveNote()">Save note</button></div>';
  openModal(html);
}
function saveNote() {
  var v = $('note-edit-text') ? $('note-edit-text').value.trim() : '';
  if (!v) { toast('Write the note first'); return; }
  var targetDate = $('note-target-date') ? $('note-target-date').value : '';
  var targetTime = $('note-target-time') ? $('note-target-time').value : '09:00';
  var idEl = $('note-edit-id');
  upsertNote(v, targetDate, targetTime, idEl ? idEl.value : null);
  if (targetDate) requestNotificationPermission();
  save(); closeModal(); openNotesPanel();
  toast(targetDate ? 'Note saved 📝 — reminder set for 1 day before' : 'Note saved 📝');
}
function clearNoteTargetDate() {
  var d = $('note-target-date'); if (d) d.value = '';
  var t = $('note-target-time'); if (t) t.value = '09:00';
  toast('Target date cleared — this note will not remind you');
}
function editNote(id) { openNoteCreator(id); }
function deleteNote(id) {
  confirmModal('Delete this note and its 1-day-before reminder?', function () {
    state.notes = state.notes.filter(function (x) { return x.id !== id; });
    removeRemindersFor('note', id);
    save(); closeModal(); openNotesPanel(); toast('Note deleted');
  });
}
function toggleNote(id) {
  var n = state.notes.find(function (x) { return x.id === id; }); if (!n) return;
  n.done = !n.done;
  if (n.done) removeRemindersFor('note', id); else syncReminderForNote(n);
  save(); closeModal(); openNotesPanel();
  toast(n.done ? 'Note done ✅' : 'Note reopened');
}
/* Mini calendar picker for a note's target date. Reuses the planner's
   month-grid styling; picking a day fills the date input next to it. */
var noteCalView = (function () { var d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();
var noteCalCtx = null;
function toggleNoteCalendar(inputId, wrapId, gridId, labelId) {
  var wrap = $(wrapId); if (!wrap) return;
  if (!wrap.classList.contains('hidden')) { wrap.classList.add('hidden'); return; }
  noteCalCtx = { inputId: inputId, wrapId: wrapId, gridId: gridId, labelId: labelId };
  var cur = $(inputId) && $(inputId).value ? new Date($(inputId).value + 'T12:00:00') : new Date();
  noteCalView = { y: cur.getFullYear(), m: cur.getMonth() };
  wrap.classList.remove('hidden');
  renderNoteCalendar();
}
function renderNoteCalendar() {
  if (!noteCalCtx) return;
  var grid = $(noteCalCtx.gridId); if (!grid) return;
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var label = $(noteCalCtx.labelId); if (label) label.textContent = months[noteCalView.m] + ' ' + noteCalView.y;
  var first = new Date(noteCalView.y, noteCalView.m, 1).getDay();
  var days = new Date(noteCalView.y, noteCalView.m + 1, 0).getDate();
  var today = fmtDateStr(new Date());
  var picked = $(noteCalCtx.inputId) ? $(noteCalCtx.inputId).value : '';
  var withItems = {};
  state.events.forEach(function (e) { withItems[e.date] = true; });
  state.notes.forEach(function (n) { if (n.targetDate) withItems[n.targetDate] = true; });
  var html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function (d) { return '<div class="cal-weekday">' + d + '</div>'; }).join('');
  for (var i = 0; i < first; i++) html += '<div class="cal-day empty"></div>';
  for (var d = 1; d <= days; d++) {
    var ds = noteCalView.y + '-' + ('0' + (noteCalView.m + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
    html += '<div class="cal-day' + (ds === today ? ' today' : '') + (ds === picked ? ' selected' : '') + '" onclick="selectNoteCalDay(\'' + ds + '\')">' +
      '<span>' + d + '</span>' + (withItems[ds] ? '<i class="cal-dot"></i>' : '') + '</div>';
  }
  grid.innerHTML = html;
}
function changeNoteCalMonth(delta) {
  noteCalView.m += delta;
  if (noteCalView.m < 0) { noteCalView.m = 11; noteCalView.y--; }
  if (noteCalView.m > 11) { noteCalView.m = 0; noteCalView.y++; }
  renderNoteCalendar();
}
function selectNoteCalDay(ds) {
  if (!noteCalCtx) return;
  var inp = $(noteCalCtx.inputId); if (inp) inp.value = ds;
  var wrap = $(noteCalCtx.wrapId); if (wrap) wrap.classList.add('hidden');
  toast('📅 Target date: ' + ds + ' — reminder 1 day before');
}

/* ---------- STATUS ---------- */
/* Statuses live 24 hours, as the UI promises ("expires in 24h") —
   prune anything older whenever the list renders, so expired updates
   stop showing instead of lingering forever. Entries without a
   timestamp are kept (never prune what we cannot date).
   In real mode they also live in Firestore (see startRealStatuses):
   the listener merges other phones' statuses into state.statuses
   (flagged real:true); offline mode keeps the old local-only list. */
var STATUS_TTL_MS = 24 * 60 * 60 * 1000;
function pruneStatuses() {
  if (!Array.isArray(state.statuses)) return;
  var fresh = state.statuses.filter(function (s) { return typeof s.time !== 'number' || (Date.now() - s.time) <= STATUS_TTL_MS; });
  if (fresh.length !== state.statuses.length) { state.statuses = fresh; save(); }
}
function renderStatus() {
  pruneStatuses();
  var mine = state.statuses.filter(function (s) { return s.mine; });
  $('my-status-sub').textContent = mine.length ? mine.length + ' update' + (mine.length > 1 ? 's' : '') + ' · expires in 24h' : 'Tap to add a status update';
  var recent = state.statuses.filter(function (s) { return !s.mine && !s.viewed; });
  var viewed = state.statuses.filter(function (s) { return !s.mine && s.viewed; });
  var row = function (s) {
    return '<div class="row" onclick="viewStatus(\'' + s.id + '\')"><div class="avatar status-ring' + (s.viewed ? ' viewed' : '') + '">' + esc(initials(s.user)) + '</div>' +
      '<div class="body"><div class="top"><span class="name">' + esc(s.user) + '</span><span class="time">' + nowTime(s.time) + '</span></div>' +
      '<div class="sub">' + esc(s.text || 'Photo') + '</div></div></div>';
  };
  $('status-list').innerHTML = recent.map(row).join('') || '<p class="muted center" style="padding:16px">No new updates</p>';
  $('status-viewed-list').innerHTML = viewed.map(row).join('') || '<p class="muted center" style="padding:16px">Nothing viewed yet</p>';
}
/* "My status" (Status tab): show what you posted — WhatsApp behaviour.
   With updates of your own, tapping opens the viewer on the most
   recent one (statuses are unshifted, so mine[0] is the newest);
   with none posted yet, it opens the composer. Before, it always
   opened the composer, so there was no way to view your own status
   at all — "I cant view my status". */
function openMyStatus() {
  pruneStatuses();
  var mine = state.statuses.filter(function (s) { return s.mine; });
  if (mine.length) { viewStatus(mine[0].id); return; }
  openStatusComposer();
}
function openStatusComposer() {
  var html = '<h3>Post a status</h3><p class="muted small">Visible to your contacts for 24 hours, then it disappears.</p>' +
    '<label>Status text</label><input id="status-text" type="text" placeholder="What\'s on your mind?">' +
    '<label>Or add a photo</label><input id="status-photo" type="file" accept="image/*">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveMyStatus()">Post status</button></div>';
  openModal(html);
}
function saveMyStatus() {
  var text = $('status-text').value.trim();
  var file = $('status-photo').files[0];
  var done = function (dataUrl) {
    /* REAL MODE: the status lives in Firestore — the live listener
       echoes it back into state.statuses, so do NOT add it locally
       too (that would duplicate it). */
    if (firebaseReady && window.KsriFirebase && window.KsriFirebase.user && window.KsriFirebase.postStatus) {
      /* Visibility is denormalised onto the status doc (see
         postStatus): the current profile setting plus the DM
         contacts as of posting — the rules read those fields
         directly, they never look up the profile. */
      var vis = state.settings.statusVisibility || 'Everyone';
      var contacts = realStatusUids().filter(function (u) { return u && u !== myUid(); });
      window.KsriFirebase.postStatus(text || '', dataUrl || null, { visibility: vis, visibleTo: contacts }).then(function () {
        closeModal(); renderStatus(); toast('Status posted ⭕ (expires in 24h)');
      }).catch(function (e) { toastError('Could not post status: ' + plainError(e)); });
      return;
    }
    state.statuses.unshift({ id: uid(), user: state.user ? state.user.name : 'You', color: state.user ? state.user.color : '#BC6C4A', text: text || (dataUrl ? '📷 Photo status' : ''), image: dataUrl || null, time: Date.now(), viewed: false, mine: true });
    save(); closeModal(); renderStatus(); toast('Status posted ⭕ (expires in 24h)');
  };
  if (!text && !file) { toast('Write something or pick a photo'); return; }
  if (file) {
    var r = new FileReader();
    r.onload = function () {
      /* Small inline photo only — same 200 KB compressor as the
         profile photo, never Storage (blocked on the free plan). */
      try {
        compressAvatarDataUrl(String(r.result), function (dataUrl) {
          if (estimateDataUrlBytes(dataUrl) > AVATAR_MAX_BYTES) { toastError('This photo is still too large after compression — try a smaller photo.'); return; }
          done(dataUrl);
        });
      } catch (e) { done(String(r.result)); }
    };
    r.readAsDataURL(file);
  }
  else done(null);
}
function deleteMyStatus(id) {
  var s = state.statuses.find(function (x) { return x.id === id; }); if (!s || !s.mine) return;
  closeStatusViewer();
  state.statuses = state.statuses.filter(function (x) { return x.id !== id; });
  save(); renderStatus();
  if (s.real && firebaseReady && window.KsriFirebase && window.KsriFirebase.deleteStatus) {
    window.KsriFirebase.deleteStatus(id).catch(function (e) { toastError('Could not delete status: ' + plainError(e)); });
  }
  toast('Status deleted');
}
function viewStatus(id) {
  var s = state.statuses.find(function (x) { return x.id === id; }); if (!s) return;
  s.viewed = true; save(); renderStatus();
  var v = $('status-viewer');
  var statusImg = s.image ? safeMediaSrc(s.image, 'image') : null;
  /* Your own status: no reply row (replying to yourself is nonsense),
     and a way to post another one. The composer is a separate
     function, so this button never routes back into the viewer. */
  var replyRow = s.mine ? '' :
    '<div style="display:flex;gap:8px"><input id="status-reply-input" type="text" placeholder="Reply to ' + esc(s.user.split(' ')[0]) + '…" style="flex:1">' +
    '<button class="send-btn" onclick="replyToStatus(\'' + s.id + '\')">' + ic('send') + '</button></div>';
  var postAnother = s.mine ?
    '<div style="margin-top:12px"><button class="btn-outline" style="width:100%" onclick="closeStatusViewer();openStatusComposer()">+ Post another status</button></div>' +
    '<div style="margin-top:8px"><button class="btn-outline" style="width:100%;color:var(--danger)" onclick="deleteMyStatus(\'' + s.id + '\')">Delete status</button></div>' : '';
  v.innerHTML = '<div style="display:flex;gap:10px;align-items:center"><div class="avatar">' + esc(initials(s.user)) + '</div>' +
    '<div><b>' + esc(s.user) + '</b><div class="small" style="opacity:.8">' + nowTime(s.time) + ' · expires in 24h</div></div>' +
    '<button class="icon-btn" style="margin-left:auto" onclick="closeStatusViewer()">✕</button></div>' +
    '<div class="progress"><i></i></div>' +
    '<div class="status-content">' + (statusImg ? '<img src="' + statusImg + '" alt="status">' : '') + '<div class="big">' + esc(s.text || '') + '</div></div>' +
    postAnother + replyRow;
  v.classList.remove('hidden');
}
function closeStatusViewer() { $('status-viewer').classList.add('hidden'); $('status-viewer').innerHTML = ''; }

/* ---------- ENGLISH LEARNING HUB ----------
   Bundled content from www/learning-content.js (window.
   KSRI_LEARNING_CONTENT) — no Firebase, works offline. The
   one network touch is the Update button: it fetches
   content/learning-updates.json from the Ksri GitHub repo and
   merges new English / Telugu / Hindi items into the lists,
   saved on the phone under ksri_learning_updates (see
   updateLearningContent below). A Learning button on the
   Today home and a row in
   Settings open the same full-screen hub (the status-viewer
   overlay pattern: a hidden div filled and shown, cleared on
   close). Categories: phrases, idioms, words, expressions,
   conversations (dialogue = full transcript, Listen reads it
   aloud through the native TTS plugin first, WebView speech
   second, plain toast if neither can speak), meeting
   etiquette, Telugu / Hindi letters in levels from
   elementary to advanced, and Vocabulary Upgrade — 515 word
   ladders in eight themes, each row upgrading a basic A1 word
   through B1, B2, C1 and C2 (level-coloured chips, rendered
   with content-visibility so the long list scrolls smoothly).
   Letters are text only — no per-letter
   audio. On top of the categories sits the structured C1 & C2
   English course (www/learning-course.js, window.
   KSRI_LEARNING_COURSE): nine modules — the first four teach C1
   speaking, ten lessons each; the next two teach C1 and C2 US
   vocabulary, five lessons each; Module 7 teaches articulation and
   confident speaking in ten lessons, Module 8 tells ten
   great-speaker stories, and Module 9 teaches interview speaking
   in ten lessons — six expressions or vocabulary items, a
   model dialogue with a Listen button (same native-first
   TTS as conversations), a speaking practice task, and a takeaway
   — with mark-complete progress saved in localStorage under
   ksri_learning_progress — a small map of completed lesson ids,
   separate from the ksri_v1 app state. Lesson ids carry the c1-
   or c2- prefix, so the course starts clean at 0 of 80. Story
   lessons carry a story instead of a dialogue: the full story text
   with its own Listen button (speakLearningStory), key phrases
   drawn from the story, and a reference to the source. */
var learningView = { cat: null, convo: null, level: null, stage: null, lesson: null, practice: null };
var learningSpeaking = false;
function learningContent() {
  var c = (typeof window !== 'undefined' && window.KSRI_LEARNING_CONTENT) || null;
  return (c && Array.isArray(c.categories)) ? c : { categories: [] };
}
function learningCourse() {
  var c = (typeof window !== 'undefined' && window.KSRI_LEARNING_COURSE) || null;
  return (c && Array.isArray(c.stages)) ? c : { stages: [] };
}
function learningStage(id) {
  var stages = learningCourse().stages;
  for (var i = 0; i < stages.length; i++) if (stages[i].id === id) return stages[i];
  return null;
}
function learningLesson(stageId, lessonId) {
  var st = learningStage(stageId); if (!st) return null;
  var lessons = st.lessons || [];
  for (var i = 0; i < lessons.length; i++) if (lessons[i].id === lessonId) return lessons[i];
  return null;
}
function learningProgress() {
  try {
    var raw = (typeof localStorage !== 'undefined') ? localStorage.getItem('ksri_learning_progress') : null;
    var p = raw ? JSON.parse(raw) : null;
    return (p && typeof p === 'object') ? p : {};
  } catch (e) { return {}; }
}
function learningSaveProgress(p) {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem('ksri_learning_progress', JSON.stringify(p)); } catch (e) { /* ignore */ }
}
function learningTotalLessons() {
  var n = 0;
  learningCourse().stages.forEach(function (st) { n += (st.lessons || []).length; });
  return n;
}
function learningProgressCount() {
  var p = learningProgress(); var n = 0;
  learningCourse().stages.forEach(function (st) {
    (st.lessons || []).forEach(function (l) { if (p[l.id]) n++; });
  });
  return n;
}
function learningNextLesson() {
  var p = learningProgress();
  var stages = learningCourse().stages;
  for (var i = 0; i < stages.length; i++) {
    var lessons = stages[i].lessons || [];
    for (var j = 0; j < lessons.length; j++) {
      if (!p[lessons[j].id]) return { stage: stages[i], lesson: lessons[j] };
    }
  }
  return null;
}
function toggleLearningLessonDone(stageId, lessonId) {
  if (!learningLesson(stageId, lessonId)) return;
  var p = learningProgress();
  if (p[lessonId]) delete p[lessonId]; else p[lessonId] = true;
  learningSaveProgress(p);
  renderLearningHub();
}
function continueLearning() {
  var next = learningNextLesson();
  if (!next) { toast('Course complete — well done!'); return; }
  learningView = { cat: null, convo: null, level: null, stage: next.stage.id, lesson: next.lesson.id };
  renderLearningHub();
}
function showLearningStage(id) {
  if (!learningStage(id)) return;
  learningView = { cat: null, convo: null, level: null, stage: id, lesson: null, practice: null };
  renderLearningHub();
}
function showLearningLesson(stageId, lessonId) {
  if (!learningLesson(stageId, lessonId)) return;
  learningView = { cat: null, convo: null, level: null, stage: stageId, lesson: lessonId, practice: null };
  renderLearningHub();
}
function learningCategory(id) {
  var cats = learningContent().categories;
  for (var i = 0; i < cats.length; i++) if (cats[i].id === id) return cats[i];
  return null;
}
function openLearningHub() {
  learningView = { cat: null, convo: null, level: null, stage: null, lesson: null, practice: null };
  var el = $('learning-screen'); if (!el) return;
  el.classList.remove('hidden');
  renderLearningHub();
}
function closeLearningHub() {
  stopLearningSpeech();
  var el = $('learning-screen'); if (!el) return;
  el.classList.add('hidden'); el.innerHTML = '';
  learningView = { cat: null, convo: null, level: null, stage: null, lesson: null, practice: null };
}
function learningBack() {
  if (learningView.practice) { learningView.practice = null; renderLearningHub(); return; }
  if (learningView.lesson) { learningView.lesson = null; renderLearningHub(); return; }
  if (learningView.stage) { learningView.stage = null; renderLearningHub(); return; }
  if (learningView.convo) { learningView.convo = null; renderLearningHub(); return; }
  if (learningView.level) { learningView.level = null; renderLearningHub(); return; }
  if (learningView.cat) { learningView.cat = null; renderLearningHub(); return; }
  closeLearningHub();
}
function showLearningCategory(id) {
  if (!learningCategory(id)) return;
  learningView = { cat: id, convo: null, level: null, stage: null, lesson: null, practice: null };
  renderLearningHub();
}
function showLearningConversation(id) { learningView.convo = id; renderLearningHub(); }
function showLearningLevel(catId, levelId) {
  var cat = learningCategory(catId); if (!cat) return;
  var found = null;
  (cat.levels || []).forEach(function (l) { if (l.id === levelId) found = l; });
  /* The fetched practice words live in a synthetic level after the
     five teaching levels (see the levels render below). */
  if (!found && levelId === catId + '-more-practice' && learningExtras(catId).length) found = true;
  if (!found) return;
  learningView.level = levelId;
  renderLearningHub();
}
/* ---------- LEARNING UPDATES FROM GITHUB ----------
   Hadhvik's choice (2026-12-13): an Update button on the English
   list screens, the Telugu / Hindi screens and the hub home that
   fetches content/learning-updates.json from the Ksri repo and
   grows the lists. Fetched items are merged after the bundled
   ones (existing order and content untouched), deduped by title
   (English) or letter/word (Telugu / Hindi) against both the
   bundled content and earlier fetches, and saved on the phone
   under ksri_learning_updates with the applied version, so they
   survive restarts and repeat taps add nothing. Telugu / Hindi
   growth is reading-practice words, collected in a clearly
   labelled "More Practice" level after the five teaching levels.
   Every outcome toasts plainly — added, already up to date, or
   an honest failure; success is never faked. The fetch needs
   internet; everything already on the phone keeps working
   offline. Learner progress (ksri_learning_progress) is separate
   and untouched. */
var LEARNING_UPDATES_URL = 'https://raw.githubusercontent.com/hadhvikcc-ux/Ksri/main/content/learning-updates.json';
var learningUpdating = false;
function learningUpdates() {
  var empty = { version: 0, english: { phrases: [], idioms: [], words: [], expressions: [] }, telugu: [], hindi: [] };
  try {
    var raw = (typeof localStorage !== 'undefined') ? localStorage.getItem('ksri_learning_updates') : null;
    var u = raw ? JSON.parse(raw) : null;
    if (!u || typeof u !== 'object') return empty;
    if (typeof u.version === 'number') empty.version = u.version;
    ['phrases', 'idioms', 'words', 'expressions'].forEach(function (id) {
      if (u.english && Array.isArray(u.english[id])) empty.english[id] = u.english[id];
    });
    if (Array.isArray(u.telugu)) empty.telugu = u.telugu;
    if (Array.isArray(u.hindi)) empty.hindi = u.hindi;
    return empty;
  } catch (e) { return empty; }
}
function learningSaveUpdates(u) {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem('ksri_learning_updates', JSON.stringify(u)); } catch (e) { /* ignore */ }
}
/* Fetched extras for one category: the four English lists by id,
   or the Telugu / Hindi practice words. Anything else: none. */
function learningExtras(id) {
  var u = learningUpdates();
  if (id === 'telugu' || id === 'hindi') return u[id];
  return u.english[id] || [];
}
function learningUpdateBtn() {
  return '<button class="btn-outline" style="margin:0" onclick="updateLearningContent()">' + ic('download') + ' ' + (learningUpdating ? 'Updating…' : 'Update') + '</button>';
}
/* Merge one fetched updates file into the saved extras. Only
   well-formed items are taken; anything already bundled or
   already fetched is skipped, so the lists only ever grow.
   Returns how many items were actually added. */
function learningMergeUpdates(data) {
  var u = learningUpdates();
  var added = 0;
  ['phrases', 'idioms', 'words', 'expressions'].forEach(function (id) {
    var cat = learningCategory(id);
    var seen = {};
    (cat ? cat.entries || [] : []).forEach(function (e) { seen[String(e.title || '').toLowerCase()] = true; });
    u.english[id].forEach(function (e) { seen[String(e.title || '').toLowerCase()] = true; });
    var incoming = (data && data.english && Array.isArray(data.english[id])) ? data.english[id] : [];
    incoming.forEach(function (e) {
      if (!e || typeof e.title !== 'string' || typeof e.meaning !== 'string' || typeof e.example !== 'string') return;
      var key = e.title.toLowerCase();
      if (!e.title.trim() || seen[key]) return;
      seen[key] = true;
      var item = { title: e.title, meaning: e.meaning, example: e.example };
      if (typeof e.source === 'string' && e.source) item.source = e.source;
      u.english[id].push(item);
      added++;
    });
  });
  ['telugu', 'hindi'].forEach(function (id) {
    var cat = learningCategory(id);
    var seen = {};
    (cat ? cat.levels || [] : []).forEach(function (lv) {
      (lv.entries || []).forEach(function (e) { seen[e.letter] = true; });
    });
    u[id].forEach(function (e) { seen[e.letter] = true; });
    var incoming = (data && Array.isArray(data[id])) ? data[id] : [];
    incoming.forEach(function (e) {
      if (!e || typeof e.letter !== 'string' || typeof e.roman !== 'string' || typeof e.hint !== 'string') return;
      if (!e.letter.trim() || seen[e.letter]) return;
      seen[e.letter] = true;
      u[id].push({
        letter: e.letter,
        name: (typeof e.name === 'string' && e.name) ? e.name : 'Practice word',
        roman: e.roman,
        hint: e.hint,
        example: (typeof e.example === 'string') ? e.example : ''
      });
      added++;
    });
  });
  if (data && typeof data.version === 'number' && data.version > u.version) u.version = data.version;
  learningSaveUpdates(u);
  if (added > 0) { practiceItemsCache = null; practiceItemLookup = null; }
  return added;
}
// Re-trigger Android build after #116 failed (2026-12-13); no behaviour change.
function updateLearningContent() {
  if (learningUpdating) return;
  if (typeof fetch !== 'function') {
    toastError('Could not fetch updates — this device cannot reach the internet from the app.');
    return;
  }
  learningUpdating = true;
  renderLearningHub();
  /* Cache bypass both ways (no-store + a fresh query) so a new
     batch on GitHub actually arrives instead of a cached copy. */
  fetch(LEARNING_UPDATES_URL + '?t=' + Date.now(), { cache: 'no-store' }).then(function (res) {
    if (!res || !res.ok) throw new Error('bad response');
    return res.json();
  }).then(function (data) {
    learningUpdating = false;
    var added = learningMergeUpdates(data);
    renderLearningHub();
    if (added > 0) toast('Added ' + added + ' new item' + (added === 1 ? '' : 's') + ' to your lists.');
    else toast('Already up to date — no new items.');
  }).catch(function () {
    learningUpdating = false;
    renderLearningHub();
    toastError('Could not fetch updates — check your internet connection and try again.');
  });
}
/* ---------- LEARNING LISTEN: NATIVE TTS, THEN WEBVIEW ----------
   The user's phone has no usable window.speechSynthesis, so Listen
   now tries the phone's own engine first through the
   @capacitor-community/text-to-speech plugin (Android TTS needs no
   permission). The WebView engine is the fallback, with a wait for
   voices to load; only when neither can speak does the plain toast
   appear. The transcript stays visible in all cases. */
var learningTtsSession = 0;
function getLearningTtsPlugin() {
  /* Fresh lookup each time: the bridge proxy is cheap, and a cached
     proxy would go stale if the harness swaps Capacitor between
     checks (or an old build lacks the plugin). Returns null when
     there is no Capacitor (web preview) or the plugin is missing. */
  try {
    var p = getCapacitorPlugin('TextToSpeech');
    if (p && typeof p.speak === 'function') return p;
  } catch (e) { /* no plugin */ }
  return null;
}
function learningTtsVoicesWaitMs() {
  return (typeof window !== 'undefined' && window.KSRI_TTS_VOICES_WAIT_MS) || 1000;
}
function stopLearningSpeech() {
  learningTtsSession++;
  try {
    var tts = getLearningTtsPlugin();
    if (tts && typeof tts.stop === 'function') {
      var r = tts.stop();
      if (r && typeof r.catch === 'function') r.catch(function () {});
    }
  } catch (e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis && window.speechSynthesis.cancel) window.speechSynthesis.cancel();
  } catch (e) { /* ignore */ }
  learningSpeaking = false;
}
function speakLearningDialogue(id) {
  var cat = learningCategory('conversations'); if (!cat) return;
  var convo = null;
  (cat.conversations || []).forEach(function (c) { if (c.id === id) convo = c; });
  if (!convo) return;
  if (learningSpeaking) { stopLearningSpeech(); renderLearningHub(); return; }
  speakLearningText(convo.lines.map(function (l) { return l.who + ': ' + l.text; }).join(' '));
}
function speakLearningLessonDialogue(stageId, lessonId) {
  var lesson = learningLesson(stageId, lessonId); if (!lesson || !lesson.dialogue) return;
  if (learningSpeaking) { stopLearningSpeech(); renderLearningHub(); return; }
  speakLearningText((lesson.dialogue.lines || []).map(function (l) { return l.who + ': ' + l.text; }).join(' '));
}
function speakLearningStory(stageId, lessonId) {
  var lesson = learningLesson(stageId, lessonId); if (!lesson || !lesson.story) return;
  if (learningSpeaking) { stopLearningSpeech(); renderLearningHub(); return; }
  speakLearningText(lesson.story.text || '');
}
/* The shared Listen core: native TTS plugin first, WebView engine
   second, plain toast last. Both conversation and lesson dialogues
   speak through it, so the fallback order is pinned in one place. */
function speakLearningText(text) {
  /* 1. Native TTS plugin first — the phone's own engine. */
  var tts = getLearningTtsPlugin();
  if (tts) {
    var session = learningTtsSession;
    var settled = false;
    var onNativeDone = function () {
      if (settled || session !== learningTtsSession) return;
      settled = true;
      learningSpeaking = false;
      renderLearningHub();
    };
    var onNativeFail = function () {
      if (settled || session !== learningTtsSession) return;
      settled = true;
      learningSpeaking = false;
      /* Plugin could not speak (not implemented on this build, or
         the language is missing) — fall through to the WebView. */
      speakLearningViaWebView(text);
    };
    learningSpeaking = true;
    renderLearningHub();
    try {
      var p = tts.speak({ text: text, lang: 'en-US', rate: 1 });
      if (p && typeof p.then === 'function') p.then(onNativeDone, onNativeFail);
      /* No promise to wait on: the Stop button stays up; tapping it
         (or closing the hub) stops the speech. */
    } catch (e) {
      onNativeFail();
    }
    return;
  }
  /* 2. WebView engine, then the plain toast. */
  speakLearningViaWebView(text);
}
function speakLearningViaWebView(text) {
  /* No speech engine on this device (or in the harness) — the
     transcript below is the lesson; say so plainly, never crash. */
  if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.speechSynthesis.speak !== 'function' || typeof SpeechSynthesisUtterance === 'undefined') {
    toast('Audio is not available on this device — read the transcript below.');
    return;
  }
  var synth = window.speechSynthesis;
  var start = function () {
    var voices = [];
    try { voices = synth.getVoices ? synth.getVoices() : []; } catch (e) { voices = []; }
    if (!voices.length) {
      toast('Audio is not available on this device — read the transcript below.');
      return;
    }
    var voice = null;
    for (var i = 0; i < voices.length; i++) {
      var lang = String((voices[i] && voices[i].lang) || '').toLowerCase();
      if (lang.indexOf('en') === 0) { voice = voices[i]; break; }
    }
    if (!voice) voice = voices[0];
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.voice = voice;
      u.onend = function () { learningSpeaking = false; renderLearningHub(); };
      u.onerror = function () { learningSpeaking = false; };
      learningSpeaking = true;
      synth.speak(u);
      renderLearningHub();
    } catch (e) {
      learningSpeaking = false;
      toast('Audio is not available on this device.');
    }
  };
  /* Voices load asynchronously in a WebView — what looks like "no
     voices" at first may just be slow loading. Wait for the
     voiceschanged event (or a short timeout), then decide. */
  var voicesNow = [];
  try { voicesNow = synth.getVoices ? synth.getVoices() : []; } catch (e) { voicesNow = []; }
  if (voicesNow.length) { start(); return; }
  var done = false;
  var timer = setTimeout(function () { if (!done) { done = true; start(); } }, learningTtsVoicesWaitMs());
  var onVoices = function () { if (done) return; done = true; clearTimeout(timer); start(); };
  try {
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', onVoices);
    else synth.onvoiceschanged = onVoices;
  } catch (e) { /* the timeout still fires */ }
}

/* ---------- LEARNING PRACTICE ENGINE UI ---------- */
var practiceItemsCache = null;
var practiceItemLookup = null; /* term+meaning -> item, for list bookmark buttons */
var practiceSession = null; /* {mode,queue,index,flipped,quiz,answers,score} */
function practiceEngine() { return (typeof window !== 'undefined' && window.KsriLearningPractice) || null; }
function practiceItems() {
  var P = practiceEngine(); if (!P) return [];
  if (!practiceItemsCache) {
    practiceItemsCache = P.buildItems({ content: learningContent(), course: learningCourse(), extras: learningUpdates() });
    practiceItemLookup = {};
    practiceItemsCache.forEach(function (x) { practiceItemLookup[x.term + '\u0000' + x.meaning] = x; });
  }
  return practiceItemsCache;
}
function practiceItemForEntry(e) {
  practiceItems();
  return (practiceItemLookup && practiceItemLookup[e.title + '\u0000' + e.meaning]) || null;
}
function practiceState() { var P = practiceEngine(); return P ? P.loadState() : null; }
function savePracticeState(st) { var P = practiceEngine(); if (P && st) P.saveState(st); }
function practiceItemById(id) { return practiceItems().find(function (x) { return x.id === id; }) || null; }
function practiceBookmarkButton(item, st) {
  if (!item) return '';
  var P = practiceEngine(); if (!st) st = practiceState();
  var on = P && st && P.isBookmarked(st, item.id);
  return '<button class="btn-outline" style="margin:6px 0 0" onclick="togglePracticeBookmark(\'' + item.id + '\')">' + (on ? '★ Bookmarked' : '☆ Bookmark') + '</button>';
}
function togglePracticeBookmark(id) {
  var P = practiceEngine(); if (!P) return;
  var st = P.toggleBookmark(P.loadState(), id);
  P.saveState(st); renderLearningHub();
}
function openLearningPractice(mode) {
  learningView = { cat: null, convo: null, level: null, stage: null, lesson: null, practice: mode || 'home' };
  practiceSession = null;
  renderLearningHub();
}
function practiceHomeHtml(head) {
  var P = practiceEngine();
  if (!P) return head('Practice', 'Practice engine unavailable') + '<div class="learn-body"><p class="muted">Update Ksri to use practice.</p></div>';
  var items = practiceItems(); var st = P.loadState();
  var stats = P.stats(items, st); var streak = P.streakInfo(st);
  var row = function (icon, name, sub, onclick) {
    return '<div class="row" onclick="' + onclick + '"><div class="avatar">' + ic(icon) + '</div><div class="body"><div class="top"><span class="name">' + esc(name) + '</span></div><div class="sub">' + esc(sub) + '</div></div><span>›</span></div>';
  };
  return head('Practice', stats.due + ' due · ' + streak.current + '-day streak · ' + stats.bookmarked + ' bookmarked') +
    '<div class="learn-body">' +
    '<div class="learn-entry"><div class="t">' + (streak.practicedToday ? '✓ Practised today' : 'Practise today to keep your streak') + '</div>' +
    '<div class="m">Current streak: ' + streak.current + ' day(s) · Longest: ' + streak.longest + ' · Total practice days: ' + streak.totalDays + '</div>' +
    '<div class="m">' + stats.due + ' review(s) due · ' + stats.newCount + ' new item(s) · ' + items.length + ' total items</div></div>' +
    row('refresh', 'Flashcards', stats.due ? stats.due + ' due now, then new cards' : 'New cards with spaced repetition', "startPracticeFlashcards()") +
    row('check-square', 'Daily quiz', '10 mixed questions · same quiz all day', "startPracticeQuiz()") +
    row('star', 'Bookmarks', stats.bookmarked + ' saved item(s)', "openLearningPractice('bookmarks')") +
    row('search', 'Search learning', 'Search phrases, words, ladders and lessons', "openLearningPractice('search')") +
    '</div>';
}
function startPracticeFlashcards() {
  var P = practiceEngine(); if (!P) return;
  var items = practiceItems(); var st = P.loadState();
  var queue = P.dueItems(items, st, Date.now(), 20).concat(P.newItems(items, st, 20));
  var seen = {}; queue = queue.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = true; return true; }).slice(0, 20);
  practiceSession = { mode: 'flashcards', queue: queue, index: 0, flipped: false, done: 0 };
  learningView.practice = 'flashcards'; renderLearningHub();
}
function gradePracticeCard(grade) {
  var P = practiceEngine(); var sess = practiceSession; if (!P || !sess) return;
  var item = sess.queue[sess.index]; if (!item) return;
  var st = P.schedule(P.loadState(), item.id, grade);
  st = P.recordPracticeDay(st); P.saveState(st);
  sess.index++; sess.flipped = false; sess.done++;
  renderLearningHub();
}
function flipPracticeCard() { if (practiceSession) { practiceSession.flipped = true; renderLearningHub(); } }
function practiceFlashcardsHtml(head) {
  var sess = practiceSession;
  if (!sess || sess.index >= sess.queue.length) {
    return head('Flashcards', 'Session complete') + '<div class="learn-body"><div class="learn-entry"><div class="t">✓ Done</div><div class="m">You reviewed ' + (sess ? sess.done : 0) + ' card(s). Due cards will return on their spaced-repetition schedule.</div></div>' +
      '<button class="btn-primary" onclick="openLearningPractice(\'home\')">Back to Practice</button></div>';
  }
  var item = sess.queue[sess.index];
  var P = practiceEngine(); var st = P.loadState();
  return head('Flashcards', (sess.index + 1) + ' of ' + sess.queue.length + ' · ' + item.kind) +
    '<div class="learn-body"><div class="learn-entry practice-card"><div class="t">' + esc(item.term) + '</div>' +
    (sess.flipped
      ? '<div class="m">' + esc(item.meaning) + '</div>' + (item.example ? '<div class="x">“' + esc(item.example) + '”</div>' : '') +
        (item.sourceLabel ? '<div class="s">' + esc(item.sourceLabel) + '</div>' : '')
      : '<div class="m muted">Think of the meaning, then flip.</div>') +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
    '<button class="btn-outline" style="margin:0" onclick="speakLearningText(practiceSpeakText(\'' + item.id + '\'))">' + ic('volume') + ' Listen</button>' +
    practiceBookmarkButton(item) + '</div></div>' +
    (!sess.flipped
      ? '<button class="btn-primary" onclick="flipPracticeCard()">Flip card</button>'
      : '<div class="practice-grades">' +
        [['again','Again'],['hard','Hard'],['good','Good'],['easy','Easy']].map(function (g) {
          return '<button class="btn-outline" onclick="gradePracticeCard(\'' + g[0] + '\')">' + g[1] + '</button>';
        }).join('') + '</div>') +
    '</div>';
}
function practiceSpeakText(id) { var item = practiceItemById(id); return item ? (item.speakText || item.term) : ''; }
function startPracticeQuiz() {
  var P = practiceEngine(); if (!P) return;
  var quiz = P.dailyQuiz(practiceItems(), P.loadState(), P.dateKey(), 10);
  practiceSession = { mode: 'quiz', quiz: quiz, index: 0, answers: {}, score: 0 };
  learningView.practice = 'quiz'; renderLearningHub();
}
function answerPracticeQuiz(choice) {
  var P = practiceEngine(); var sess = practiceSession; if (!P || !sess) return;
  var q = sess.quiz[sess.index]; if (!q || sess.answers[sess.index] !== undefined) return;
  sess.answers[sess.index] = choice;
  if (choice === q.correctIndex) sess.score++;
  var st = P.recordPracticeDay(P.loadState()); P.saveState(st);
  renderLearningHub();
}
function nextPracticeQuiz() { if (practiceSession) { practiceSession.index++; renderLearningHub(); } }
function practiceQuizHtml(head) {
  var sess = practiceSession;
  if (!sess || sess.index >= sess.quiz.length) {
    return head('Daily quiz', 'Complete') + '<div class="learn-body"><div class="learn-entry"><div class="t">Score: ' + (sess ? sess.score : 0) + ' / ' + (sess ? sess.quiz.length : 0) + '</div>' +
      '<div class="m">Come back tomorrow for a new mixed quiz. Today’s questions stay the same if you reopen it.</div></div>' +
      '<button class="btn-primary" onclick="openLearningPractice(\'home\')">Back to Practice</button></div>';
  }
  var q = sess.quiz[sess.index]; var answered = sess.answers[sess.index];
  return head('Daily quiz', 'Question ' + (sess.index + 1) + ' of ' + sess.quiz.length + ' · Score ' + sess.score) +
    '<div class="learn-body"><div class="learn-entry"><div class="t">' + esc(q.prompt) + '</div></div>' +
    q.options.map(function (opt, i) {
      var cls = 'menu-item';
      var mark = '';
      if (answered !== undefined && i === q.correctIndex) { cls += ' quiz-correct'; mark = ' ✓'; }
      if (answered === i && i !== q.correctIndex) { cls += ' quiz-wrong'; mark = ' ✗'; }
      return '<button class="' + cls + '" onclick="answerPracticeQuiz(' + i + ')">' + esc(opt) + mark + '</button>';
    }).join('') +
    (answered !== undefined
      ? '<div class="learn-entry"><div class="m">' + (answered === q.correctIndex ? '✓ Correct. ' : '✗ Not quite. ') + esc(q.explanation || '') + '</div></div>' +
        '<button class="btn-primary" onclick="nextPracticeQuiz()">' + (sess.index + 1 >= sess.quiz.length ? 'See score' : 'Next question') + '</button>'
      : '') +
    '</div>';
}
function practiceItemHtml(item, st) {
  return '<div class="learn-entry"><div class="t">' + esc(item.term) + ' <span class="muted tiny">' + esc(item.kind) + '</span></div>' +
    '<div class="m">' + esc(item.meaning) + '</div>' + (item.example ? '<div class="x">“' + esc(item.example) + '”</div>' : '') +
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-outline" style="margin:6px 0 0" onclick="speakLearningText(practiceSpeakText(\'' + item.id + '\'))">' + ic('volume') + ' Listen</button>' +
    practiceBookmarkButton(item, st) + '</div></div>';
}
function practiceBookmarksHtml(head) {
  var P = practiceEngine(); var st = P ? P.loadState() : null; var items = P ? P.listBookmarks(st, practiceItems()) : [];
  return head('Bookmarks', items.length + ' saved item(s)') + '<div class="learn-body">' +
    (items.length ? items.map(function (x) { return practiceItemHtml(x, st); }).join('') : '<p class="muted">No bookmarks yet — tap ☆ Bookmark on a flashcard or search result.</p>') + '</div>';
}
var practiceSearchQuery = '';
function onPracticeSearchInput(v) { practiceSearchQuery = v || ''; renderLearningHub(); var i = $('practice-search'); if (i) { i.focus(); if (i.setSelectionRange) i.setSelectionRange(i.value.length, i.value.length); } }
function practiceSearchHtml(head) {
  var P = practiceEngine();
  var results = P && practiceSearchQuery.trim() ? P.search(practiceItems(), practiceSearchQuery, 30) : [];
  var st = P ? P.loadState() : null;
  return head('Search learning', practiceItems().length + ' items') + '<div class="learn-body">' +
    '<input id="practice-search" type="text" placeholder="Search phrases, words, ladders…" value="' + esc(practiceSearchQuery) + '" oninput="onPracticeSearchInput(this.value)">' +
    (practiceSearchQuery.trim()
      ? (results.length ? results.map(function (x) { return practiceItemHtml(x, st); }).join('') : '<p class="muted" style="margin-top:12px">No matches.</p>')
      : '<p class="muted" style="margin-top:12px">Try a word, phrase, meaning or example.</p>') +
    '</div>';
}
function renderLearningPractice(head) {
  var mode = learningView.practice;
  if (mode === 'flashcards') return practiceFlashcardsHtml(head);
  if (mode === 'quiz') return practiceQuizHtml(head);
  if (mode === 'bookmarks') return practiceBookmarksHtml(head);
  if (mode === 'search') return practiceSearchHtml(head);
  return practiceHomeHtml(head);
}

function renderLearningHub() {
  var el = $('learning-screen'); if (!el) return;
  var head = function (title, sub, extra) {
    return '<header class="learn-head"><button class="icon-btn" onclick="learningBack()">' + ic('back') + '</button>' +
      '<div class="learn-head-info"><b>' + esc(title) + '</b>' + (sub ? '<span class="muted small">' + esc(sub) + '</span>' : '') + '</div>' + (extra || '') + '</header>';
  };
  var row = function (icon, name, sub, onclick) {
    return '<div class="row" onclick="' + onclick + '"><div class="avatar">' + ic(icon) + '</div>' +
      '<div class="body"><div class="top"><span class="name">' + esc(name) + '</span></div>' +
      '<div class="sub">' + esc(sub) + '</div></div><span>›</span></div>';
  };
  if (learningView.practice) { el.innerHTML = renderLearningPractice(head); return; }
  var cat = learningView.cat ? learningCategory(learningView.cat) : null;
  var stage = learningView.stage ? learningStage(learningView.stage) : null;
  if (learningView.lesson && stage) {
    var lesson = learningLesson(learningView.stage, learningView.lesson);
    if (!lesson) { learningView.lesson = null; renderLearningHub(); return; }
    var done = !!learningProgress()[lesson.id];
    var doneBtn = '<button class="btn-outline" style="margin:0" onclick="toggleLearningLessonDone(\'' + stage.id + '\',\'' + lesson.id + '\')">' + (done ? '✓ Completed — tap to undo' : 'Mark complete') + '</button>';
    var dlg = lesson.dialogue || { lines: [] };
    var story = lesson.story || null;
    var storyHtml = story ? '<div class="micro-label">Story — ' + esc(story.title || 'The story') + '</div>' +
      '<div class="learn-entry"><div class="m" style="line-height:1.6">' + esc(story.text) + '</div>' +
      '<div class="s">Reference: ' + esc(story.reference || '') + '</div></div>' +
      '<div style="margin:2px 0 10px"><button class="btn-outline" style="margin:0" onclick="speakLearningStory(\'' + stage.id + '\',\'' + lesson.id + '\')">' + ic('volume') + ' ' + (learningSpeaking ? 'Stop' : 'Listen') + '</button></div>' : '';
    var dlgHtml = story ? '' : '<div class="micro-label">Practice dialogue — ' + esc(dlg.title || 'Practice') + '</div>' +
      (dlg.scene ? '<div class="muted small" style="margin-bottom:6px">' + esc(dlg.scene) + '</div>' : '') +
      '<div style="margin:2px 0 10px"><button class="btn-outline" style="margin:0" onclick="speakLearningLessonDialogue(\'' + stage.id + '\',\'' + lesson.id + '\')">' + ic('volume') + ' ' + (learningSpeaking ? 'Stop' : 'Listen') + '</button></div>' +
      (dlg.lines || []).map(function (l) {
        return '<div class="learn-line"><b>' + esc(l.who) + '</b><div>' + esc(l.text) + '</div></div>';
      }).join('');
    el.innerHTML = head(lesson.title, stage.title + ' · ' + (lesson.intro || ''), doneBtn) +
      '<div class="learn-body">' +
      storyHtml +
      '<div class="micro-label">Key phrases</div>' +
      (lesson.items || []).map(function (e) {
        return '<div class="learn-entry"><div class="t">' + esc(e.term) + '</div>' +
          '<div class="m">' + esc(e.meaning) + '</div>' +
          '<div class="x">“' + esc(e.example) + '”</div>' +
          (e.source ? '<div class="s">Source: ' + esc(e.source) + '</div>' : '') + '</div>';
      }).join('') +
      dlgHtml +
      (lesson.practice ? '<div class="micro-label">Speaking practice</div>' +
      '<div class="learn-entry"><div class="t">' + esc(lesson.practice.task) + '</div>' +
      (lesson.practice.tips || []).map(function (t) { return '<div class="m">• ' + esc(t) + '</div>'; }).join('') + '</div>' : '') +
      '<div class="micro-label">Takeaway</div>' +
      '<div class="learn-entry"><div class="t">' + esc(lesson.takeaway) + '</div></div>' +
      '</div>';
    return;
  }
  if (stage) {
    var prog = learningProgress();
    var stageDone = (stage.lessons || []).filter(function (l) { return prog[l.id]; }).length;
    el.innerHTML = head(stage.title, (stage.subtitle || '') + ' · ' + stageDone + ' of ' + (stage.lessons || []).length + ' complete') +
      '<div class="learn-body">' + (stage.lessons || []).map(function (l) {
        return row('book', (prog[l.id] ? '✓ ' : '') + l.title, (l.intro || ''), 'showLearningLesson(\'' + stage.id + '\',\'' + l.id + '\')');
      }).join('') + '</div>';
    return;
  }
  if (!cat) {
    var cats = learningContent().categories;
    var total = learningTotalLessons();
    var doneCount = learningProgressCount();
    var next = learningNextLesson();
    var pct = total ? Math.round(doneCount / total * 100) : 0;
    var progNow = learningProgress();
    var courseHtml = '<div class="micro-label">Practice</div>' +
      row('refresh', 'Flashcards, quiz & streak', 'Spaced repetition, daily quiz, bookmarks & search', "openLearningPractice('home')") +
      '<div class="micro-label">Your course</div>' +
      '<div class="learn-entry"><div class="t">C1 & C2 English — end to end</div>' +
      '<div class="m">' + doneCount + ' of ' + total + ' lessons complete</div>' +
      '<div class="learn-progress"><div class="learn-progress-fill" style="width:' + pct + '%"></div></div>' +
      (next
        ? '<button class="btn-outline" style="margin:10px 0 0" onclick="continueLearning()">Continue: ' + esc(next.lesson.title) + '</button>'
        : '<div class="m" style="margin-top:8px">✓ Course complete — well done!</div>') +
      '</div>' +
      learningCourse().stages.map(function (st) {
        var sd = (st.lessons || []).filter(function (l) { return progNow[l.id]; }).length;
        return row('book', st.title, (st.subtitle || '') + ' · ' + sd + ' of ' + (st.lessons || []).length + ' complete', 'showLearningStage(\'' + st.id + '\')');
      }).join('') +
      '<div class="micro-label">Browse by topic</div>' +
      '<div class="learn-entry"><div class="t">Get more content</div>' +
      '<div class="m">Fetch new English, Telugu and Hindi items from GitHub and grow the lists. Needs internet; everything already here keeps working offline.</div>' +
      '<button class="btn-outline" style="margin:10px 0 0" onclick="updateLearningContent()">' + ic('download') + ' ' + (learningUpdating ? 'Updating…' : 'Update') + '</button></div>';
    el.innerHTML = head('English Learning', 'Phrases, idioms, words, conversations & meeting skills') +
      '<div class="learn-body">' + courseHtml + cats.map(function (c) {
        /* Counts include fetched extras, so the lists visibly grow. */
        var count = c.kind === 'entries' ? ((c.entries || []).length + learningExtras(c.id).length) + ' items'
          : c.kind === 'ladders' ? (c.themes || []).reduce(function (n, t) { return n + (t.rows || []).length; }, 0) + ' ladders'
          : c.kind === 'conversations' ? (c.conversations || []).length + ' dialogues'
          : c.kind === 'etiquette' ? 'Do’s & don’ts'
          : ((c.levels || []).length + (learningExtras(c.id).length ? 1 : 0)) + ' levels';
        return row(c.icon || 'book', c.title, (c.blurb || '') + ' · ' + count, 'showLearningCategory(\'' + c.id + '\')');
      }).join('') + '</div>';
    return;
  }
  if (learningView.convo) {
    var convo = null;
    (cat.conversations || []).forEach(function (c) { if (c.id === learningView.convo) convo = c; });
    if (!convo) { learningView.convo = null; renderLearningHub(); return; }
    var listenBtn = '<button class="btn-outline" style="margin:0" onclick="speakLearningDialogue(\'' + convo.id + '\')">' + ic('volume') + ' ' + (learningSpeaking ? 'Stop' : 'Listen') + '</button>';
    el.innerHTML = head(convo.title, convo.scene, listenBtn) +
      '<div class="learn-body"><div class="micro-label">Transcript</div>' +
      convo.lines.map(function (l) {
        return '<div class="learn-line"><b>' + esc(l.who) + '</b><div>' + esc(l.text) + '</div></div>';
      }).join('') + '</div>';
    return;
  }
  if (learningView.level) {
    var level = null;
    (cat.levels || []).forEach(function (l) { if (l.id === learningView.level) level = l; });
    /* Fetched practice words: a synthetic level after the five
       teaching levels, same entry shape and markup. */
    if (!level && learningView.level === cat.id + '-more-practice' && learningExtras(cat.id).length) {
      level = { title: 'More Practice — New Words', stage: 'Updates', subtitle: 'Fetched with the Update button.', entries: learningExtras(cat.id) };
    }
    if (!level) { learningView.level = null; renderLearningHub(); return; }
    el.innerHTML = head(level.title, level.stage + ' · ' + (level.subtitle || '')) +
      '<div class="learn-body">' + (level.entries || []).map(function (e) {
        return '<div class="learn-entry"><div class="learn-letter">' + esc(e.letter) + '</div>' +
          '<div class="t">' + esc(e.name) + ' · ' + esc(e.roman) + '</div>' +
          '<div class="m">' + esc(e.hint) + '</div>' +
          '<div class="x">' + esc(e.example) + '</div></div>';
      }).join('') + '</div>';
    return;
  }
  if (cat.kind === 'entries') {
    var practiceSt = practiceState();
    var entryHtml = function (e) {
      var pItem = practiceItemForEntry(e);
      return '<div class="learn-entry"><div class="t">' + esc(e.title) + '</div>' +
        '<div class="m">' + esc(e.meaning) + '</div>' +
        '<div class="x">“' + esc(e.example) + '”</div>' +
        (e.source ? '<div class="s">Source: ' + esc(e.source) + '</div>' : '') +
        (pItem ? practiceBookmarkButton(pItem, practiceSt) : '') + '</div>';
    };
    /* Bundled entries first, untouched and in order; fetched
       extras follow under their own label. */
    var extras = learningExtras(cat.id);
    el.innerHTML = head(cat.title, cat.blurb, learningUpdateBtn()) +
      '<div class="learn-body">' + (cat.entries || []).map(entryHtml).join('') +
      (extras.length ? '<div class="micro-label">New from updates</div>' + extras.map(entryHtml).join('') : '') +
      '</div>';
    return;
  }
  if (cat.kind === 'conversations') {
    el.innerHTML = head(cat.title, cat.blurb) +
      '<div class="learn-body">' + (cat.conversations || []).map(function (cv) {
        return row('users', cv.title, cv.scene + ' · ' + (cv.lines || []).length + ' lines', 'showLearningConversation(\'' + cv.id + '\')');
      }).join('') + '</div>';
    return;
  }
  if (cat.kind === 'etiquette') {
    el.innerHTML = head(cat.title, cat.blurb) +
      '<div class="learn-body"><div class="micro-label">Do</div>' +
      (cat.dos || []).map(function (d) {
        return '<div class="learn-entry"><div class="t">✓ ' + esc(d) + '</div></div>';
      }).join('') +
      '<div class="micro-label">Don’t</div>' +
      (cat.donts || []).map(function (d) {
        return '<div class="learn-entry"><div class="t" style="color:var(--danger)">✗ ' + esc(d) + '</div></div>';
      }).join('') + '</div>';
    return;
  }
  if (cat.kind === 'ladders') {
    /* 515 ladders on one scrolling screen, grouped under theme
       headers. Each row is level-labelled chips (A1 Basic through
       C2 Sophisticated, the screenshot's colours) joined by
       arrows; the chips wrap, so long words never break the
       layout. Rows carry content-visibility in styles.css, so
       off-screen rows skip rendering and scrolling stays smooth
       without pagination — every row is reachable by scrolling. */
    var ladderLevels = ['A1', 'B1', 'B2', 'C1', 'C2'];
    var ladderNames = ['Basic', 'Better', 'Strong', 'Advanced', 'Sophisticated'];
    var legend = '<div class="ladder-legend">' + ladderLevels.map(function (lv, i) {
      return (i ? '<span class="ladder-arrow">→</span>' : '') +
        '<span class="ladder-word ladder-' + lv.toLowerCase() + '"><i>' + lv + '</i>' + ladderNames[i] + '</span>';
    }).join('') + '</div>';
    el.innerHTML = head(cat.title, cat.blurb) +
      '<div class="learn-body">' + legend + (cat.themes || []).map(function (th) {
        return '<div class="micro-label">' + esc(th.title) + ' · ' + (th.rows || []).length + ' ladders</div>' +
          (th.rows || []).map(function (r) {
            return '<div class="ladder-row">' + r.map(function (w, i) {
              return (i ? '<span class="ladder-arrow">→</span>' : '') +
                '<span class="ladder-word ladder-' + ladderLevels[i].toLowerCase() + '"><i>' + ladderLevels[i] + '</i>' + esc(w) + '</span>';
            }).join('') + '</div>';
          }).join('');
      }).join('') + '</div>';
    return;
  }
  if (cat.kind === 'levels') {
    var levelExtras = learningExtras(cat.id);
    el.innerHTML = head(cat.title, cat.blurb, learningUpdateBtn()) +
      '<div class="learn-body">' + (cat.levels || []).map(function (l) {
        return row('book', l.title, l.stage + ' · ' + (l.subtitle || '') + ' · ' + (l.entries || []).length + ' items', 'showLearningLevel(\'' + cat.id + '\',\'' + l.id + '\')');
      }).join('') +
      (levelExtras.length ? row('download', 'More Practice — New Words', 'Updates · Fetched with the Update button · ' + levelExtras.length + ' items', 'showLearningLevel(\'' + cat.id + '\',\'' + cat.id + '-more-practice\')') : '') +
      '</div>';
    return;
  }
  learningView.cat = null;
  renderLearningHub();
}
function replyToStatus(id) {
  var s = state.statuses.find(function (x) { return x.id === id; }); if (!s) return;
  var text = $('status-reply-input').value.trim(); if (!text) return;
  var body = '↪ Replied to status: ' + text;
  /* REAL MODE: the reply must reach the owner's phone — send it to
     their real DM through Firestore, like a normal message. The live
     listener echoes it back, so nothing is pushed locally. The DM is
     found by the status owner's uid (otherUid), never by display
     name: names are not unique and the local chat list may not even
     have a chat with that name. */
  if (s.real && firebaseReady && window.KsriFirebase && window.KsriFirebase.sendChatMessage) {
    var ownerUid = s.userId;
    if (!ownerUid) { toastError('Could not send: that status has no owner.'); return; }
    var chat = state.chats.find(function (c) { return c.real && !c.isGroup && c.otherUid === ownerUid; });
    var sendTo = function (chatId) {
      window.KsriFirebase.sendChatMessage(chatId, body, {}).then(function () {
        closeStatusViewer(); openChat(chatId);
      }).catch(function (e) {
        toastError('Could not send: ' + plainError(e));
      });
    };
    if (chat) { sendTo(chat.id); return; }
    /* No DM yet — create/open it through the existing new-chat flow
       (ensureDM + upsertRealChat, as startRealChatWith does), then
       send. */
    window.KsriFirebase.ensureDM(ownerUid).then(function (chatId) {
      var doc = { _id: chatId, participants: [myUid(), ownerUid], type: 'dm', name: '', lastMessage: '', typing: {} };
      var c = upsertRealChat(doc);
      if (c && s.user) c.name = s.user;
      save(); renderChats();
      sendTo(chatId);
    }).catch(function (e) { toastError('Could not send: ' + plainError(e)); });
    return;
  }
  /* Local-only chats: the reply lives on this phone only. */
  var chat = state.chats.find(function (c) { return c.name === s.user; });
  if (!chat) { startChatWith(s.user); chat = state.chats.find(function (c) { return c.name === s.user; }); }
  pushMessage(chat, msg('me', body, 0, { ticks: 1 }));
  save(); closeStatusViewer(); renderChats(); toast('Reply sent to ' + s.user);
}

/* ---------- CALLS ---------- */
function renderCalls() {
  $('call-list').innerHTML = state.calls.filter(function (c) { return !(c && (c.simulated || c.seeded)); }).map(function (c) {
    var icon = c.dir === 'missed' ? ic('phone-off') : c.dir === 'incoming' ? '↙' : '↗';
    var col = c.dir === 'missed' ? 'style="color:var(--danger)"' : '';
    return '<div class="row" onclick="startCall(\'' + esc(c.name).replace(/'/g, "\\'") + '\',\'' + c.type + '\')">' +
      avatarHtml(c.color, c.name, photoForUid(c.otherUid), '') +
      '<div class="body"><div class="top"><span class="name" ' + col + '>' + icon + ' ' + esc(c.name) + '</span></div>' +
      '<div class="sub">' + todayLabel(c.time) + ' ' + nowTime(c.time) + ' · ' + esc(c.duration) + ' · ' + c.type + '</div></div>' +
      '<button class="icon-btn" style="color:var(--green)">' + (c.type === 'video' ? ic('video') : ic('phone')) + '</button></div>';
  }).join('') || '<p class="muted center" style="padding:20px">No calls yet</p>';
}
/* ---------- RINGTONES (Web Audio, no sound file) ----------
   There was NO ringtone code at all — no Audio, no Web Audio, no
   vibrate, no sound asset — so calls were silent on both sides. The
   sound is generated with the Web Audio API (two-tone oscillators
   with a gain envelope, so there are no clicks), because a binary
   sound asset cannot be pushed to this repo. One ring at a time:
   startRingtone always stops whatever is playing first. */
var ringtoneCtx = null;      /* lazily-created AudioContext */
var ringtoneOscs = [];       /* oscillators of the current burst */
var ringtoneTimers = [];     /* pattern timeouts (cleared on stop) */
var ringtoneKind = null;     /* 'incoming' | 'ringback' | null */
var incomingRingTimeout = null; /* 45s unanswered-incoming timer */
function ringtoneOn() { return !state.settings || state.settings.ringtone !== false; }
/* Test override, same pattern as KSRI_AUTH_WAIT_MS: the harnesses
   shorten the 45s unanswered-incoming wait to a few ms. */
function incomingRingTimeoutMs() {
  return (typeof window !== 'undefined' && window.KSRI_INCOMING_RING_TIMEOUT_MS) || 45000;
}
/* The two patterns are deliberately different, so the ear knows
   which side is ringing: incoming is the classic double-ring
   (two tones, 0.4s on / 0.4s off / 0.4s on / 2s off) plus
   vibration; ringback is a single 440 Hz tone, 1s on / 2s off. */
function ringtonePattern(kind) {
  if (kind === 'ringback') return { freqs: [440], on: 1000, off: 2000, vibrate: null };
  return { freqs: [880, 1320], on: 400, off: 400, on2: 400, gap: 2000, vibrate: [400, 400, 400, 2000] };
}
/* Create (or wake) the shared AudioContext. An incoming call arrives
   with no user gesture, so a fresh context may start suspended —
   attempt resume() and proceed regardless; if sound is unavailable,
   vibration still works. Never throws. */
function primeAudio() {
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ringtoneCtx) ringtoneCtx = new AC();
    if (ringtoneCtx.state === 'suspended' && ringtoneCtx.resume) {
      var p = ringtoneCtx.resume();
      if (p && p.catch) p.catch(function () { /* ignore */ });
    }
    return ringtoneCtx;
  } catch (e) { return null; }
}
/* One tone burst: all frequencies at once, faded in and out so the
   start/stop never clicks. Oscillators stop themselves when the
   burst ends; stopRingtone stops them immediately. */
function ringtoneBurst(actx, freqs, ms) {
  var t0 = 0;
  var gain = null;
  try {
    t0 = actx.currentTime || 0;
    gain = actx.createGain();
    var g = gain.gain;
    var dur = ms / 1000;
    if (g.setValueAtTime) g.setValueAtTime(0, t0);
    if (g.linearRampToValueAtTime) g.linearRampToValueAtTime(0.12, t0 + 0.03);
    if (g.setValueAtTime) g.setValueAtTime(0.12, Math.max(t0 + 0.03, t0 + dur - 0.05));
    if (g.linearRampToValueAtTime) g.linearRampToValueAtTime(0, t0 + dur);
    if (gain.connect) gain.connect(actx.destination);
  } catch (e) { return; }
  freqs.forEach(function (f) {
    try {
      var o = actx.createOscillator();
      o.type = 'sine';
      if (o.frequency) o.frequency.value = f;
      if (o.connect) o.connect(gain);
      if (o.start) o.start();
      ringtoneOscs.push(o);
      ringtoneTimers.push(setTimeout(function () { try { if (o.stop) o.stop(); } catch (e) {} }, ms + 50));
    } catch (e) { /* ignore */ }
  });
}
/* One pattern cycle, then schedule the next: incoming is
   burst-pause-burst-long pause; ringback is burst-long pause. The
   vibration pattern re-fires each cycle so it keeps buzzing while
   the phone rings. */
function ringtoneTick() {
  if (!ringtoneKind) return;
  var pat = ringtonePattern(ringtoneKind);
  if (ringtoneCtx) ringtoneBurst(ringtoneCtx, pat.freqs, pat.on);
  if (pat.vibrate) { try { if (navigator.vibrate) navigator.vibrate(pat.vibrate); } catch (e) {} }
  var next = pat.on;
  if (pat.on2) {
    ringtoneTimers.push(setTimeout(function () {
      if (!ringtoneKind || !ringtoneCtx) return;
      ringtoneBurst(ringtoneCtx, pat.freqs, pat.on2);
    }, pat.on + pat.off));
    next = pat.on + pat.off + pat.on2 + pat.gap;
  } else {
    next = pat.on + pat.off;
  }
  ringtoneTimers.push(setTimeout(ringtoneTick, next));
}
function startRingtone(kind) {
  stopRingtone();
  if (!ringtoneOn()) return;
  ringtoneKind = kind === 'ringback' ? 'ringback' : 'incoming';
  primeAudio();
  /* Even with no audio (no AudioContext / still suspended), the ring
     "plays": vibration still works and the state is visible. */
  ringtoneTick();
}
function stopRingtone() {
  ringtoneKind = null;
  if (incomingRingTimeout) { try { clearTimeout(incomingRingTimeout); } catch (e) {} incomingRingTimeout = null; }
  ringtoneTimers.forEach(function (t) { try { clearTimeout(t); } catch (e) {} });
  ringtoneTimers = [];
  ringtoneOscs.forEach(function (o) { try { if (o.stop) o.stop(); } catch (e) {} });
  ringtoneOscs = [];
  try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {}
}
function startCallPrompt(isVideo) {
  var names = state.chats.filter(function (c) { return !c.isGroup && !c.isNotes; }).map(function (c) { return c.name; });
  var realGroups = state.chats.filter(function (c) { return c.real && c.isGroup && realGroupMembers(c).length >= 1; });
  var html = '<h3>' + (isVideo ? ic('video') + ' Video call' : ic('phone') + ' Voice call') + '</h3><p class="muted small">Pick a contact:</p>' +
    names.map(function (n) { return '<button class="menu-item" onclick="closeModal();startCall(\'' + esc(n).replace(/'/g, "\\'") + '\',\'' + (isVideo ? 'video' : 'voice') + '\')">' + esc(n) + '</button>'; }).join('') +
    (realGroups.length ? '<p class="muted small" style="margin-top:10px">Groups — real conference call:</p>' +
      realGroups.map(function (g) { return '<button class="menu-item" onclick="closeModal();startChatGroupCall(\'' + esc(g.id).replace(/'/g, "\\'") + '\',\'' + (isVideo ? 'video' : 'voice') + '\')">' + ic('users') + ' ' + esc(g.name) + '</button>'; }).join('') : '') +
    '<button class="menu-item" onclick="closeModal();startGroupCall()">' + ic('users') + ' Group call (Project Team)</button>' +
    '<button class="menu-item" onclick="closeModal();startScreenShareCallPrompt()">' + ic('screen') + ' Video call + share screen</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
/* Start a group call from the Calls tab (by chat id, so two groups
   with the same name cannot be confused). Real groups get a real
   mesh conference; anything else falls back to the simulated call. */
function startChatGroupCall(chatId, type) {
  var chat = getChat(chatId); if (!chat) return;
  if (chat.real && chat.isGroup && realGroupMembers(chat).length >= 1) { startRealGroupCall(chat, type); return; }
  startCall(chat.name, type, { group: true });
}
function startScreenShareCallPrompt() {
  if (!state.settings.screenShare) { offerEnableScreenShare(); return; }
  /* Detect BEFORE any call starts: on the installed app the WebView
     cannot capture the screen at all, so starting a call first and
     failing mid-call was the reported error. Offer the demo preview
     here instead, before the user picks anyone. */
  var support = getShareSupport();
  if (!support.supported) { offerDemoScreenShare(support.reason); return; }
  var names = state.chats.filter(function (c) { return !c.isGroup && !c.isNotes; }).map(function (c) { return c.name; });
  var html = '<h3>' + ic('screen') + ' Share screen in a call</h3><p class="muted small">Pick who to call — the call starts as video with screen sharing on.</p>' +
    names.map(function (n) { return '<button class="menu-item" onclick="closeModal();startCall(\'' + esc(n).replace(/'/g, "\\'") + '\',\'video\',{share:true})">' + esc(n) + '</button>'; }).join('') +
    '<button class="menu-item" onclick="closeModal();startGroupCall(true)">' + ic('users') + ' Group call + share screen</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function startChatCall(isVideo) {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  startCall(chat.name, isVideo ? 'video' : 'voice', { chatId: chat.id });
}
/* Group-call button in the chat header: offers a voice or video
   conference for the open group. On a 1:1 chat it just starts a
   normal voice call. */
function startChatGroupCallPrompt() {
  var chat = getChat(currentChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  if (!chat.isGroup) { startChatCall(false); return; }
  openModal('<h3>' + ic('users') + ' Group call — ' + esc(chat.name) + '</h3><p class="muted small">Real conference call with the group members:</p>' +
    '<button class="menu-item" onclick="closeModal();startChatGroupCall(\'' + esc(chat.id).replace(/'/g, "\\'") + '\',\'voice\')">' + ic('phone') + ' Voice conference</button>' +
    '<button class="menu-item" onclick="closeModal();startChatGroupCall(\'' + esc(chat.id).replace(/'/g, "\\'") + '\',\'video\')">' + ic('video') + ' Video conference</button>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>');
}
function startChatScreenShare() {
  if (!state.settings.screenShare) { offerEnableScreenShare(); return; }
  /* Same pre-call check as the prompt: never start a call that is
     about to fail on screen capture. */
  var support = getShareSupport();
  if (!support.supported) { offerDemoScreenShare(support.reason); return; }
  var chat = getChat(currentChatId); if (!chat) return;
  startCall(chat.name, 'video', { share: true, chatId: chat.id });
}
function startCall(name, type, opts) {
  opts = opts || {};
  /* Resolve by chat id when the caller knows it (the chat-header
     buttons do) — two chats can share a name, and a name lookup can
     dial the wrong one. Otherwise prefer a REAL chat with that name:
     a demo copy must never swallow a call meant for the real contact
     (that showed a fake "Calling…" screen that never connected and
     never reached the other phone). */
  var chat = (opts.chatId && getChat(opts.chatId)) ||
    state.chats.find(function (c) { return c.name === name && c.real; }) ||
    state.chats.find(function (c) { return c.name === name; });
  /* Screen share was requested but this device cannot capture the
     screen: say so BEFORE the call starts (unless this IS the demo
     preview, which never needs real capture). */
  if (opts.share && !opts.demo && !getShareSupport().supported) { offerDemoScreenShare(getShareSupport().reason); return; }
  /* REAL MODE: a 1:1 chat with a real user gets a REAL WebRTC call
     (Firestore signalling + peer-to-peer media). Groups, demo
     contacts and the Notes chat keep the simulated call screen below — the old code showed a fake "Calling…" screen with
     no media at all, which was "calling is not going". The demo
     share (opts.demo) also stays simulated — it is a preview, not a
     real call. */
  if (firebaseReady && realMode && chat && chat.real && chat.otherUid && !chat.isGroup && !opts.group && !opts.demo) {
    startRealCall(chat, type, opts);
    return;
  }
  /* A REAL 1:1 chat that cannot go real must NEVER fall through to
     the simulated screen below: it shows a "Calling…" timer that runs
     forever with no call behind it, and the other phone sees nothing
     at all. Say plainly why instead, so the problem can be fixed. */
  if (chat && chat.real && !chat.isGroup && !opts.group && !opts.demo) {
    if (!firebaseReady || !realMode) { toast('You are offline — sign in again to call.'); return; }
    if (!chat.otherUid) { toast('This chat is not linked to a contact yet — start a new chat with them from the Chats tab.'); return; }
  }
  /* REAL MODE: a real group chat with real members gets a REAL mesh
     group call (one peer connection per pair, see REAL GROUP CALLS).
     Demo groups (no real members) keep the simulated call screen. */
  if (firebaseReady && realMode && chat && chat.real && chat.isGroup && !opts.demo) {
    if (realGroupMembers(chat).length >= 1) { startRealGroupCall(chat, type); return; }
  }
  /* Remember the chat for the in-call Chat button (real calls carry
     their chatId on the call object; the simulated screen has only
     this local). */
  demoCallChatId = chat ? chat.id : null;
  demoCallName = name; demoCallType = type;
  var color = chat ? chat.color : '#BC6C4A';
  var isGroup = !!(chat && chat.isGroup) || name.indexOf('Project Team') !== -1 || opts.group;
  callSeconds = 0;
  stopScreenShare(true);
  screenShare.chatName = name; screenShare.isGroup = isGroup;
  screenShare.sharer = state.user ? state.user.name : 'You';
  var cs = $('call-screen');
  cs.innerHTML = '<button class="call-float-btn" onclick="floatCall()" title="Float call">' + ic('window') + '</button>' +
    '<div class="avatar call-avatar">' + esc(initials(name)) + '</div>' +
    '<h2 style="margin-top:14px">' + esc(name) + '</h2>' +
    '<div class="muted" style="color:#F2D3B8">' + (type === 'video' ? ic('video') + ' Video call' : ic('phone') + ' Voice call') + (isGroup ? ' · ' + ic('users') + ' Group' : '') + '</div>' +
    '<div class="call-timer" id="call-timer">Calling…</div>' +
    '<div id="share-banner" class="share-banner hidden"><span>' + ic('screen') + ' <b>You are sharing your screen</b> · <span id="share-banner-timer">00:00</span></span><button class="share-stop" onclick="stopScreenShare()">Stop sharing</button></div>' +
    '<div id="share-tile" class="share-tile hidden"></div>' +
    (isGroup ? '<div id="group-tiles" class="group-tiles tiles-5">' + groupTilesHtml(name) + '</div>' : '') +
    (type === 'video' ? '<div id="demo-video-preview" style="margin-top:20px;background:rgba(0,0,0,.35);border-radius:12px;padding:40px 60px">' + ic('camera') + ' Your video preview</div>' : '') +
    '<div class="call-controls">' +
    '<button class="call-ctrl" onclick="toggleCallMute(this)">' + ic('mic-off') + '<small>Mute</small></button>' +
    '<button class="call-ctrl" onclick="toast(\'Speaker on 🔊\')">' + ic('volume') + '<small>Speaker</small></button>' +
    '<button class="call-ctrl" onclick="toggleCallVideo(this)">' + ic('video') + '<small>Video</small></button>' +
    (type === 'video' ? '<button class="call-ctrl" onclick="flipDemoCallCamera(this)">' + ic('flip') + '<small>Flip</small></button>' : '') +
    (state.settings.screenShare ? '<button class="call-ctrl" id="share-ctrl" onclick="toggleScreenShare()">' + ic('screen') + '<small>Share</small></button>' : '') +
    (chat ? '<button class="call-ctrl" onclick="openInCallChat()">' + ic('chat') + '<small>Chat</small></button>' : '') +
    '<button class="call-ctrl end" onclick="endCall(\'' + esc(name).replace(/'/g, "\\'") + '\',\'' + type + '\')">' + ic('phone', 'ic-end') + '<small>End</small></button></div>';
  cs.classList.remove('video-on');
  cs.classList.add('ringing');
  cs.classList.remove('hidden');
  startRingtone('ringback');
  if (opts.share) { if (opts.demo) startDemoScreenShare(); else startScreenShare(); }
  /* The guard is "the demo call is still up", not "the screen is
     visible": floating hides the screen, and the ringback must
     still stop on time. */
  setTimeout(function () { var t = $('call-timer'); if (t && (callFloated || !cs.classList.contains('hidden'))) { setCallTimerText('00:00'); stopRingtone(); stopCallRinging(); } }, 1500);
  callTimerInt = setInterval(function () {
    callSeconds++;
    var m = ('0' + Math.floor(callSeconds / 60)).slice(-2), s = ('0' + (callSeconds % 60)).slice(-2);
    setCallTimerText(m + ':' + s);
  }, 1000);
}
function groupTilesHtml(name) {
  var members = ['You', 'Rahul Sharma', 'Priya Nair', 'Arjun Mehta', 'Sneha Reddy'];
  return members.map(function (m, i) {
    return '<div class="participant-tile' + (screenShare.active && m === screenShare.sharer ? ' sharing' : '') + '" id="tile-' + i + '">' +
      '<div class="avatar">' + esc(initials(m)) + '</div>' +
      '<div class="small">' + esc(m) + (screenShare.active && m === screenShare.sharer ? ' · ' + ic('screen') + ' sharing screen' : '') + '</div></div>';
  }).join('');
}
function updateGroupTiles() {
  var gt = $('group-tiles'); if (!gt) return;
  var html = groupTilesHtml(screenShare.chatName || '');
  gt.innerHTML = html;
  layoutGroupTiles(gt, (html.match(/participant-tile/g) || []).length);
}
function fmtShareTime(s) { return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2); }
function isNativeApp() {
  /* The installed Android app runs under Capacitor, which serves the
     app from https://localhost (not file://) and injects the
     window.Capacitor bridge — so isFileApp() is false on the phone
     even though it IS the installed app. Detect the bridge instead. */
  try {
    if (typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function') return !!window.Capacitor.isNativePlatform();
  } catch (e) { /* ignore */ }
  return false;
}
function getShareSupport() {
  /* Native plugin first: the installed app CAN capture the screen
     through MediaProjection (plugins/ksri-screen-share) even though
     the WebView itself has no getDisplayMedia. */
  if (nativeScreenShareAvailable()) return { supported: true, reason: '', native: true };
  /* One short, plain reason — never the raw API name alone. Android
     WebView has NO screen capture at all (MDN: getDisplayMedia is
     "No support" on WebView Android — it always fails), so on the
     installed app the reason must say that in plain words. */
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    return { supported: false, reason: isNativeApp()
      ? 'Real screen sharing is not available in this app on Android — the Android WebView cannot capture the screen.'
      : isFileApp()
        ? 'Real screen sharing is not available in this app — use a desktop browser (Chrome or Edge) for real sharing.'
        : 'Real screen sharing is not available in this browser. Use a desktop browser (Chrome or Edge) for real sharing.' };
  }
  return { supported: true, reason: '' };
}
/* ---------- NATIVE SCREEN CAPTURE (installed Android app) ----------
   The WebView has no getDisplayMedia, so the installed app captures
   the screen through the local KsriScreenShare Capacitor plugin
   (plugins/ksri-screen-share): MediaProjection consent dialog +
   mediaProjection foreground service + VirtualDisplay -> ImageReader
   JPEG frames. The JS side paints the frames onto an offscreen
   canvas and returns canvas.captureStream(12)'s track, which goes
   through the SAME replaceTrack path as the web flow. */
function getNativeScreenSharePlugin() {
  /* getCapacitorPlugin registers the native plugin with the bridge
     (cap sync generates the plugin list from package.json). On the
     web / preview there is no Capacitor, so this is null and the app
     behaves exactly as before. An older APK built before the plugin
     was added also returns null — the "unavailable" message stays. */
  if (nativeScreenSharePluginCache) return nativeScreenSharePluginCache;
  var p = getCapacitorPlugin('KsriScreenShare');
  if (p) nativeScreenSharePluginCache = p;
  return p;
}
function nativeScreenShareAvailable() {
  /* Detect via the plugin's presence, never by user-agent sniffing. */
  if (!isNativeApp()) return false;
  var p = getNativeScreenSharePlugin();
  return !!(p && p.startCapture && p.stopCapture && p.addListener);
}
/* One capture source for both call paths: native plugin on the
   installed app, getDisplayMedia on desktop browsers. Returns a
   Promise<MediaStream> whose video track is the shared screen. */
function getScreenCaptureStream() {
  if (nativeScreenShareAvailable()) return startNativeScreenCapture();
  if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
    return navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  }
  return Promise.reject(new Error('Screen capture is not available on this device.'));
}
function startNativeScreenCapture() {
  var plugin = getNativeScreenSharePlugin();
  return plugin.startCapture({ maxWidth: 640, quality: 60, fps: 12 }).then(function (res) {
    var w = (res && res.width) || 640;
    var h = (res && res.height) || 360;
    var canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    var ctx2d = canvas.getContext && canvas.getContext('2d');
    if (!ctx2d || !canvas.captureStream || typeof Image === 'undefined') {
      try { plugin.stopCapture(); } catch (e) { /* ignore */ }
      return Promise.reject(new Error('This WebView cannot make a video track from the shared screen.'));
    }
    /* Timed capture (12fps, matching the native frame rate), NOT
       captureStream(0): with 0 the track only produces a frame when
       requestFrame() is called, and requestFrame lives on the TRACK
       (CanvasCaptureMediaStreamTrack) in the spec — the old code
       called stream.requestFrame(), which current WebViews do not
       provide, so no frame was ever requested and the shared screen
       froze on its first frame (reported on the phone 2026-12-16).
       Sampling the canvas at 12fps needs no requestFrame at all;
       the requestFrame calls below are just a nudge where the
       WebView supports them. */
    var stream = canvas.captureStream(12);
    var track = stream.getVideoTracks && stream.getVideoTracks()[0];
    if (!track) {
      try { plugin.stopCapture(); } catch (e) { /* ignore */ }
      return Promise.reject(new Error('Screen sharing did not return a video track.'));
    }
    var alive = true;
    var frameHandle = null;
    var stoppedHandle = null;
    var frameSeq = 0;
    var paintedSeq = 0;
    try {
      frameHandle = plugin.addListener('screenFrame', function (ev) {
        if (!alive || !ev || !ev.data) return;
        var seq = ++frameSeq;
        var img = new Image();
        img.onload = function () {
          if (!alive) return;
          /* JPEG decodes can finish out of order; never paint an
             older frame over a newer one (visible judder backwards). */
          if (seq <= paintedSeq) return;
          paintedSeq = seq;
          try { ctx2d.drawImage(img, 0, 0, w, h); } catch (e) { /* ignore */ }
          if (track.requestFrame) { try { track.requestFrame(); } catch (e) { /* ignore */ } }
          else if (stream.requestFrame) { try { stream.requestFrame(); } catch (e) { /* ignore */ } }
        };
        img.src = 'data:image/jpeg;base64,' + ev.data;
      });
    } catch (e) { /* frames never arrive — the track stays black; stop below */ }
    try {
      stoppedHandle = plugin.addListener('captureStopped', function () {
        /* The projection ended under us (revoked from the system
           UI, service stopped): end the track the same way the
           Stop button would. */
        try { track.stop(); } catch (e) { /* ignore */ }
      });
    } catch (e) { /* ignore */ }
    /* Stopping the track (Stop button, call end, hang-up) MUST
       release the native capture: remove the listeners and stop the
       plugin, which stops the foreground service and the
       MediaProjection. The call paths stop TRACKS, not the stream,
       so this override is what releases the native side. */
    var origStop = track.stop.bind(track);
    track.stop = function () {
      if (!alive) { try { origStop(); } catch (e) { /* ignore */ } return; }
      alive = false;
      removeNativeListener(frameHandle);
      removeNativeListener(stoppedHandle);
      try { plugin.stopCapture(); } catch (e) { /* ignore */ }
      try { origStop(); } catch (e) { /* ignore */ }
    };
    return stream;
  });
}
function removeNativeListener(handle) {
  if (!handle) return;
  try {
    /* Capacitor 8 addListener returns a Promise of the handle. */
    if (handle.then) { handle.then(function (h) { if (h && h.remove) h.remove(); }).catch(function () { /* ignore */ }); }
    else if (handle.remove) { handle.remove(); }
  } catch (e) { /* ignore */ }
}
/* ---------- KEEP-ALIVE FOREGROUND SERVICE (installed Android app) ----------
   Notifications in Ksri are LOCAL only: they fire while the app
   process is alive. Backgrounding the app lets Android suspend or
   kill the process, so calls and messages stop arriving until the
   app is opened again. The local KsriKeepAlive plugin
   (plugins/ksri-keep-alive) starts a foreground service that holds
   the process at foreground priority, so the page's Firestore
   listeners, local notifications and ringtone keep working while
   backgrounded — no FCM push, no Blaze plan.
   HONEST LIMIT (also in the plugin's own comments): swiping the app
   away destroys the WebView, so the page's listeners stop; the
   service and its notification survive and tapping it reopens the
   app. The service's own native listeners watch calls and chats
   while closed, so closed-app calls, messages and missed calls
   notify without FCM push — as long as the service itself is
   alive (a force-stop or aggressive battery optimization kills
   it until the app is opened again). */
function getKeepAlivePlugin() {
  /* getCapacitorPlugin registers the native plugin with the bridge
     (cap sync generates the plugin list from package.json). On the
     web / preview there is no Capacitor, so this is null and the app
     behaves exactly as before. An older APK built before the plugin
     was added also returns null. */
  if (keepAlivePluginCache) return keepAlivePluginCache;
  var p = getCapacitorPlugin('KsriKeepAlive');
  if (p) keepAlivePluginCache = p;
  return p;
}
function keepAliveAvailable() {
  /* Detect via the plugin's presence, never by user-agent sniffing. */
  if (!isNativeApp()) return false;
  var p = getKeepAlivePlugin();
  return !!(p && p.start && p.stop);
}
function keepAliveOn() { return !state.settings || state.settings.keepAlive !== false; }
function startKeepAlive() {
  if (!keepAliveAvailable()) return Promise.resolve(false);
  /* One start per page load: enterApp runs on every sign-in /
     session restore, and the service is already up from the first
     one (the native side also no-ops on alreadyRunning). */
  if (keepAliveStarted) return Promise.resolve(true);
  var plugin = getKeepAlivePlugin();
  var r;
  try { r = plugin.start(); } catch (e) { return Promise.resolve(false); }
  return Promise.resolve(r).then(function () { keepAliveStarted = true; syncNotifPrefsToNative(); return true; }).catch(function () { return false; });
}
function stopKeepAlive() {
  keepAliveStarted = false;
  if (!keepAliveAvailable()) return;
  try { var r = getKeepAlivePlugin().stop(); if (r && r.catch) r.catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
}
/* Mirror the two notification toggles into the native service's
   SharedPreferences (see KsriKeepAlivePlugin.kt setNotifMessages /
   setNotifCalls): the service cannot read WebView localStorage, so
   without this a user who turned message or call notifications off
   would still be notified while the app is closed. Fire-and-forget
   and plugin-absent safe — the web / preview has no bridge, and an
   older APK has no such methods (guarded per method). Called from
   the toggles and when the service starts, so the native side is
   in sync even if a toggle was flipped while the service was down. */
function syncNotifPrefsToNative() {
  var p = getKeepAlivePlugin();
  if (!p) return;
  try {
    if (p.setNotifMessages) { var r1 = p.setNotifMessages({ enabled: notifMessagesOn() }); if (r1 && r1.catch) r1.catch(function () { /* ignore */ }); }
    if (p.setNotifCalls) { var r2 = p.setNotifCalls({ enabled: notifCallsOn() }); if (r2 && r2.catch) r2.catch(function () { /* ignore */ }); }
    syncChatNotifPrefsToNative();
  } catch (e) { /* ignore */ }
}
function maybeStartKeepAlive() {
  /* The Settings toggle is hidden on purpose: keep-alive is always
     on, so a saved off-setting from before the toggle was hidden
     must not stick — force it on every time the app is entered. */
  if (state.settings && state.settings.keepAlive === false) { state.settings.keepAlive = true; save(); }
  startKeepAlive();
  maybePromptSystemAccess();
}
var systemAccessPrompted = false; /* First-launch prompts, once per page load (cold start) — see maybePromptSystemAccess. */
function maybePromptSystemAccess() {
  /* First launch after install: Android cannot grant the battery
     exemption or Do Not Disturb access silently — each needs one
     user tap on a system prompt. Ask for both in one flow, battery
     first, so the user never has to hunt through Settings: the
     plugin checks each grant first and only prompts for the ones
     still missing, so an already-granted one is never re-asked and
     a denied one is only re-asked on the next cold start, never
     twice in one session. The DND prompt opens the system settings
     page (not a one-tap dialog) — that is the only way Android
     offers it. Plugin-absent safe (web / preview / older APK). */
  if (systemAccessPrompted) return;
  systemAccessPrompted = true;
  var p = getKeepAlivePlugin();
  if (!p || !p.promptSystemAccess) return;
  try { var r = p.promptSystemAccess(); if (r && r.catch) r.catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
}
/* ---------- ANDROID BACK BUTTON (installed app) ----------
   With no handler the system back button does the WebView default:
   it walks back through history and, with nothing left, finishes
   the activity — the app screen just disappears, and reopening
   reloads the page. The Capacitor App plugin hands the button to JS
   instead, so back behaves like WhatsApp:
   - a modal open -> close it;
   - a floated call -> back to the full call screen;
   - a chat open -> back to the chat list;
   - a call in progress -> ignored (ending a call by accident is
     worse than staying; End hangs up);
   - the main screen -> first press shows "Press back again to
     exit", a second press within 2s exits the app.
   No plugin (web, older APK) -> the default behaviour is
   unchanged. */
var backPressAt = 0;
function isModalOpen() { var m = $('modal'); return !!(m && !m.classList.contains('hidden')); }
function handleBackButton() {
  /* While the app lock is up, Back does nothing — it must not
     dismiss anything behind the overlay or exit into unlocked UI. */
  if (appLockIsShowing()) return;
  if (isModalOpen()) { closeModal(); return; }
  if (dupClean) { if (dupClean.tool && dupClean.tool !== 'hub') backToCleanupHub(); else closeDupCleaner(); return; }
  if (floatChatId) { closeFloatingChat(); return; }
  /* A floated call comes back to full screen first (the call keeps
     going — Back never ends it); only then is Back ignored during
     a call, as before. */
  if (callFloated) { restoreCallFloat(); return; }
  if (typeof realCall !== 'undefined' && realCall) return;
  if (typeof realGroupCall !== 'undefined' && realGroupCall) return;
  var cs = $('chat-screen');
  if (cs && !cs.classList.contains('hidden')) { closeChat(); return; }
  var now = Date.now();
  if (now - backPressAt < 2000) { backPressAt = 0; exitKsriApp(); return; }
  backPressAt = now;
  toast('Press back again to exit');
}
function exitKsriApp() {
  var plugin = getCapacitorPlugin('App');
  if (plugin && plugin.exitApp) { try { plugin.exitApp(); } catch (e) { /* ignore */ } }
}
function setupBackButton() {
  var plugin = getCapacitorPlugin('App');
  if (!plugin || !plugin.addListener) return;
  try {
    var r = plugin.addListener('backButton', function () { handleBackButton(); });
    if (r && r.catch) r.catch(function () { /* ignore */ });
  } catch (e) { /* older build without the plugin */ }
}
/* ---------- FLOATING CHAT WINDOW ----------
   A chat that floats above the app like a desktop window — the
   trending "floating window" pattern. Open it from a chat's ⋮ menu;
   drag it by its dark header, minimise it to a round bubble, close
   it to dismiss. It shows the same messages as the chat screen:
   a real chat starts the live listener while it floats (the open
   chat screen's listener pauses meanwhile and resumes when the
   window closes); a demo chat reads the same in-memory messages. */
var floatChatId = null;
var floatDrag = null;
var floatPos = { left: null, top: null };
/* Simulated (demo) calls have no realCall/realGroupCall object — the
   chat startCall() resolved is remembered here so the Chat button on
   the demo dock can open it. Set when the simulated screen is built,
   cleared when it ends. */
var demoCallChatId = null;
/* ---------- CHAT DURING A CALL ----------
   The floating window already sits ABOVE the call screen (z-index 70
   vs 60), so opening it for the current call's chat leaves the call
   screen — and its video elements — exactly where they were, playing
   underneath. Closing or minimising the window reveals the call
   again, still connected. This function never ends a call and never
   touches a media track: it only resolves the chat and opens the
   window. 1:1 -> the DM chat with the peer (chatId, or the DM found
   by peerUid for a callee whose chat arrived after the call started);
   group -> the group chat; demo -> the chat startCall resolved. */
function openInCallChat() {
  var chatId = null;
  if (realCall) {
    chatId = realCall.chatId;
    if (!chatId && realCall.peerUid) {
      var dm = state.chats.find(function (c) { return c.otherUid === realCall.peerUid; });
      if (dm) chatId = dm.id;
    }
  } else if (realGroupCall) {
    chatId = realGroupCall.chatId;
  } else {
    chatId = demoCallChatId;
  }
  if (!chatId || !getChat(chatId)) { toast('No chat for this call.'); return; }
  openFloatingChat(chatId);
}
function openFloatingChat(chatId) {
  var chat = getChat(chatId); if (!chat) return;
  floatChatId = chatId;
  $('float-title').textContent = chat.name;
  setAvatarEl($('float-avatar'), chat.color || 'var(--green-dark)', chat.name, chat.photo);
  var w = $('float-window'); w.classList.remove('hidden'); w.style.left = ''; w.style.top = ''; w.style.right = ''; w.style.bottom = '';
  floatPos.left = null; floatPos.top = null;
  $('float-bubble').classList.add('hidden');
  $('float-input').value = '';
  renderFloatMessages();
  if (chat.real && firebaseReady && window.KsriFirebase) startRealMessages(chatId);
}
function closeFloatingChat() {
  if (!floatChatId) return;
  var chat = getChat(floatChatId); var wasReal = !!(chat && chat.real);
  floatChatId = null; floatDrag = null;
  $('float-window').classList.add('hidden'); $('float-bubble').classList.add('hidden');
  /* Resume the open chat screen's live listener, if one is open. */
  if (currentChatId) { var c = getChat(currentChatId); if (c && c.real && firebaseReady && window.KsriFirebase) startRealMessages(currentChatId); }
  else if (wasReal) stopRealMessages();
}
function minimizeFloatingChat() {
  $('float-window').classList.add('hidden');
  var b = $('float-bubble'); var chat = getChat(floatChatId);
  b.textContent = chat ? (chat.name || '?').charAt(0).toUpperCase() : '?';
  b.classList.remove('hidden');
}
function restoreFloatingChat() {
  $('float-bubble').classList.add('hidden');
  $('float-window').classList.remove('hidden');
  renderFloatMessages();
}
function renderFloatMessages() {
  var chat = getChat(floatChatId); if (!chat) return;
  var box = $('float-messages'); if (!box) return;
  var html = '<div class="day-chip">' + todayLabel(Date.now()) + '</div>';
  chat.messages.forEach(function (m) { if (m._hiddenForMe) return; html += messageHtml(chat, m, false); });
  if (chat.typing) html += '<div class="typing"><i></i><i></i><i></i></div>';
  box.innerHTML = html; box.scrollTop = box.scrollHeight;
}
function sendFloatMessage() {
  var chat = getChat(floatChatId); if (!chat) return;
  if (restoredChatGuard(chat)) return;
  var input = $('float-input'); var text = (input.value || '').trim(); if (!text) return;
  if (chat.real && firebaseReady && window.KsriFirebase) {
    input.value = '';
    window.KsriFirebase.sendChatMessage(chat.id, text, {}).catch(function (e) { toastError('Could not send: ' + plainError(e)); });
    return;
  }
  var m = msg('me', text, 0, { ticks: 1 });
  pushMessage(chat, m);
  input.value = ''; save(); renderFloatMessages(); renderChats();
  setTimeout(function () { m.ticks = 2; save(); if (floatChatId === chat.id) renderFloatMessages(); }, 900);
  if (chat.isNotes) return;
  setTimeout(function () {
    chat.typing = true; save(); if (floatChatId === chat.id) renderFloatMessages();
    setTimeout(function () {
      chat.typing = false;
      var reply = CANNED[Math.floor(Math.random() * CANNED.length)];
      pushMessage(chat, msg(chat.isGroup ? (chat.members ? chat.members[0] : chat.name) : chat.id, reply, 0, { ticks: 2 }));
      save(); if (floatChatId === chat.id) renderFloatMessages(); renderChats();
    }, 1400 + Math.random() * 800);
  }, 1200 + Math.random() * 800);
}
/* Drag the window by its header (pointer events; works with touch).
   The offset is measured from the window's real position when the
   browser gives it (getBoundingClientRect), else from the last
   dragged position, else from the default corner. */
function floatDragStart(e) {
  if (!floatChatId) return;
  var w = $('float-window'); if (!w) return;
  var r = (w.getBoundingClientRect) ? w.getBoundingClientRect() : null;
  var left = r ? r.left : (floatPos.left !== null ? floatPos.left : 0);
  var top = r ? r.top : (floatPos.top !== null ? floatPos.top : 0);
  floatDrag = { dx: (e.clientX || 0) - left, dy: (e.clientY || 0) - top };
  if (e.preventDefault) e.preventDefault();
  if (document.addEventListener) { document.addEventListener('pointermove', floatDragMove); document.addEventListener('pointerup', floatDragEnd); }
}
function floatDragMove(e) {
  if (!floatDrag) return;
  var w = $('float-window'); if (!w || !w.style) return;
  var vw = (typeof window !== 'undefined' && window.innerWidth) || 480;
  var vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
  var left = Math.max(0, Math.min((e.clientX || 0) - floatDrag.dx, vw - 120));
  var top = Math.max(0, Math.min((e.clientY || 0) - floatDrag.dy, vh - 120));
  floatPos.left = left; floatPos.top = top;
  w.style.left = left + 'px'; w.style.top = top + 'px'; w.style.right = 'auto'; w.style.bottom = 'auto';
}
function floatDragEnd() {
  floatDrag = null;
  if (document.removeEventListener) { document.removeEventListener('pointermove', floatDragMove); document.removeEventListener('pointerup', floatDragEnd); }
}
/* ---------- FLOATING CALL WINDOW (in-app) + PICTURE-IN-PICTURE ----------
   A video call shrunk into a small draggable window, so the call
   keeps going while the user browses the app (or reads the
   notification shade). The float is a SEPARATE top-level element
   (#call-float, next to #float-window) — never inside #call-screen,
   whose innerHTML the call screens rebuild. Hiding the call screen
   never stops a track or ends the call: the peer connections live
   in realCall/realGroupCall, the timer intervals are global, and
   the float's video is a SECOND attachment of the same remote
   stream (muted — the audio keeps playing once, through the
   call screen's audio element). Restoring just un-hides the call
   screen; its video elements still hold their streams.
   The float sits top-right (z-index 75); the chat float is
   bottom-right (70), so the two coexist without covering each
   other. Native picture-in-picture (over other apps) is a second
   step from the float's pop-out button — see enterPipFromFloat. */
var callFloated = false;
var callFloatDrag = null;
var callFloatPos = { left: null, top: null };
var callFloatVideoStream = null;
/* Simulated calls have no realCall/realGroupCall object — the name
   and type startCall() resolved are remembered here so the float's
   End button can end the demo call (same pattern as demoCallChatId). */
var demoCallName = null;
var demoCallType = null;
/* The call timer/status text lives on the full screen (#call-timer)
   AND on the float (#call-float-timer). Every writer goes through
   this helper so the two never disagree. */
function setCallTimerText(t) {
  var el = $('call-timer'); if (el) el.textContent = t;
  var f = $('float-call-timer'); if (f) f.textContent = t;
}
function streamHasVideo(s) {
  if (!s) return false;
  try {
    if (typeof s.getVideoTracks === 'function') return s.getVideoTracks().length > 0;
    if (typeof s.getTracks === 'function') return s.getTracks().some(function (t) { return t && t.kind === 'video'; });
  } catch (e) { /* ignore */ }
  return false;
}
/* Name / colour / photo for the float header, from the live call. */
function callFloatInfo() {
  if (realCall) {
    var chat = realCall.chatId ? getChat(realCall.chatId) : null;
    return { name: realCall.peerName || 'Call', color: chat ? (chat.color || '#BC6C4A') : '#BC6C4A', photo: chat ? chat.photo : null, isVideo: realCall.type === 'video' };
  }
  if (realGroupCall) return { name: realGroupCall.groupName || 'Group call', color: '#BC6C4A', photo: null, isVideo: realGroupCall.type === 'video' };
  var dchat = demoCallChatId ? getChat(demoCallChatId) : null;
  if (demoCallName) return { name: demoCallName, color: dchat ? (dchat.color || '#BC6C4A') : '#BC6C4A', photo: dchat ? dchat.photo : null, isVideo: demoCallType === 'video' };
  return null;
}
/* The remote video stream the float should show: the 1:1 peer's, or
   the first connected group peer with video. Null for voice calls,
   demo calls, and while nobody has connected yet. */
function floatCallStream() {
  if (realCall) return streamHasVideo(realCall.remoteStream) ? realCall.remoteStream : null;
  if (realGroupCall) {
    var peers = realGroupCall.participants || [];
    for (var i = 0; i < peers.length; i++) {
      var uid = peers[i];
      if (uid === myUid()) continue;
      if ((realGroupCall.members || {})[uid] !== 'joined') continue;
      var peer = (realGroupCall.peers || {})[uid];
      if (peer && streamHasVideo(peer.remoteStream)) return peer.remoteStream;
    }
  }
  return null;
}
function floatCall() {
  if (callFloated) return;
  if (!realCall && !realGroupCall && !demoCallName && !demoCallChatId) { toast('No active call to float.'); return; }
  callFloated = true;
  var cs = $('call-screen'); if (cs) cs.classList.add('hidden');
  var f = $('call-float'); if (f) { f.classList.remove('hidden'); f.style.left = ''; f.style.top = ''; f.style.right = ''; f.style.bottom = ''; }
  callFloatPos.left = null; callFloatPos.top = null;
  syncCallFloat();
}
function restoreCallFloat() {
  if (!callFloated) return;
  hideCallFloat();
  var cs = $('call-screen'); if (cs) cs.classList.remove('hidden');
  /* The full screen's video elements still hold their streams
     (hiding never detaches them), but a re-render while floated
     may have rebuilt them — re-attach so the video is live. */
  if (realCall && realCall.remoteStream) {
    playRemoteMedia($('remote-video'), realCall.remoteStream);
    playRemoteMedia($('remote-audio'), realCall.remoteStream);
  }
  if (realGroupCall) renderGroupCallScreen();
}
function hideCallFloat() {
  callFloated = false;
  var f = $('call-float'); if (f) f.classList.add('hidden');
  var v = $('float-call-video');
  if (v) { try { v.srcObject = null; } catch (e) { /* ignore */ } }
  callFloatVideoStream = null;
  callFloatDrag = null;
}
function endCallFromFloat() {
  if (realCall) { endRealCall(); return; }
  if (realGroupCall) { endGroupCall(); return; }
  if (demoCallName) { endCall(demoCallName, demoCallType || 'voice'); return; }
  hideCallFloat();
}
/* Refresh the float from the live call: name/avatar, timer text,
   and the remote video. Called when floating, and whenever the call
   screen re-renders or a track arrives while floated. */
function syncCallFloat() {
  if (!callFloated) return;
  var info = callFloatInfo(); if (!info) return;
  var nameEl = $('call-float-name'); if (nameEl) nameEl.textContent = info.name;
  var av = $('call-float-avatar'); if (av) setAvatarEl(av, info.color, info.name, info.photo);
  var vn = $('call-float-voice-name'); if (vn) vn.textContent = info.name;
  var va = $('call-float-voice-avatar'); if (va) setAvatarEl(va, info.color, info.name, info.photo);
  var ct = $('call-timer'); var vt = $('float-call-timer');
  if (vt && ct) vt.textContent = ct.textContent;
  updateCallFloatPipBtn();
  syncCallFloatVideo();
}
function syncCallFloatVideo() {
  if (!callFloated) return;
  var v = $('float-call-video'); var voice = $('call-float-voice');
  var stream = floatCallStream();
  if (v) {
    if (stream) {
      /* A second attachment of the same stream: the float video is
         muted, so the remote audio still plays exactly once,
         through the call screen's audio element. */
      if (callFloatVideoStream !== stream) {
        callFloatVideoStream = stream;
        v.srcObject = stream;
        try { v.muted = true; } catch (e) { /* ignore */ }
        try { var p = v.play(); if (p && p.catch) p.catch(function () { /* autoplay */ }); } catch (e) { /* ignore */ }
      }
      v.classList.remove('hidden');
    } else {
      if (callFloatVideoStream !== null) { callFloatVideoStream = null; try { v.srcObject = null; } catch (e) { /* ignore */ } }
      v.classList.add('hidden');
    }
  }
  if (voice) voice.classList.toggle('hidden', !!stream);
}
/* Drag the call float by its header — the same pointer pattern as
   the chat float (getBoundingClientRect guarded: the test stub has
   no layout, so the drag falls back to the last position). */
function callFloatDragStart(e) {
  if (!callFloated) return;
  var w = $('call-float'); if (!w) return;
  var r = (w.getBoundingClientRect) ? w.getBoundingClientRect() : null;
  var left = r ? r.left : (callFloatPos.left !== null ? callFloatPos.left : 0);
  var top = r ? r.top : (callFloatPos.top !== null ? callFloatPos.top : 0);
  callFloatDrag = { dx: (e.clientX || 0) - left, dy: (e.clientY || 0) - top };
  if (e.preventDefault) e.preventDefault();
  if (document.addEventListener) { document.addEventListener('pointermove', callFloatDragMove); document.addEventListener('pointerup', callFloatDragEnd); }
}
function callFloatDragMove(e) {
  if (!callFloatDrag) return;
  var w = $('call-float'); if (!w || !w.style) return;
  var vw = (typeof window !== 'undefined' && window.innerWidth) || 480;
  var vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
  var left = Math.max(0, Math.min((e.clientX || 0) - callFloatDrag.dx, vw - 120));
  var top = Math.max(0, Math.min((e.clientY || 0) - callFloatDrag.dy, vh - 120));
  callFloatPos.left = left; callFloatPos.top = top;
  w.style.left = left + 'px'; w.style.top = top + 'px'; w.style.right = 'auto'; w.style.bottom = 'auto';
}
function callFloatDragEnd() {
  callFloatDrag = null;
  if (document.removeEventListener) { document.removeEventListener('pointermove', callFloatDragMove); document.removeEventListener('pointerup', callFloatDragEnd); }
}
/* ---------- ANDROID PICTURE-IN-PICTURE (over other apps) ----------
   The in-app float only lives inside Ksri. To keep the call visible
   over the home screen or another app, the float's pop-out button
   enters native PiP through the ksri-pip plugin: the whole activity
   shrinks to a small window (the WebView keeps running, so the call
   and its media keep going), and body.pip CSS hides everything but
   the video. Capacitor has no PiP lifecycle hook, so JS polls
   isInPip() once a second while in PiP to notice the user leaving
   it (system expand button) and restore the normal layout. If PiP
   is unavailable (web, older APK, Android < 8, or the system
   refuses) the button stays hidden or the tap falls back to the
   in-app float — never a dead end. */
var pipPluginCache = null;
var pipSupported = false;
var pipPollInt = null;
function getPipPlugin() {
  if (pipPluginCache) return pipPluginCache;
  var p = getCapacitorPlugin('KsriPip');
  if (p) pipPluginCache = p;
  return p;
}
function pipAvailable() {
  if (!isNativeApp()) return false;
  var p = getPipPlugin();
  return !!(p && p.enterPip && p.isInPip);
}
function maybeCheckPipSupport() {
  /* Presence of the plugin methods is the availability signal
     (never user-agent sniffing). The probe is async; the PiP button
     on the call float appears once it answers. An older APK without
     the plugin, or the web/preview, simply never shows it. */
  if (!pipAvailable()) return;
  var r;
  try { r = getPipPlugin().isSupported(); } catch (e) { return; }
  Promise.resolve(r).then(function (res) {
    pipSupported = !!(res && res.supported);
    updateCallFloatPipBtn();
  }).catch(function () { pipSupported = false; });
}
function updateCallFloatPipBtn() {
  var b = $('call-float-pip-btn'); if (!b || !b.classList) return;
  b.classList.toggle('hidden', !pipSupported);
}
function enterPipFromFloat() {
  if (!pipAvailable()) { toast('Picture-in-picture needs the installed app on Android 8 or later.'); return; }
  var plugin = getPipPlugin();
  var r;
  try { r = plugin.enterPip(); } catch (e) { toast('Could not float over other apps — staying in the app float.'); return; }
  Promise.resolve(r).then(function (res) {
    if (res && res.entered) {
      /* The PiP window IS the activity: hide the in-app float,
         bring the call screen back, and shrink its layout to just
         the video (body.pip CSS). The poll watches for exit. */
      hideCallFloat();
      var cs = $('call-screen'); if (cs) cs.classList.remove('hidden');
      if (document.body && document.body.classList) document.body.classList.add('pip');
      startPipPoll();
    } else {
      toast('Could not float over other apps — staying in the app float.');
    }
  }).catch(function () { toast('Could not float over other apps — staying in the app float.'); });
}
function startPipPoll() {
  stopPipPoll();
  var plugin = getPipPlugin(); if (!plugin || !plugin.isInPip) return;
  pipPollInt = setInterval(function () {
    var p = getPipPlugin(); if (!p || !p.isInPip) { stopPipPoll(); return; }
    var r;
    try { r = p.isInPip(); } catch (e) { stopPipPoll(); return; }
    Promise.resolve(r).then(function (res) {
      if (!res || !res.inPip) exitPipMode();
    }).catch(function () { stopPipPoll(); });
  }, 1000);
}
function stopPipPoll() { if (pipPollInt) { clearInterval(pipPollInt); pipPollInt = null; } }
function exitPipMode() {
  stopPipPoll();
  if (document.body && document.body.classList) document.body.classList.remove('pip');
}
function toggleKeepAlive() {
  if (!keepAliveAvailable()) { toast('Keep-alive needs the installed app — it runs as a background service on Android.'); return; }
  state.settings.keepAlive = !state.settings.keepAlive;
  save(); renderSettings();
  if (state.settings.keepAlive) { startKeepAlive(); toast('Ksri will keep listening in the background 🔋'); }
  else { stopKeepAlive(); toast('Ksri will not stay running in the background'); }
}
/* The setting is off: a 3.5s toast is too easy to miss (it looked
   exactly like "nothing happens" when Share was tapped). Show a modal
   with a button that turns sharing on instead. */
function offerEnableScreenShare() {
  openModal('<h3>' + ic('screen') + ' Screen sharing is off</h3><p>Turn it on to share your screen in calls.</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="closeModal();toggleScreenShareSetting()">Turn sharing on</button></div>');
}
function toggleScreenShare() {
  if (screenShare.active) { stopScreenShare(); return; }
  startScreenShare();
}
function startScreenShare() {
  if (!state.settings.screenShare) { offerEnableScreenShare(); return; }
  if (screenShare.active) return;
  if ($('call-screen') && $('call-screen').classList.contains('hidden')) {
    // No call in progress — start a video call with sharing on, using the open chat if any.
    var chat = getChat(currentChatId);
    if (chat) { startCall(chat.name, 'video', { share: true }); return; }
    startScreenShareCallPrompt(); return;
  }
  var support = getShareSupport();
  if (!support.supported) { offerDemoScreenShare(support.reason); return; }
  var p = getScreenCaptureStream();
  if (p && p.then) {
    p.then(function (stream) { beginRealScreenShare(stream); }).catch(function (err) {
      var cancelled = (err && err.name === 'NotAllowedError') || (err && err.message && /cancel/i.test(err.message));
      var reason = 'Screen sharing was ' + (cancelled ? 'cancelled / permission denied' : 'unavailable') + (err && err.message ? ' — ' + err.message : '') + '. You can still try the preview share below.';
      offerDemoScreenShare(reason);
    });
  } else { offerDemoScreenShare('getDisplayMedia did not return a stream on this device.'); }
}
function offerDemoScreenShare(reason) {
  /* The preview share is only a preview — a fake tile on THIS phone so
     the flow can be tried. It never sends the screen to the other
     side; the modal must say that plainly. */
  openModal('<h3>' + ic('screen') + ' Screen sharing unavailable</h3><p>' + esc(reason) + '</p>' +
    '<p class="muted small">The preview share below only shows a fake shared-screen tile on this phone. The other side does not see your screen.</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="closeModal();startDemoScreenShare()">▶ Try a preview share</button></div>');
}
function beginRealScreenShare(stream) {
  screenShare.active = true; screenShare.demo = false; screenShare.stream = stream; screenShare.seconds = 0;
  screenShare.sharer = state.user ? state.user.name : 'You';
  var tile = $('share-tile');
  if (tile) {
    tile.innerHTML = '<video id="share-video" autoplay muted playsinline></video><div class="share-label">' + ic('screen') + ' ' + esc(screenShare.sharer) + ' — sharing screen · <span id="share-timer">00:00</span></div>';
    tile.classList.remove('hidden');
    var v = $('share-video'); if (v) v.srcObject = stream;
  }
  showShareBanner();
  if (stream && stream.getVideoTracks) stream.getVideoTracks().forEach(function (tr) { tr.onended = function () { stopScreenShare(); }; });
  startShareTimer();
  updateGroupTiles();
  toast('Screen sharing started 🖥️');
}
function startDemoScreenShare() {
  if ($('call-screen') && $('call-screen').classList.contains('hidden')) {
    var chat = getChat(currentChatId);
    if (chat) { startCall(chat.name, 'video', { share: true, demo: true }); return; }
    startScreenShareCallPrompt(); return;
  }
  screenShare.active = true; screenShare.demo = true; screenShare.stream = null; screenShare.seconds = 0;
  screenShare.sharer = state.user ? state.user.name : 'You';
  var chat2 = state.chats.find(function (c) { return c.name === screenShare.chatName; });
  var lastMsgs = chat2 ? chat2.messages.filter(function (m) { return !m.deleted; }).slice(-3) : [];
  var tile = $('share-tile');
  if (tile) {
    tile.innerHTML = '<div class="share-demo-slide"><div class="share-demo-tag">SCREEN SHARE — preview</div>' +
      '<h3>' + ic('chart') + ' ' + esc(screenShare.chatName || 'Ksri') + '</h3><p class="muted small">What the other side would see — a shared screen preview.</p>' +
      (lastMsgs.length ? lastMsgs.map(function (m) { return '<div class="share-demo-line">• ' + esc(m.text || '[media]') + '</div>'; }).join('') : '<div class="share-demo-line">• Welcome to Ksri — chat, call &amp; share</div><div class="share-demo-line">• Photos, notes and plans, all in one place</div>') +
      '<div class="share-label" style="position:static;margin-top:10px">' + ic('screen') + ' ' + esc(screenShare.sharer) + ' — sharing screen · preview · <span id="share-timer">00:00</span></div></div>';
    tile.classList.remove('hidden');
  }
  showShareBanner();
  startShareTimer();
  updateGroupTiles();
  toast('Screen share preview started 🖥️');
}
function showShareBanner() {
  var b = $('share-banner'); if (b) b.classList.remove('hidden');
  var btn = $('share-ctrl'); if (btn) { btn.style.background = '#BC6C4A'; btn.innerHTML = ic('screen') + '<small>Sharing</small>'; }
}
function startShareTimer() {
  clearInterval(screenShare.timerInt);
  screenShare.timerInt = setInterval(function () {
    screenShare.seconds++;
    var t = $('share-timer'); if (t) t.textContent = fmtShareTime(screenShare.seconds);
    var b = $('share-banner-timer'); if (b) b.textContent = fmtShareTime(screenShare.seconds);
  }, 1000);
}
function stopScreenShare(silent) {
  if (!screenShare.active && !screenShare.stream) { screenShare.active = false; return; }
  if (screenShare.stream) { try { screenShare.stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (e) {} screenShare.stream = null; }
  clearInterval(screenShare.timerInt); screenShare.timerInt = null;
  screenShare.active = false; screenShare.demo = false; screenShare.seconds = 0;
  var tile = $('share-tile'); if (tile) { tile.classList.add('hidden'); tile.innerHTML = ''; }
  var b = $('share-banner'); if (b) b.classList.add('hidden');
  var btn = $('share-ctrl'); if (btn) { btn.style.background = ''; btn.innerHTML = ic('screen') + '<small>Share</small>'; }
  updateGroupTiles();
  if (!silent) toast('Screen sharing stopped');
}
function toggleCallMute(btn) { btn.style.background = btn.style.background === 'rgb(188, 108, 74)' ? '' : '#BC6C4A'; toast('Microphone ' + (btn.style.background ? 'muted 🔇' : 'unmuted')); }
function toggleCallVideo(btn) { toast('Camera toggled 🎥'); }
/* Demo calls have no real camera — the preview is a placeholder.
   Flipping just swaps which camera the simulation pretends to use. */
var demoFacing = 'user';
function flipDemoCallCamera(btn) {
  demoFacing = demoFacing === 'user' ? 'environment' : 'user';
  var pv = $('demo-video-preview');
  if (pv) pv.innerHTML = ic('camera') + (demoFacing === 'environment' ? ' Back camera preview' : ' Your video preview');
  toast(demoFacing === 'environment' ? 'Back camera 📷' : 'Front camera 🤳');
}
function endCall(name, type) {
  stopRingtone();
  /* A real call always ends through endRealCall (signalling + cleanup). */
  if (realCall) { endRealCall(); return; }
  /* A real group call ends through endGroupCall (host ends for all). */
  if (realGroupCall) { endGroupCall(); return; }
  stopScreenShare(true);
  demoCallChatId = null;
  demoCallName = null; demoCallType = null;
  hideCallFloat();
  exitPipMode();
  clearInterval(callTimerInt);
  $('call-screen').classList.add('hidden'); $('call-screen').innerHTML = '';
  var dur = ('0' + Math.floor(callSeconds / 60)).slice(-2) + ':' + ('0' + (callSeconds % 60)).slice(-2);
  var chat = state.chats.find(function (c) { return c.name === name; });
  state.calls.unshift({ id: uid(), name: name, color: chat ? chat.color : '#BC6C4A', otherUid: chat ? chat.otherUid : null, type: type, dir: 'outgoing', time: Date.now(), duration: callSeconds > 2 ? dur : 'Missed' });
  save(); renderCalls();
  toast('Call ended · ' + dur);
}
/* ---------- REAL 1:1 CALLS (WebRTC over Firestore signalling) ----------
   The media is peer-to-peer: RTCPeerConnection + Google's public STUN
   servers. Firestore only carries the invite (offer/answer in
   calls/{callId}) and ICE candidates. Real group calls use the same
   machinery in a mesh (see REAL GROUP CALLS below); demo groups stay
   simulated. */
function realCallSupported() { return typeof RTCPeerConnection !== 'undefined'; }
/* Own TURN relay (Metered, free 20 GB/month) — the public relays
   are dead from this phone (in-app test 2026-11-29: direct OK, both
   relays failed), so calls need your own relay. Config lives in
   turn-config.js: { app, apiKey }. Empty config = disabled. */
var meteredIceServers = null;
var meteredTurnFetched = false;
function meteredTurnConfig() {
  var cfg = (typeof window !== 'undefined' && window.KSRI_METERED_TURN) || {};
  /* Configured when either path is filled in: the apiKey fetch, or
     the static username + password. */
  if ((cfg.app && cfg.apiKey) || (cfg.username && cfg.password)) return cfg;
  return null;
}
/* Static ICE servers from the credential's username + password
   (Dashboard -> TURN Server -> Credentials). These are long-lived,
   so they work even without the apiKey fetch. */
function meteredTurnStaticServers() {
  var cfg = (typeof window !== 'undefined' && window.KSRI_METERED_TURN) || {};
  if (!cfg.username || !cfg.password) return [];
  return [
    { urls: 'turn:global.relay.metered.ca:80', username: cfg.username, credential: cfg.password },
    { urls: 'turn:global.relay.metered.ca:443', username: cfg.username, credential: cfg.password },
    { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: cfg.username, credential: cfg.password },
    { urls: 'turns:global.relay.metered.ca:443', username: cfg.username, credential: cfg.password }
  ];
}
/* Fetch fresh TURN credentials from Metered's REST API. The
   credentials are time-limited, so they are fetched on app start
   (maybeFetchMeteredTurn) and again before a connection test, and
   cached for the session. A failed or slow fetch resolves null and
   the app carries on with STUN + static Metered entries. */
function fetchMeteredIceServers() {
  var cfg = meteredTurnConfig();
  if (!cfg || !cfg.app || !cfg.apiKey || typeof fetch === 'undefined') return Promise.resolve(null);
  var url = 'https://' + cfg.app + '.metered.live/api/v1/turn/credentials?apiKey=' + encodeURIComponent(cfg.apiKey);
  var timeout = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 8000); });
  var req;
  try {
    req = fetch(url).then(function (r) {
      if (!r || !r.ok) return null;
      return r.json();
    }).then(function (data) {
      var list = Array.isArray(data) ? data : [];
      var out = [];
      list.forEach(function (s) {
        if (!s || !s.urls) return;
        var urls = Array.isArray(s.urls) ? s.urls : [s.urls];
        urls.forEach(function (u) { out.push({ urls: u, username: s.username, credential: s.credential }); });
      });
      return out.length ? out : null;
    }).catch(function () { return null; });
  } catch (e) { return Promise.resolve(null); }
  req.then(function (servers) { if (servers) meteredIceServers = servers; });
  return Promise.race([req, timeout]);
}
function maybeFetchMeteredTurn() {
  if (meteredTurnFetched) return;
  meteredTurnFetched = true;
  fetchMeteredIceServers();
}
/* The ICE servers in one place, so real calls and the connection
   test below always use the same relays. */
function iceServerGroups() {
  return {
    stun: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ],
    metered: (meteredIceServers || []).concat(meteredTurnStaticServers())
  };
}
function newPeerConnection() {
  if (!realCallSupported()) return null;
  /* Google STUN finds the direct path; the user's Metered TURN relay
     carries media when carrier NAT blocks direct connection. Dead
     public relays are intentionally not listed. */
  var g = iceServerGroups();
  /* Your own relay first (when configured) — it is the one that
     works; STUN is the direct path. */
  return new RTCPeerConnection({ iceServers: g.stun.concat(g.metered) });
}

/* ---------- CALL CONNECTION TEST ----------
   "Call could not connect" within seconds means the phones never
   found a path to each other — but from the outside nobody can tell
   whether the direct STUN path or the Metered relay
   is the broken one. This test gathers ICE candidates on THIS phone
   with each relay in turn and reports plainly which paths work, so
   the fix (a working relay of your own, or a network problem) is
   decided by evidence from the real device, not guessing. */
function classifyIceCandidate(cand) {
  var s = (cand && (cand.candidate || cand)) || '';
  if (s.indexOf(' typ relay ') !== -1) return 'relay';
  if (s.indexOf(' typ srflx ') !== -1) return 'srflx';
  if (s.indexOf(' typ host ') !== -1) return 'host';
  return 'other';
}
function gatherIceOnce(iceServers, timeoutMs) {
  return new Promise(function (resolve) {
    var found = { host: false, srflx: false, relay: false, count: 0 };
    var done = false;
    var pc = null;
    var finish = function () {
      if (done) return; done = true;
      try { if (pc) pc.close(); } catch (e) { /* ignore */ }
      resolve(found);
    };
    try {
      pc = new RTCPeerConnection({ iceServers: iceServers });
    } catch (e) { resolve(found); return; }
    pc.onicecandidate = function (e) {
      if (!e || !e.candidate) { finish(); return; }
      var t = classifyIceCandidate(e.candidate);
      if (t !== 'other') found[t] = true;
      found.count++;
    };
    try { pc.createDataChannel('ksri-diag'); } catch (e) { /* ignore */ }
    pc.createOffer().then(function (offer) { return pc.setLocalDescription(offer); }).catch(function () { finish(); });
    setTimeout(finish, timeoutMs || 8000);
  });
}
function runIceDiagnostics() {
  if (!realCallSupported()) {
    toast('Calling is not supported in this WebView — use the installed app.');
    return Promise.resolve(null);
  }
  toast('Testing call connection…');
  /* Fetch fresh Metered credentials first (if configured) so the
     test reflects the relay list a call would actually use. */
  return fetchMeteredIceServers().then(function () {
    var groups = iceServerGroups();
    return gatherIceOnce(groups.stun, 8000).then(function (stunRes) {
      var res = { host: stunRes.host, direct: stunRes.srflx, metered: false, meteredConfigured: !!meteredTurnConfig() };
      if (!res.meteredConfigured) { showIceDiagnostics(res); return res; }
      return gatherIceOnce(groups.stun.concat(groups.metered), 8000).then(function (mtRes) {
        res.metered = mtRes.relay;
        showIceDiagnostics(res);
        return res;
      });
    });
  });
}
function showIceDiagnostics(res) {
  var line = function (ok, label, detail) {
    return '<div style="margin:6px 0"><span style="color:' + (ok ? 'var(--green)' : 'var(--danger)') + '">' + ic(ok ? 'check' : 'x-circle') + '</span> <b>' + label + '</b><br><span style="opacity:.75">' + detail + '</span></div>';
  };
  var verdict;
  if (res.metered) {
    verdict = 'A relay works, so calls should be able to connect. If a call still fails, the other phone may be closed, or its own connection is the problem — run this test on that phone too.';
  } else if (res.direct) {
    verdict = 'Direct connection works, but the Metered relay does not. Calls can only connect when both phones can reach each other directly — on mobile data they usually cannot.';
  } else {
    verdict = 'This phone cannot reach any call server — not even the direct path. Check the internet connection and try again. If the internet works for everything else, the call servers may be blocked on this network.';
  }
  openModal('<h3>Call connection test</h3>' +
    line(res.host, 'This phone', res.host ? 'Found its own network address.' : 'Could not even find its own network address.') +
    line(res.direct, 'Direct path', res.direct ? 'This phone can be reached directly (works on the same Wi-Fi, rarely on mobile data).' : 'No direct path — the phones cannot reach each other without a relay.') + + +
    (res.meteredConfigured
      ? line(res.metered, 'Own relay (Metered)', res.metered ? 'Working — calls can go through your own relay.' : 'Not working — Metered gave no relay address. Check the app name and API key in turn-config.js.')
      : '<div style="margin:6px 0">' + ic('minus') + ' <b>Own relay (Metered)</b><br><span style="opacity:.75">Not set up yet — add your Metered app name + API key in turn-config.js.</span></div>') +
    '<p style="margin-top:10px">' + verdict + '</p>' +
    '<div class="modal-actions"><button class="btn-primary" onclick="closeModal()">Done</button></div>');
}
function startRealCall(chat, type, opts) {
  opts = opts || {};
  if (!realCallSupported()) {
    toastError('Calling is not supported in this WebView — use the installed app.');
    return;
  }
  if (realCall) { toast('You are already in a call'); return; }
  var peerUid = chat.otherUid, peerName = chat.name;
  /* Get the microphone/camera FIRST: if permission is denied the call
     must not start at all — showing "Calling…" with no media was the
     old failure. */
  requestMedia(type === 'video' ? 'both' : 'audio').then(function (stream) {
    var pc = newPeerConnection();
    if (!pc) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      toastError('Calling is not supported in this WebView — use the installed app.');
      return;
    }
    var call = {
      callId: null, chatId: chat.id, peerUid: peerUid, peerName: peerName,
      type: type, pc: pc, localStream: stream, remoteStream: null,
      unsubs: [], seenCandidates: {}, role: 'caller',
      connected: false, mediaConnected: false, mediaTimeout: null, ringTimeout: null, ended: false, remoteEnded: false,
      /* Screen share requested with the call (e.g. "Video call +
         share screen"): start it once the call connects. */
      shareOnConnect: !!opts.share,
      sharingScreen: false, cameraTrack: null, screenStream: null
    };
    realCall = call;
    stream.getTracks().forEach(function (t) { try { pc.addTrack(t, stream); } catch (e) { /* old WebView */ } });
    wirePeerConnection(call);
    pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer).then(function () { return offer; });
    }).then(function (offer) {
      return window.KsriFirebase.createCall(peerUid, type, offer);
    }).then(function (callId) {
      call.callId = callId;
      showRealCallScreen(call, 'Calling…');
      startRingtone('ringback');
      /* Ringing only: the media timeout starts when the other side
         answers (see onRealCallDoc) — starting it here killed
         unanswered calls after 15s with a misleading error. */
      startRingTimeout(call);
      call.unsubs.push(window.KsriFirebase.listenToCall(callId, function (doc, err) {
        if (err) { endRealCall('Call failed: ' + plainError(err)); return; }
        onRealCallDoc(call, doc);
      }));
      call.unsubs.push(window.KsriFirebase.listenToIceCandidates(callId, function (docs) {
        addRemoteCandidates(call, docs);
      }));
    }).catch(function (e) {
      endRealCall('Could not start the call: ' + plainError(e));
    });
  }).catch(function (err) {
    showMediaDenied(type === 'video' ? 'both' : 'audio', err && err.message ? err.message : 'Microphone/camera unavailable.');
  });
}
/* ---------- MEDIA CONNECTION (is the call actually carrying media?) ----------
   Signalling-connected is NOT media-connected: the Firestore answer
   arriving only means the other side picked up. If ICE never connects
   (dead NAT path, relay unreachable) the call used to sit on
   "Connected" forever with no voice or video and no message. So the
   media path is tracked separately: ICE 'connected' marks the call
   media-connected; if it never arrives within the timeout the call
   ends with a plain message. */
function mediaConnectTimeoutMs() {
  return (typeof window !== 'undefined' && window.KSRI_MEDIA_CONNECT_TIMEOUT_MS) || 15000;
}
/* Group peers get their own, longer media budget than a 1:1 call: a
   group call runs several peer connections at once (TURN allocation
   + DTLS x N) on the phone CPU, and a pair that would connect at
   20-30s must not be failed at the 1:1 mark of 15s. The 1:1 timeout
   above is untouched. */
function groupMediaTimeoutMs() {
  return (typeof window !== 'undefined' && window.KSRI_GROUP_MEDIA_TIMEOUT_MS) || 30000;
}
/* Grace for a transient 'disconnected' before any media flowed: the
   1:1 path ends at once, but a group pair may flap while the other
   pairs allocate — wait a few seconds and try an ICE restart first. */
function groupIceGraceMs() {
  return (typeof window !== 'undefined' && window.KSRI_GROUP_ICE_GRACE_MS) || 5000;
}
function startMediaConnectTimeout(call) {
  clearMediaConnectTimeout(call);
  call.mediaTimeout = setTimeout(function () {
    if (call.ended || realCall !== call || call.mediaConnected) return;
    endRealCall('Call could not connect. Check your connection and try again.');
  }, mediaConnectTimeoutMs());
}
function clearMediaConnectTimeout(call) {
  if (call && call.mediaTimeout) { try { clearTimeout(call.mediaTimeout); } catch (e) { /* ignore */ } call.mediaTimeout = null; }
}
/* Ringing is not a media failure: the other person may simply take a
   while to pick up. The caller rings for up to 45s (same as the
   incoming side's ring timeout); only after the answer does the
   15s media window apply. The media timeout must never run while
   the call is still ringing — it used to end unanswered calls after
   15s with a misleading "could not connect". */
function ringTimeoutMs() {
  return (typeof window !== 'undefined' && window.KSRI_RING_TIMEOUT_MS) || 45000;
}
function startRingTimeout(call) {
  clearRingTimeout(call);
  call.ringTimeout = setTimeout(function () {
    if (call.ended || realCall !== call || call.connected) return;
    endRealCall('No answer. The other person did not pick up.');
  }, ringTimeoutMs());
}
function clearRingTimeout(call) {
  if (call && call.ringTimeout) { try { clearTimeout(call.ringTimeout); } catch (e) { /* ignore */ } call.ringTimeout = null; }
}
/* Attaching a remote stream is not enough: some WebViews leave the
   element paused even with the autoplay attribute, so the other side
   stays silent / black. Set the volume, unmute, and explicitly play
   (guarded — autoplay may already have started it). */
function playRemoteMedia(el, stream) {
  if (!el) return;
  el.srcObject = stream;
  try { el.volume = 1; } catch (e) { /* ignore */ }
  try { el.muted = false; } catch (e) { /* ignore */ }
  try {
    if (typeof el.play === 'function') {
      var p = el.play();
      if (p && p.catch) p.catch(function () { /* autoplay already started it */ });
    }
  } catch (e) { /* ignore */ }
}
function iceRestartTimeoutMs() {
  var v = (typeof window !== 'undefined' && window.KSRI_ICE_RESTART_MS) || 0;
  return v > 0 ? v : 12000;
}
function wirePeerConnection(call) {
  var pc = call.pc;
  pc.onicecandidate = function (e) {
    if (e && e.candidate && call.callId && window.KsriFirebase) {
      window.KsriFirebase.sendIceCandidate(call.callId, e.candidate).catch(function () { /* best effort */ });
    }
  };
  pc.ontrack = function (e) {
    var stream = (e && e.streams && e.streams[0]) || null;
    if (!stream) return;
    call.remoteStream = stream;
    playRemoteMedia($('remote-video'), stream);
    playRemoteMedia($('remote-audio'), stream);
    if (callFloated) syncCallFloatVideo();
  };
  /* ICE restart needs a fresh offer: restartIce() fires this, and the
     new offer travels through the call doc (updateCallOffer) for the
     other side to answer — see handleCalleeOffer / onRealCallDoc. */
  pc.onnegotiationneeded = function () {
    if (!call || call.ended || !call.callId || !call.iceRestarting) return;
    if (!window.KsriFirebase || !window.KsriFirebase.updateCallOffer) return;
    pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer).then(function () { return offer; });
    }).then(function (offer) {
      return window.KsriFirebase.updateCallOffer(call.callId, offer);
    }).catch(function () { /* the restart timer ends the call if it never lands */ });
  };
  pc.onconnectionstatechange = function () {
    if (!pc || call.ended) return;
    if (pc.connectionState === 'connected') {
      /* Media is actually flowing now — the call is really up. A
         restart that recovered clears its timer and flag. */
      call.mediaConnected = true;
      clearMediaConnectTimeout(call);
      if (call.iceFailedTimer) { clearTimeout(call.iceFailedTimer); call.iceFailedTimer = null; }
      call.iceRestarting = false;
      return;
    }
    if (pc.connectionState === 'failed') {
      /* ICE gave up. Before any media flowed, that is a genuine
         cannot-connect — end at once, as before. AFTER media flowed,
         the usual cause is the app being backgrounded (the
         screen-share consent UI pauses the WebView and starves ICE
         checks), and the path often comes back: the caller restarts
         ICE once and renegotiates, the callee waits for that
         re-offer. Only if nothing recovers within the window does
         the call end — so coming back from a share no longer drops
         a working call. */
      if (call.mediaConnected && !call.iceRestarting) {
        call.iceRestarting = true;
        if (call.role === 'caller' && pc.restartIce) { try { pc.restartIce(); } catch (e) { /* older WebView */ } }
        call.iceFailedTimer = setTimeout(function () {
          call.iceFailedTimer = null;
          if (!call.ended && call.pc && call.pc.connectionState === 'failed') {
            endRealCall('Call could not connect. Check your connection and try again.');
          }
        }, iceRestartTimeoutMs());
        return;
      }
      endRealCall('Call could not connect. Check your connection and try again.');
      return;
    }
    if (pc.connectionState === 'disconnected' && !call.connected) {
      /* The peer connection died before connecting — say so instead of
         leaving "Calling…" on screen forever. */
      endRealCall('Call could not connect. Check your connection and try again.');
    }
    /* 'disconnected' after media connected: leave the call up — the
       network may recover, and ICE moves to 'failed' if it does not. */
  };
}
function addRemoteCandidates(call, docs) {
  if (!call.pc || call.ended) return;
  (docs || []).forEach(function (d) {
    if (!d || d.from === myUid()) return;
    var key = JSON.stringify(d.candidate || d);
    if (call.seenCandidates[key]) return;
    call.seenCandidates[key] = true;
    try {
      var p = call.pc.addIceCandidate(d.candidate);
      if (p && p.catch) p.catch(function () { /* stale candidate — ignore */ });
    } catch (e) { /* ignore */ }
  });
}
/* One shared state machine for both sides of a call doc. */
function onRealCallDoc(call, doc) {
  if (call.ended) return;
  if (!doc) { endRealCall('Call ended'); return; }
  if (doc.status === 'ended') { call.remoteEnded = true; endRealCall(null); return; }
  if (doc.status === 'declined') { call.remoteEnded = true; endRealCall(call.peerName + ' declined the call'); return; }
  if (call.role === 'callee') { handleCalleeOffer(call, doc); return; }
  if (doc.status === 'connected' && doc.answer) {
    /* A fresh answer also arrives here: the callee's answer to an
       ICE-restart re-offer (a new SDP while the call is already up).
       Accept it by SDP change; only the FIRST answer runs the
       connect UI (ring timer, media timeout, call timer, share). */
    var ansSdp = (doc.answer && doc.answer.sdp) || '';
    if (!call.connected || call._lastAnswerSdp !== ansSdp) {
      var firstConnect = !call.connected;
      call.connected = true;
      call._lastAnswerSdp = ansSdp;
      /* They picked up — stop the ring timer and start the media
         timeout so ICE gets a fresh window to connect after signalling. */
      if (firstConnect) { clearRingTimeout(call); startMediaConnectTimeout(call); }
      try {
        var p = call.pc.setRemoteDescription(doc.answer);
        if (p && p.catch) p.catch(function () { endRealCall('Call failed — could not connect.'); });
      } catch (e) { endRealCall('Call failed — could not connect.'); return; }
      if (!firstConnect) return;
      setCallStatus('Connected');
      stopRingtone();
      stopCallRinging();
      startCallTimer();
      /* Screen share was requested with the call — start it now that
         the peer connection is live. A cancelled picker only toasts;
         the call itself continues as a normal video call. */
      if (call.shareOnConnect) { call.shareOnConnect = false; startRealScreenShare(); }
    }
  }
}
function handleCalleeOffer(call, doc) {
  /* The first offer starts the call; a LATER offer with a different
     SDP is an ICE-restart re-offer from the caller — answer it the
     same way, but skip the connect UI (call screen, timer, candidate
     listener) when the call is already up, so the timer never resets
     and the listener is never doubled. */
  if (!doc || !doc.offer) return;
  var offerSdp = (doc.offer && doc.offer.sdp) || '';
  if (call._offerHandled && call._lastOfferSdp === offerSdp) return;
  var reoffer = !!call._offerHandled;
  call._offerHandled = true;
  call._lastOfferSdp = offerSdp;
  call.peerUid = doc.from;
  var chat = state.chats.find(function (c) { return c.otherUid === doc.from; });
  if (chat) { call.chatId = chat.id; call.peerName = chat.name; }
  else if (realUserCache[doc.from]) { call.peerName = realUserCache[doc.from].displayName || call.peerName; }
  var pc = call.pc;
  Promise.resolve(pc.setRemoteDescription(doc.offer)).then(function () {
    return pc.createAnswer();
  }).then(function (answer) {
    return pc.setLocalDescription(answer).then(function () { return answer; });
  }).then(function (answer) {
    /* A re-offer's answer is an update, not the first answer: the
       call doc already says 'connected', so answerCall (which also
       writes status) would be harmless — but the plain update keeps
       the doc's shape exact for the caller's re-answer check. */
    if (reoffer && window.KsriFirebase.updateCallAnswer) return window.KsriFirebase.updateCallAnswer(call.callId, answer);
    return window.KsriFirebase.answerCall(call.callId, answer);
  }).then(function () {
    if (reoffer) { call.connected = true; return; }
    call.connected = true;
    stopRingtone();
    showRealCallScreen(call, 'Connected');
    startCallTimer();
    /* Bound the wait for media, same as the caller side. */
    startMediaConnectTimeout(call);
    call.unsubs.push(window.KsriFirebase.listenToIceCandidates(call.callId, function (docs) {
      addRemoteCandidates(call, docs);
    }));
  }).catch(function (e) {
    endRealCall('Could not answer the call: ' + plainError(e));
  });
}
function showRealCallScreen(call, statusText) {
  var cs = $('call-screen');
  callSeconds = 0;
  var isVideo = call.type === 'video';
  var chat = call.chatId ? getChat(call.chatId) : null;
  /* Video: the other side fills the screen (see .video-on), the name
     and timer sit over a top scrim, your video is a floating card.
     Voice keeps the centred layout. The screen carries .ringing
     until the call connects — see stopCallRinging(). */
  var head = avatarHtml(chat ? chat.color : '#BC6C4A', call.peerName, chat ? chat.photo : null, 'call-avatar') +
    '<h2 style="margin-top:14px">' + esc(call.peerName) + '</h2>' +
    '<div class="muted" style="color:#F2D3B8">' + (isVideo ? ic('video') + ' Video call' : ic('phone') + ' Voice call') + ' · real call</div>' +
    '<div class="call-timer" id="call-timer">' + esc(statusText || 'Calling…') + '</div>';
  cs.innerHTML = '<button class="call-float-btn" onclick="floatCall()" title="Float call">' + ic('window') + '</button>' +
    (isVideo ? '<div class="call-top">' + head + '</div>' : head) +
    (isVideo
      ? '<video id="remote-video" class="call-video-remote" autoplay playsinline></video>' +
        '<video id="local-video" class="call-video-local" autoplay muted playsinline></video>'
      : '<audio id="remote-audio" autoplay></audio>') +
    '<div class="call-controls">' +
    '<button class="call-ctrl" id="real-mute-btn" onclick="toggleRealCallMute(this)">' + ic('mic-off') + '<small>Mute</small></button>' +
    (isVideo ? '<button class="call-ctrl" id="real-video-btn" onclick="toggleRealCallVideo(this)">' + ic('video') + '<small>Video</small></button>' : '') +
    (isVideo ? '<button class="call-ctrl" id="real-flip-btn" onclick="flipRealCallCamera()">' + ic('flip') + '<small>Flip</small></button>' : '') +
    (isVideo ? '<button class="call-ctrl" id="real-share-btn" onclick="toggleRealCallScreenShare()">' + ic('screen') + '<small>Share</small></button>' : '') +
    '<button class="call-ctrl" id="real-chat-btn" onclick="openInCallChat()">' + ic('chat') + '<small>Chat</small></button>' +
    '<button class="call-ctrl end" onclick="endRealCall()">' + ic('phone', 'ic-end') + '<small>End</small></button></div>';
  if (isVideo) cs.classList.add('video-on'); else cs.classList.remove('video-on');
  if ((statusText || '') === 'Connected') cs.classList.remove('ringing'); else cs.classList.add('ringing');
  /* A re-render while floated (e.g. the call connecting) must not
     bring the full screen back — keep it hidden and refresh the
     float instead. */
  if (callFloated) { cs.classList.add('hidden'); } else { cs.classList.remove('hidden'); }
  setCallTimerText(statusText || 'Calling…');
  if (callFloated) syncCallFloat();
  var lv = $('local-video');
  if (lv && call.localStream) lv.srcObject = call.localStream;
  /* The remote stream may already have arrived (ontrack fires before
     the screen re-renders): re-attach it with an explicit play, so
     the other side is heard/seen instead of sitting paused. */
  if (call.remoteStream) {
    playRemoteMedia($('remote-video'), call.remoteStream);
    playRemoteMedia($('remote-audio'), call.remoteStream);
  }
}
function setCallStatus(text) { setCallTimerText(text); }
/* The ringing pulse stops when the call connects. The caller side
   reaches this from onRealCallDoc; the callee side rebuilds the
   screen with status 'Connected', which clears it at build time. */
function stopCallRinging() { var cs = $('call-screen'); if (cs) cs.classList.remove('ringing'); }
function startCallTimer() {
  clearInterval(callTimerInt);
  callSeconds = 0;
  setCallTimerText('00:00');
  callTimerInt = setInterval(function () {
    callSeconds++;
    var m = ('0' + Math.floor(callSeconds / 60)).slice(-2), s = ('0' + (callSeconds % 60)).slice(-2);
    setCallTimerText(m + ':' + s);
  }, 1000);
}
function endRealCall(reason) {
  /* Central safety net: the ringtone stops on EVERY end path —
     connected, declined, failed, hung up — never left ringing. */
  stopRingtone();
  var call = realCall; realCall = null;
  hideCallFloat();
  exitPipMode();
  /* The media-connect timeout belongs to this call: clear it here so
     a stale timer can never end a later call. Same for the
     ICE-restart grace timer. */
  if (call) clearMediaConnectTimeout(call);
  if (call && call.iceFailedTimer) { clearTimeout(call.iceFailedTimer); call.iceFailedTimer = null; }
  if (call) clearRingTimeout(call);
  clearInterval(callTimerInt);
  var dur = ('0' + Math.floor(callSeconds / 60)).slice(-2) + ':' + ('0' + (callSeconds % 60)).slice(-2);
  if (call) {
    call.ended = true;
    (call.unsubs || []).forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
    if (call.pc) { try { call.pc.close(); } catch (e) { /* ignore */ } }
    if (call.localStream) { try { call.localStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } }
    /* A screen share outlives the camera tracks above — stop it too,
       or the browser keeps showing "sharing" after the call ends. */
    if (call.screenStream) { try { call.screenStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } }
    /* Tell the other side — unless they already ended it (writing
       'ended' again would just re-trigger their listener). */
    if (call.callId && window.KsriFirebase && !call.remoteEnded) {
      window.KsriFirebase.endCall(call.callId).catch(function () { /* best effort */ });
    }
    var chat = call.chatId ? getChat(call.chatId) : null;
    state.calls.unshift({ id: uid(), name: call.peerName, color: chat ? chat.color : '#BC6C4A', otherUid: chat ? chat.otherUid : null, type: call.type, dir: call.role === 'callee' ? 'incoming' : 'outgoing', time: Date.now(), duration: call.connected && callSeconds > 2 ? dur : 'Missed' });
    save(); renderCalls();
  }
  var cs = $('call-screen');
  if (cs) { cs.classList.add('hidden'); cs.innerHTML = ''; }
  if (reason) toastError(reason);
  else if (call) toast('Call ended' + (call.connected && callSeconds > 2 ? ' · ' + dur : ''));
}
function toggleRealCallMute(btn) {
  if (!realCall || !realCall.localStream) return;
  var track = realCall.localStream.getAudioTracks ? realCall.localStream.getAudioTracks()[0] : null;
  if (!track) return;
  track.enabled = !track.enabled;
  if (btn) { btn.style.background = track.enabled ? '' : '#BC6C4A'; btn.innerHTML = ic(track.enabled ? 'mic' : 'mic-off') + '<small>' + (track.enabled ? 'Mute' : 'Muted') + '</small>'; }
  toast(track.enabled ? 'Microphone unmuted' : 'Microphone muted 🔇');
}
function toggleRealCallVideo(btn) {
  if (!realCall || !realCall.localStream) return;
  var track = realCall.localStream.getVideoTracks ? realCall.localStream.getVideoTracks()[0] : null;
  if (!track) return;
  track.enabled = !track.enabled;
  if (btn) { btn.style.background = track.enabled ? '' : '#BC6C4A'; btn.innerHTML = ic(track.enabled ? 'video' : 'video-off') + '<small>' + (track.enabled ? 'Video' : 'Video off') + '</small>'; }
  toast(track.enabled ? 'Camera on 🎥' : 'Camera off');
}
/* ---------- CAMERA FLIP (front ↔ back) ----------
   There was no flip control at all: the call screens only had
   Mute / Video / Share / End, and the camera was whatever
   getUserMedia picked first (front on most phones) — so "flip
   not working" meant there was nothing to tap. Flipping stops
   the old video track, opens the other camera and swaps it in
   on the live connection with replaceTrack — the same path
   screen sharing uses — so the other side sees the new camera
   with no re-negotiation and the call never drops. */
function requestCamera(facing) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    return Promise.reject(new Error('Camera is not available here — use the installed app.'));
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { exact: facing } } });
}
function flipRealCallCamera() {
  var call = realCall;
  if (!call || call.type !== 'video' || !call.localStream) return;
  if (call.flipping) return;
  if (call.sharingScreen) { toast('Stop sharing your screen first, then flip the camera.'); return; }
  var oldTrack = call.localStream.getVideoTracks ? call.localStream.getVideoTracks()[0] : null;
  if (!oldTrack) { toast('This call has no camera to flip.'); return; }
  var next = (call.facingMode || 'user') === 'user' ? 'environment' : 'user';
  call.flipping = true;
  requestCamera(next).then(function (stream) {
    /* The call may have ended while the camera was opening. */
    if (!realCall || realCall !== call || call.ended) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
      call.flipping = false;
      return;
    }
    var newTrack = stream.getVideoTracks && stream.getVideoTracks()[0];
    if (!newTrack) { call.flipping = false; toast('The other camera did not return a video track.'); return; }
    /* Keep video-off state: a flipped camera must not silently
       turn the camera back on after the user switched it off. */
    if (!oldTrack.enabled) newTrack.enabled = false;
    var sender = realCallVideoSender(call);
    try { if (sender) sender.replaceTrack(newTrack); } catch (e) { /* old WebView */ }
    try { call.localStream.removeTrack(oldTrack); } catch (e) { /* ignore */ }
    try { call.localStream.addTrack(newTrack); } catch (e) { /* ignore */ }
    try { oldTrack.stop(); } catch (e) { /* ignore */ }
    call.facingMode = next;
    call.flipping = false;
    var lv = $('local-video'); if (lv) lv.srcObject = call.localStream;
    toast(next === 'environment' ? 'Back camera 📷' : 'Front camera 🤳');
  }).catch(function (err) {
    call.flipping = false;
    if (err && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) { toast('This phone has only one camera — nothing to flip to.'); return; }
    if (err && err.name === 'NotAllowedError') { showMediaDenied('video', mediaDeniedMessage(err, 'video')); return; }
    toastError('Could not flip the camera: ' + plainError(err));
  });
}
/* ---------- REAL SCREEN SHARING IN A LIVE 1:1 CALL ----------
   The screen track REPLACES the camera track on the peer
   connection's video sender (replaceTrack) — the other phone then
   sees the shared screen instead of the camera, on the same
   connection, with no re-negotiation. Stopping restores the camera
   track. The track comes from getScreenCaptureStream(): the native
   MediaProjection plugin on the installed app, getDisplayMedia on
   a desktop browser. Voice calls have no video sender to replace,
   so sharing needs a video call. */
function realCallVideoSender(call) {
  if (!call || !call.pc || !call.pc.getSenders) return null;
  var senders = call.pc.getSenders();
  for (var i = 0; i < senders.length; i++) {
    var t = senders[i] && senders[i].track;
    if (t && t.kind === 'video') return senders[i];
  }
  return null;
}
function toggleRealCallScreenShare() {
  if (!realCall) return;
  if (realCall.sharingScreen) { stopRealScreenShare(); return; }
  startRealScreenShare();
}
function startRealScreenShare() {
  var call = realCall;
  if (!call) return;
  if (call.type !== 'video') { toast('Start a video call to share your screen — voice calls have no video to replace.'); return; }
  if (call.sharingScreen) return;
  var support = getShareSupport();
  if (!support.supported) { toastError(support.reason); return; }
  var sender = realCallVideoSender(call);
  if (!sender) { toastError('This call has no video track to share from.'); return; }
  getScreenCaptureStream().then(function (stream) {
    /* The call may have ended while the picker / consent dialog was open. */
    if (!realCall || realCall !== call || call.ended) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
      return;
    }
    var track = stream.getVideoTracks && stream.getVideoTracks()[0];
    if (!track) { toastError('Screen sharing did not return a video track.'); return; }
    call.cameraTrack = sender.track;
    call.screenStream = stream;
    call.sharingScreen = true;
    try { sender.replaceTrack(track); } catch (e) { /* old WebView */ }
    /* The user can also stop from the browser's own sharing bar. */
    track.onended = function () { stopRealScreenShare(); };
    var lv = $('local-video'); if (lv) lv.srcObject = stream;
    var btn = $('real-share-btn'); if (btn) { btn.style.background = '#BC6C4A'; btn.innerHTML = ic('screen') + '<small>Sharing</small>'; }
    toast('Sharing your screen — the other side can see it now 🖥️');
  }).catch(function (err) {
    /* A cancelled picker / consent dialog is not an error — just say
       so briefly. (The native plugin rejects with "…cancelled.".) */
    if ((err && err.name === 'NotAllowedError') || (err && err.message && /cancel/i.test(err.message))) { toast('Screen sharing was cancelled.'); return; }
    toastError('Could not start screen sharing: ' + plainError(err));
  });
}
function stopRealScreenShare() {
  var call = realCall;
  if (!call || !call.sharingScreen) return;
  var sender = realCallVideoSender(call);
  if (sender && call.cameraTrack) { try { sender.replaceTrack(call.cameraTrack); } catch (e) { /* ignore */ } }
  if (call.screenStream) { try { call.screenStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } }
  call.screenStream = null; call.cameraTrack = null; call.sharingScreen = false;
  var lv = $('local-video'); if (lv && call.localStream) lv.srcObject = call.localStream;
  var btn = $('real-share-btn'); if (btn) { btn.style.background = ''; btn.innerHTML = ic('screen') + '<small>Share</small>'; }
  toast('Screen sharing stopped — camera is back 🎥');
}
/* ---------- INCOMING REAL CALLS ---------- */
function incomingRetryMs() {
  return (typeof window !== 'undefined' && window.KSRI_INCOMING_RETRY_MS) || 5000;
}
/* A 'ringing' doc older than this is a dead call, not a live one:
   the caller rings 45s then writes 'ended' — unless their app died
   mid-ring, which leaves the doc 'ringing' forever. Prompting (and
   ringing, and notifying) for such a doc on every app open was the
   phantom "Incoming video call" reported 2026-12-16; the native
   KeepAliveService has the same gate for the closed-app case.
   Group calls get a wider window: joining a live one minutes late
   is a feature, but a dead host's doc also rings forever.
   Missing/unparseable createdAt counts as fresh — it cannot be
   proven stale, and waking for a real call matters more. */
var RINGING_CALL_FRESH_MS = 90000;
var RINGING_GROUP_CALL_FRESH_MS = 30 * 60 * 1000;
function ringingDocFresh(doc, maxAgeMs) {
  if (!doc) return false;
  var v = doc.createdAt;
  var ms = 0;
  if (v && typeof v.toMillis === 'function') ms = v.toMillis();
  else if (v && typeof v.seconds === 'number') ms = v.seconds * 1000;
  else if (typeof v === 'number') ms = v;
  if (!ms) return true;
  return Date.now() - ms <= maxAgeMs;
}
/* Call ids whose prompt already timed out unanswered this session.
   The doc stays 'ringing' in Firestore (the callee timeout writes
   nothing back), so without this the next snapshot change would
   re-show the same dead prompt. */
var incomingCallDismissed = {};
function startIncomingCallListener() {
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.user) return;
  stopIncomingCallListener();
  try {
    incomingCallUnsub = window.KsriFirebase.listenForIncomingCalls(function (docs, err) {
      /* A listener error used to kill incoming calls silently for the
         whole session (no ring, no screen, no Missed entry). Retry a
         few times instead — the profile listener already retries this
         way. A good snapshot resets the count. */
      if (err || !docs) {
        incomingCallUnsub = null;
        if (incomingCallRetries < 5) {
          incomingCallRetries++;
          if (incomingCallRetryTimer) { try { clearTimeout(incomingCallRetryTimer); } catch (e) { /* ignore */ } }
          incomingCallRetryTimer = setTimeout(function () {
            incomingCallRetryTimer = null;
            var n = incomingCallRetries; /* stop() inside start resets the count — keep it */
            startIncomingCallListener();
            incomingCallRetries = n;
          }, incomingRetryMs());
        }
        return;
      }
      incomingCallRetries = 0;
      /* The caller hung up before we answered: the ringing doc left
         the delivered list while its prompt was still on screen.
         Dismiss it, stop the ring and log it as Missed. */
      if (incomingCallShown && !docs.some(function (d) { return d && d._id === incomingCallShown; })) {
        dismissIncomingRealCall(true);
        return;
      }
      docs.forEach(function (doc) {
        if (!doc || doc._id === incomingCallShown) return;
        if (incomingCallDismissed[doc._id]) return; /* already timed out unanswered */
        if (!ringingDocFresh(doc, RINGING_CALL_FRESH_MS)) return; /* dead call, doc stuck ringing */
        if (realCall || realGroupCall) return; /* already in a call — the caller keeps ringing */
        incomingCallShown = doc._id;
        showIncomingRealCall(doc);
      });
    });
  } catch (e) { /* best effort */ }
}
function stopIncomingCallListener() {
  if (incomingCallRetryTimer) { try { clearTimeout(incomingCallRetryTimer); } catch (e) { /* ignore */ } incomingCallRetryTimer = null; }
  incomingCallRetries = 0;
  if (incomingCallUnsub) { try { incomingCallUnsub(); } catch (e) { /* ignore */ } incomingCallUnsub = null; }
  stopRingtone();
  incomingCallShown = null;
  incomingCallDoc = null;
}
/* Hide the incoming prompt and stop its ring. Optionally log it as a
   missed call (caller hung up, nobody answered in 45s, or declined). */
function dismissIncomingRealCall(logMissed) {
  stopRingtone();
  var doc = incomingCallDoc;
  if (doc) withdrawIncomingCallNotification(doc._id);
  incomingCallShown = null;
  incomingCallDoc = null;
  var cs = $('call-screen');
  if (cs) { cs.classList.add('hidden'); cs.innerHTML = ''; }
  if (logMissed && doc) {
    var name = (realUserCache[doc.from] && realUserCache[doc.from].displayName) || 'Unknown caller';
    state.calls.unshift({ id: uid(), name: name, color: '#29B6F6', otherUid: doc.from, type: doc.type || 'voice', dir: 'missed', time: Date.now(), duration: 'Missed' });
    save(); renderCalls();
  }
}
function showIncomingRealCall(doc) {
  incomingCallDoc = doc;
  var name = (realUserCache[doc.from] && realUserCache[doc.from].displayName) || 'Unknown caller';
  var cs = $('call-screen');
  cs.innerHTML = avatarHtml((realUserCache[doc.from] && realUserCache[doc.from].avatarColor) || '#29B6F6', name, photoForUid(doc.from), 'call-avatar') +
    '<h2 style="margin-top:14px">' + esc(name) + '</h2><div style="color:#F2D3B8">' + (doc.type === 'video' ? ic('video') + ' Incoming video call…' : ic('phone') + ' Incoming voice call…') + '</div>' +
    '<div class="call-controls"><button class="call-ctrl end" onclick="declineRealCall(\'' + doc._id + '\')">✕<small>Decline</small></button>' +
    '<button class="call-ctrl" style="background:#BC6C4A" onclick="acceptRealCall(\'' + doc._id + '\',\'' + (doc.type || 'voice') + '\')">' + ic('phone') + '<small>Accept</small></button></div>';
  cs.classList.remove('video-on');
  cs.classList.add('ringing');
  cs.classList.remove('hidden');
  startRingtone('incoming');
  /* Backgrounded: the tray notification is the only thing that
     reaches the user — the prompt is behind the other app. */
  if (isAppHidden()) notifyIncomingCall(doc._id, name, (doc.type === 'video' ? 'Incoming video call' : 'Incoming voice call'));
  /* Unanswered for 45s: stop ringing, dismiss the prompt and log it
     as Missed instead of ringing forever. */
  if (incomingRingTimeout) clearTimeout(incomingRingTimeout);
  incomingRingTimeout = setTimeout(function () {
    if (incomingCallShown === doc._id) {
      /* Remember it: the doc stays 'ringing' in Firestore, and a
         later snapshot must not re-show this dead prompt. */
      incomingCallDismissed[doc._id] = true;
      dismissIncomingRealCall(true);
    }
  }, incomingRingTimeoutMs());
  /* Resolve the caller's name (async) — the prompt updates when it loads. */
  if (!realUserCache[doc.from] && window.KsriFirebase) {
    window.KsriFirebase.getUserProfile(doc.from).then(function (p) {
      if (!p) return;
      realUserCache[doc.from] = p;
      if (incomingCallShown === doc._id) showIncomingRealCall(doc);
    }).catch(function () { /* name stays generic */ });
  }
}
function declineRealCall(callId) {
  if (window.KsriFirebase) window.KsriFirebase.declineCall(callId).catch(function () { /* best effort */ });
  dismissIncomingRealCall(true);
  toast('Call declined');
}
function acceptRealCall(callId, type) {
  stopRingtone();
  withdrawIncomingCallNotification(callId);
  if (!realCallSupported()) { toastError('Calling is not supported in this WebView — use the installed app.'); return; }
  if (realCall) { toast('You are already in a call'); return; }
  incomingCallShown = null;
  incomingCallDoc = null;
  requestMedia(type === 'video' ? 'both' : 'audio').then(function (stream) {
    var pc = newPeerConnection();
    if (!pc) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      toastError('Calling is not supported in this WebView — use the installed app.');
      return;
    }
    var call = {
      callId: callId, chatId: null, peerUid: null, peerName: 'Unknown caller',
      type: type, pc: pc, localStream: stream, remoteStream: null,
      unsubs: [], seenCandidates: {}, role: 'callee',
      connected: false, mediaConnected: false, mediaTimeout: null, ringTimeout: null, ended: false, remoteEnded: false, _offerHandled: false,
      shareOnConnect: false, sharingScreen: false, cameraTrack: null, screenStream: null
    };
    realCall = call;
    stream.getTracks().forEach(function (t) { try { pc.addTrack(t, stream); } catch (e) { /* old WebView */ } });
    wirePeerConnection(call);
    /* The offer lives on the call doc — the first snapshot delivers it,
       then this same listener watches for the caller hanging up. */
    call.unsubs.push(window.KsriFirebase.listenToCall(callId, function (doc, err) {
      if (err) { endRealCall('Call failed: ' + plainError(err)); return; }
      if (!doc) { endRealCall('Call ended'); return; }
      onRealCallDoc(call, doc);
    }));
    showRealCallScreen(call, 'Connecting…');
  }).catch(function (err) {
    showMediaDenied(type === 'video' ? 'both' : 'audio', err && err.message ? err.message : 'Microphone/camera unavailable.');
  });
}
/* ---------- DIRECT (P2P) FILE TRANSFERS ----------
   Big files travel phone-to-phone over a WebRTC data channel — no
   server storage, no paid plan. Firestore only carries the transfer
   invite (offer/answer) and ICE candidates, exactly like the 1:1
   calls (firebase.js: transfers/{id} + candidates). 1:1 real chats
   send to the peer; real groups fan out — one transfer per online
   member, one message for the whole send (p2pGroupId), offline
   members skipped with a plain toast.
   Protocol (channel 'ksri-file', ordered + reliable):
   - JSON header {type:'header', transferId, fileName, fileSize,
     fileType, fileKind, resumeFrom}, then the file in 16 KB
     ArrayBuffer chunks, then JSON {type:'done', transferId}.
     Backpressure: pause while more than 1 MB is buffered, resume
     on bufferedamountlow. resumeFrom is the byte offset the sender
     seeks to when the receiver already holds the first bytes of
     the same file (a re-send after a break) — 0 for a fresh send.
   Honest limits (also in docs/FIREBASE.md): both phones must be
   online at the same time — a file has nowhere to wait for an
   offline peer; a transfer that breaks mid-way is resumed from the
   bytes the receiver already has (session only — a restart loses
   the partial); 500 MB cap (FILE_MAX_BYTES). */
function p2pSupported() { return typeof RTCPeerConnection !== 'undefined'; }
function transferOfferTimeoutMs() {
  return (typeof window !== 'undefined' && window.KSRI_TRANSFER_OFFER_TIMEOUT_MS) || 60000;
}
/* How long the receiver waits for the sender's offer after Accept:
   the sender writes the transfer doc first and attaches the offer
   in a second write, so the invite can reach the receiver before
   the offer lands. Well under the 60 s offer expiry above — the
   transfer is still 'offered' when this gives up. */
function transferOfferWaitMs() {
  return (typeof window !== 'undefined' && window.KSRI_TRANSFER_OFFER_WAIT_MS) || 10000;
}
/* A received direct-transfer file plays from its in-memory blob URL
   for this session. The URL is created once on receipt — a fresh
   object URL per render would leak one per re-render. */
function p2pBlobUrl(m) {
  if (!m || !m.id) return null;
  var e = p2pBlobs[m.id];
  return e ? (e.url || null) : null;
}
function wireTransferConnection(t) {
  var pc = t.pc;
  pc.onicecandidate = function (e) {
    if (e && e.candidate && t.transferId && window.KsriFirebase) {
      window.KsriFirebase.sendTransferCandidate(t.transferId, e.candidate).catch(function () { /* best effort */ });
    }
  };
  pc.onconnectionstatechange = function () {
    if (!pc || t.ended) return;
    if (pc.connectionState === 'connected') { t.connected = true; return; }
    if (pc.connectionState === 'failed') {
      failP2pTransfer(t, 'Transfer failed — the connection could not be established. Check your connection and try again.');
      return;
    }
    if (pc.connectionState === 'disconnected' && !t.connected) {
      failP2pTransfer(t, 'Transfer failed — the connection dropped. Try again.');
    }
  };
}
function addTransferCandidates(t, docs) {
  if (!t.pc || t.ended) return;
  (docs || []).forEach(function (d) {
    if (!d || d.from === myUid()) return;
    var key = JSON.stringify(d.candidate || d);
    if (t.seenCandidates[key]) return;
    t.seenCandidates[key] = true;
    try {
      var p = t.pc.addIceCandidate(d.candidate);
      if (p && p.catch) p.catch(function () { /* stale candidate — ignore */ });
    } catch (e) { /* ignore */ }
  });
}
/* Live % on the file message, sender and receiver alike. The message
   itself is found by p2pTransferId — it is the real Firestore message
   (written first so the chat shows the file immediately), and a fresh
   snapshot rebuilds it, so the stamp is re-applied from the transfer
   state on every message load (see stampAllP2pProgress). A group
   member's transfer finds the ONE shared group message by
   p2pGroupId instead, and stamps the fan-out aggregate onto it. */
function findP2pMessage(chat, t) {
  if (!chat || !t) return null;
  var m = chat.messages.find(function (x) { return x.p2pTransferId === t.transferId; });
  if (m) return m;
  if (t.groupId) return chat.messages.find(function (x) { return x.p2pGroupId === t.groupId; }) || null;
  return null;
}
function findGroupP2pMessage(chat, groupId) {
  if (!chat || !groupId) return null;
  return chat.messages.find(function (x) { return x.p2pGroupId === groupId; }) || null;
}
/* A partial receive, keyed by who sent it + what it is. A re-send of
   the same file from the same peer resumes from the bytes already
   held; anything else (or a stale partial) starts from 0. */
function p2pPartialKey(fromUid, fileName, fileSize) {
  return (fromUid || '') + '\n' + (fileName || '') + '\n' + (fileSize || 0);
}
function p2pPartialGet(fromUid, fileName, fileSize) {
  var e = p2pPartialReceives[p2pPartialKey(fromUid, fileName, fileSize)];
  if (!e) return null;
  if (!e.receivedBytes || e.receivedBytes >= (fileSize || 0) || (Date.now() - (e.at || 0)) > P2P_PARTIAL_MAX_AGE_MS) {
    delete p2pPartialReceives[p2pPartialKey(fromUid, fileName, fileSize)];
    return null;
  }
  return e;
}
function p2pPartialPut(fromUid, meta, chunks, receivedBytes) {
  if (!fromUid || !meta || !receivedBytes || receivedBytes >= (meta.fileSize || 0)) return;
  var keys = Object.keys(p2pPartialReceives);
  while (keys.length >= P2P_PARTIAL_MAX_KEPT) {
    var oldest = keys[0];
    keys.forEach(function (k) { if ((p2pPartialReceives[k].at || 0) < (p2pPartialReceives[oldest].at || 0)) oldest = k; });
    delete p2pPartialReceives[oldest];
    keys = Object.keys(p2pPartialReceives);
  }
  p2pPartialReceives[p2pPartialKey(fromUid, meta.fileName, meta.fileSize)] = { chunks: chunks, receivedBytes: receivedBytes, at: Date.now() };
}
function p2pPartialDrop(fromUid, fileName, fileSize) {
  delete p2pPartialReceives[p2pPartialKey(fromUid, fileName, fileSize)];
}
/* The resume offset for an incoming offer: the bytes already held
   from this sender for this exact file, or 0 for a fresh send. */
function p2pResumeFrom(doc) {
  if (!doc) return 0;
  var p = p2pPartialGet(doc.from, doc.fileName, doc.fileSize);
  return p ? p.receivedBytes : 0;
}
function stampP2pProgress(chat, t) {
  /* A blob that arrived before the message echo moves onto the
     message once it lands, with the saved mark if the durable copy
     is already written. */
  if (t.role === 'receiver' && p2pBlobByTransfer[t.transferId]) {
    var mm = findP2pMessage(chat, t);
    if (mm) {
      p2pBlobs[mm.id] = p2pBlobByTransfer[t.transferId];
      delete p2pBlobByTransfer[t.transferId];
      if (t.savedWhere) { markFileSaved(mm.id); mm._autoSaved = true; }
    }
  }
  /* A group member's progress is the fan-out aggregate, stamped by
     stampGroupP2pProgress — never one member's % on the shared row. */
  if (t.groupId) { stampGroupP2pProgress(chat, t.groupId); return; }
  var m = findP2pMessage(chat, t);
  if (!m) return;
  var total = t.meta.fileSize || 0;
  var done = t.role === 'sender' ? t.sentBytes : t.received;
  m.uploadPct = total > 0 ? Math.round(done / total * 100) : 0;
  m.pendingUpload = true;
  m.p2pDirection = t.role === 'sender' ? 'sending' : 'receiving';
}
/* The shared group message shows the whole fan-out: how many
   members have the file ("Sending to 2 of 4…") plus the overall %
   of the bytes still going to members who are actually receiving.
   A member who declined or failed drops out of the % (their share
   will never arrive) but still counts in the "of N" total. */
function stampGroupP2pProgress(chat, groupId) {
  var gs = p2pGroupSends[groupId];
  if (!gs) return;
  var m = findGroupP2pMessage(chat, groupId);
  if (!m) return;
  var delivered = 0;
  var active = Object.keys(gs.members).filter(function (u) {
    if (gs.members[u].status === 'delivered') delivered++;
    return gs.members[u].status !== 'declined' && gs.members[u].status !== 'failed';
  });
  var total = (gs.meta.fileSize || 0) * active.length;
  var sent = 0;
  active.forEach(function (u) { sent += gs.members[u].sentBytes || 0; });
  m.uploadPct = total > 0 ? Math.round(sent / total * 100) : 0;
  m.pendingUpload = gs.doneCount < gs.onlineCount;
  m.p2pDirection = 'sending';
  m.p2pGroupLabel = gs.doneCount < gs.onlineCount ? 'Sending to ' + delivered + ' of ' + gs.onlineCount + '… ' : null;
}
/* One member of a group send reached a terminal state (delivered,
   declined, failed). Idempotent — a member is counted once. When
   every online member is terminal, the bubble closes and the sender
   hears plainly how many got it. */
function markGroupMemberDone(t, status) {
  var gs = t.groupId ? p2pGroupSends[t.groupId] : null;
  if (!gs || !gs.members[t.peerUid]) return;
  var mem = gs.members[t.peerUid];
  if (mem.status === 'delivered' || mem.status === 'declined' || mem.status === 'failed') return;
  mem.status = status;
  gs.doneCount++;
  var chat = getChat(gs.chatId);
  if (!chat) return;
  stampGroupP2pProgress(chat, gs.groupId);
  renderUploadChat(chat);
  if (gs.doneCount >= gs.onlineCount) {
    var delivered = Object.keys(gs.members).filter(function (u) { return gs.members[u].status === 'delivered'; }).length;
    var m = findGroupP2pMessage(chat, gs.groupId);
    if (m) {
      m.pendingUpload = false;
      if (delivered > 0) {
        m.p2pStatus = 'delivered';
        if (window.KsriFirebase && window.KsriFirebase.updateMessageFields) {
          window.KsriFirebase.updateMessageFields(gs.chatId, m.id, { p2pStatus: 'delivered' }).catch(function () { /* best effort */ });
        }
      }
    }
    toast(delivered === gs.onlineCount ? 'File sent' : delivered > 0 ? 'File sent to ' + delivered + ' of ' + gs.onlineCount : 'No one received the file.');
    delete p2pGroupSends[gs.groupId];
  }
}
function stampAllP2pProgress(chat) {
  if (!chat) return;
  Object.keys(p2pTransfers).forEach(function (id) {
    var t = p2pTransfers[id];
    if (t.chatId === chat.id) stampP2pProgress(chat, t);
  });
}
function onP2pProgress(t) {
  var chat = getChat(t.chatId); if (!chat) return;
  /* A group member's bytes feed the fan-out aggregate. */
  if (t.groupId && t.role === 'sender') {
    var gs = p2pGroupSends[t.groupId];
    if (gs && gs.members[t.peerUid]) gs.members[t.peerUid].sentBytes = t.sentBytes;
  }
  var now = Date.now();
  var total = t.meta.fileSize || 0;
  var done = t.role === 'sender' ? t.sentBytes : t.received;
  /* Throttle re-renders to at most one every 200 ms — chunks arrive
     many times a second. The final chunk always renders. */
  if (now - (t.lastRender || 0) < 200 && done < total) return;
  t.lastRender = now;
  stampP2pProgress(chat, t);
  renderUploadChat(chat);
}
function clearP2pExpiry(t) {
  if (t.expiryTimer) { try { clearTimeout(t.expiryTimer); } catch (e) { /* ignore */ } t.expiryTimer = null; }
}
function startP2pExpiry(t) {
  clearP2pExpiry(t);
  t.expiryTimer = setTimeout(function () {
    if (t.ended || t.answered) return;
    t.ended = true;
    if (window.KsriFirebase) window.KsriFirebase.endTransfer(t.transferId, 'expired').catch(function () { /* best effort */ });
    if (t.groupId) {
      toast((t.peerName || 'They') + ' did not answer — they may be offline.');
      markGroupMemberDone(t, 'failed');
      cleanupP2pTransfer(t);
      return;
    }
    toast("No answer — they may be offline. Try again when they're online.");
    cleanupP2pTransfer(t);
  }, transferOfferTimeoutMs());
}
/* Sender: create the transfer doc, write the chat message first (so
   the file shows immediately), then the offer. The receiver answers
   through the transfer doc; ICE flows through the candidates
   subcollection, exactly like a call. */
function startP2pFileSend(chat, meta, file, viewOnce) {
  return startP2pFileSendTo(chat, meta, file, chat.otherUid, chat.name, null, viewOnce);
}
/* Group fan-out: one transfer per ONLINE member of a real group,
   reusing the same engine per member. The message is written once
   with the file metadata (tagged p2pGroupId); each member's
   progress feeds the shared bubble. Offline members are skipped
   with one plain toast naming them — they will miss this file. */
function startP2pGroupSend(chat, meta, file) {
  if (!p2pSupported()) {
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  var members = realGroupMembers(chat);
  var online = [], offline = [];
  members.forEach(function (u) {
    (isProfileOnline(realUserCache[u]) ? online : offline).push(u);
  });
  offline.forEach(function (u) {
    toast(groupPeerName(u) + ' is offline — they\'ll miss this file');
  });
  if (!online.length) {
    toastError('No one in this group is online — direct transfer needs them online. Try again when they\'re online.');
    return;
  }
  var groupId = uid();
  var gs = { groupId: groupId, chatId: chat.id, meta: meta, file: file, members: {}, onlineCount: online.length, doneCount: 0 };
  online.forEach(function (u) { gs.members[u] = { transferId: null, status: 'sending', sentBytes: 0 }; });
  p2pGroupSends[groupId] = gs;
  sendFileMessage(chat, meta, null, null, { status: 'sending', groupId: groupId });
  online.forEach(function (u) { startP2pFileSendTo(chat, meta, file, u, groupPeerName(u), groupId); });
}
/* One peer, one transfer — the 1:1 send, or one leg of a group
   fan-out (groupId set). A group leg writes no message of its own:
   the fan-out already wrote the one shared message. */
function startP2pFileSendTo(chat, meta, file, peerUid, peerName, groupId, viewOnce) {
  if (!p2pSupported()) {
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  var pc = newPeerConnection();
  if (!pc) {
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  var t = {
    transferId: null, chatId: chat.id, peerUid: peerUid, peerName: peerName,
    role: 'sender', pc: pc, dc: null, file: file, meta: Object.assign({}, meta, { viewOnce: !!viewOnce }),
    sentBytes: 0, received: 0, chunks: [], seenCandidates: {},
    answered: false, connected: false, ended: false, groupId: groupId || null,
    expiryTimer: null, unsubs: [], lastRender: 0, headerSent: false, chunkingWaiting: false
  };
  var dc;
  try {
    dc = pc.createDataChannel('ksri-file');
    dc.binaryType = 'arraybuffer';
    try { dc.bufferedAmountLowThreshold = P2P_BUFFERED_LOW; } catch (e) { /* older WebView */ }
  } catch (e) {
    try { pc.close(); } catch (e2) { /* ignore */ }
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  t.dc = dc;
  wireTransferConnection(t);
  dc.onopen = function () { sendP2pChunks(t); };
  dc.onclose = function () {
    if (!t.ended && t.sentBytes < (file.size || 0)) failP2pTransfer(t, 'Transfer interrupted — the connection closed. Try again.');
  };
  dc.onerror = function () {
    if (!t.ended) failP2pTransfer(t, 'Transfer failed. Check your connection and try again.');
  };
  var tmeta = groupId ? Object.assign({}, t.meta, { groupId: groupId }) : t.meta;
  window.KsriFirebase.createTransfer(peerUid, chat.id, tmeta).then(function (transferId) {
    t.transferId = transferId;
    p2pTransfers[transferId] = t;
    if (groupId) {
      var gs = p2pGroupSends[groupId];
      if (gs && gs.members[peerUid]) gs.members[peerUid].transferId = transferId;
    } else {
      sendFileMessage(chat, meta, null, null, { transferId: transferId, status: 'sending' }, !!viewOnce);
    }
    return pc.createOffer();
  }).then(function (offer) {
    return pc.setLocalDescription(offer).then(function () { return offer; });
  }).then(function (offer) {
    return window.KsriFirebase.updateTransferOffer(t.transferId, offer);
  }).then(function () {
    startP2pExpiry(t);
    t.unsubs.push(window.KsriFirebase.listenToTransfer(t.transferId, function (doc, err) { onTransferDoc(t, doc, err); }));
    t.unsubs.push(window.KsriFirebase.listenToTransferCandidates(t.transferId, function (docs) { addTransferCandidates(t, docs); }));
  }).catch(function (e) {
    failP2pTransfer(t, 'Could not start the transfer: ' + plainError(e));
  });
}
/* Sender: header, then 16 KB chunks with backpressure, then the done
   marker. Reads one slice at a time so a 500 MB file never sits
   whole in memory. Starts at t.sentBytes — which is the receiver's
   resumeFrom when this is a re-send, so a resumed transfer seeks
   straight to the bytes the receiver already has. The channel can
   only open once the answer is set as the remote description, but
   if it ever opens first, wait for the answer so the seek is known
   before the first chunk leaves. */
function sendP2pChunks(t) {
  var dc = t.dc, file = t.file;
  if (!dc || dc.readyState !== 'open' || t.ended) return;
  if (!t.answered) { t.chunkingWaiting = true; return; }
  if (!t.headerSent) {
    try {
      dc.send(JSON.stringify({ type: 'header', transferId: t.transferId, fileName: t.meta.fileName, fileSize: t.meta.fileSize, fileType: t.meta.fileType, fileKind: t.meta.fileKind, resumeFrom: t.sentBytes, viewOnce: !!t.meta.viewOnce }));
    } catch (e) { failP2pTransfer(t, 'Transfer failed. Check your connection and try again.'); return; }
    t.headerSent = true;
  }
  var offset = t.sentBytes;
  var step = function () {
    if (t.ended || !t.dc || t.dc.readyState !== 'open') return;
    if (offset >= file.size) {
      try { dc.send(JSON.stringify({ type: 'done', transferId: t.transferId })); }
      catch (e) { failP2pTransfer(t, 'Transfer failed. Check your connection and try again.'); return; }
      finishP2pSend(t);
      return;
    }
    /* Backpressure: the channel buffers faster than the network
       drains it — wait for it to drain instead of queueing the
       whole file in memory. */
    if (dc.bufferedAmount > P2P_BUFFERED_MAX) { waitForBufferLow(dc).then(step); return; }
    var end = Math.min(offset + P2P_CHUNK_BYTES, file.size);
    var slice = null;
    try { slice = file.slice(offset, end); } catch (e) { failP2pTransfer(t, 'Could not read that file — try again.'); return; }
    if (!slice || typeof slice.arrayBuffer !== 'function') { failP2pTransfer(t, 'Could not read that file — try again.'); return; }
    slice.arrayBuffer().then(function (buf) {
      if (t.ended) return;
      try { dc.send(buf); } catch (e) { failP2pTransfer(t, 'Transfer failed. Check your connection and try again.'); return; }
      offset += buf.byteLength || 0;
      t.sentBytes = offset;
      onP2pProgress(t);
      step();
    }).catch(function () { failP2pTransfer(t, 'Could not read that file — try again.'); });
  };
  step();
}
function waitForBufferLow(dc) {
  return new Promise(function (resolve) {
    var done = false;
    var finish = function () { if (done) return; done = true; resolve(); };
    var prev = dc.onbufferedamountlow;
    dc.onbufferedamountlow = function () {
      if (typeof prev === 'function') { try { prev(); } catch (e) { /* ignore */ } }
      finish();
    };
    /* Never stall forever on a channel that never fires the event. */
    setTimeout(finish, 2000);
  });
}
/* Sender: the done marker is sent — wait for the channel to drain so
   the last chunks actually leave, then mark the message delivered
   and close up. (No ack in v1: the ordered reliable channel + the
   drain is the delivery guarantee.) */
function finishP2pSend(t) {
  if (t.ended) return;
  var waited = 0;
  var drain = function () {
    if (t.ended) return;
    if (!t.dc || t.dc.bufferedAmount === 0 || waited >= 10000) { complete(); return; }
    waited += 100;
    setTimeout(drain, 100);
  };
  var complete = function () {
    if (t.ended) return;
    t.ended = true;
    clearP2pExpiry(t);
    if (window.KsriFirebase) window.KsriFirebase.endTransfer(t.transferId, 'done').catch(function () { /* best effort */ });
    /* A group leg counts toward the fan-out aggregate — the shared
       message and the closing toast belong to the whole send. */
    if (t.groupId) { markGroupMemberDone(t, 'delivered'); closeP2pTransfer(t); return; }
    var chat = getChat(t.chatId);
    var m = chat ? chat.messages.find(function (x) { return x.p2pTransferId === t.transferId; }) : null;
    if (m) {
      m.p2pStatus = 'delivered';
      m.pendingUpload = false;
      if (window.KsriFirebase && window.KsriFirebase.updateMessageFields) {
        window.KsriFirebase.updateMessageFields(t.chatId, m.id, { p2pStatus: 'delivered' }).catch(function () { /* best effort */ });
      }
    }
    closeP2pTransfer(t);
    toast(t.meta && t.meta.viewOnce ? 'View-once video sent' : 'File sent');
    if (chat) renderUploadChat(chat);
  };
  drain();
}
function onTransferDoc(t, doc, err) {
  if (t.ended) return;
  if (err) { failP2pTransfer(t, 'Transfer failed: ' + plainError(err)); return; }
  if (!doc) { failP2pTransfer(t, 'Transfer ended.'); return; }
  if (doc.status === 'declined') {
    t.ended = true;
    clearP2pExpiry(t);
    if (t.groupId) {
      /* One member declining never touches the others. */
      toast((t.peerName || 'They') + ' declined the file.');
      markGroupMemberDone(t, 'declined');
      cleanupP2pTransfer(t);
      return;
    }
    toast('They declined the file.');
    cleanupP2pTransfer(t);
    return;
  }
  if (doc.status === 'failed' || doc.status === 'expired') {
    t.ended = true;
    clearP2pExpiry(t);
    if (t.groupId) {
      toast((t.peerName || 'They') + ' did not get the file.');
      markGroupMemberDone(t, 'failed');
      cleanupP2pTransfer(t);
      return;
    }
    toastError(doc.status === 'expired' ? "No answer — they may be offline. Try again when they're online." : 'Transfer failed. Check your connection and try again.');
    cleanupP2pTransfer(t);
    return;
  }
  if (doc.status === 'done') {
    /* The other side finished first — close up quietly. */
    t.ended = true;
    clearP2pExpiry(t);
    if (t.groupId) markGroupMemberDone(t, 'delivered');
    cleanupP2pTransfer(t);
    return;
  }
  if (doc.answer && !t.answered) {
    t.answered = true;
    clearP2pExpiry(t);
    /* Resume: the receiver already holds the first resumeFrom bytes
       of this file — seek there before chunking (see sendP2pChunks,
       which starts at t.sentBytes). */
    if (typeof doc.resumeFrom === 'number' && doc.resumeFrom > 0 && doc.resumeFrom < (t.meta.fileSize || 0)) {
      t.sentBytes = doc.resumeFrom;
    }
    t.pc.setRemoteDescription(doc.answer).catch(function () {
      failP2pTransfer(t, 'Could not connect for the transfer. Check your connection and try again.');
    });
    if (t.chunkingWaiting && t.dc && t.dc.readyState === 'open') {
      t.chunkingWaiting = false;
      sendP2pChunks(t);
    }
  }
}
function failP2pTransfer(t, message) {
  if (t.ended) return;
  t.ended = true;
  clearP2pExpiry(t);
  /* A receiver that got part of the file keeps it for this session
     — a re-send of the same file resumes from these bytes instead
     of starting over. */
  if (t.role === 'receiver' && t.received > 0 && t.received < (t.meta.fileSize || 0) && t.chunks && t.chunks.length) {
    p2pPartialPut(t.peerUid, t.meta, t.chunks, t.received);
  }
  if (t.transferId && window.KsriFirebase && window.KsriFirebase.endTransfer) {
    window.KsriFirebase.endTransfer(t.transferId, 'failed').catch(function () { /* best effort */ });
  }
  if (t.groupId && t.role === 'sender') toast((t.peerName || 'They') + ' did not get the file.');
  else toastError(message || 'Transfer failed. Check your connection and try again.');
  if (t.groupId) markGroupMemberDone(t, 'failed');
  cleanupP2pTransfer(t);
}
/* Drop the progress stamp from the message (the file row stays) and
   re-render wherever the chat is open, then close the connection.
   A group leg never clears the shared message's stamp — the
   fan-out aggregate owns it until every member is terminal. */
function cleanupP2pTransfer(t) {
  var chat = t.chatId ? getChat(t.chatId) : null;
  if (chat && !t.groupId) {
    var m = chat.messages.find(function (x) { return x.p2pTransferId === t.transferId; });
    if (m) m.pendingUpload = false;
    renderUploadChat(chat);
  } else if (chat) {
    renderUploadChat(chat);
  }
  closeP2pTransfer(t);
}
function closeP2pTransfer(t) {
  if (t.unsubs) t.unsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
  t.unsubs = [];
  try { if (t.dc) t.dc.close(); } catch (e) { /* ignore */ }
  try { if (t.pc) t.pc.close(); } catch (e) { /* ignore */ }
  if (t.transferId && p2pTransfers[t.transferId] === t) delete p2pTransfers[t.transferId];
}
/* ---------- INCOMING DIRECT TRANSFERS ---------- */
function startIncomingTransferListener() {
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.user) return;
  if (!window.KsriFirebase.listenForIncomingTransfers) return;
  stopIncomingTransferListener();
  try {
    incomingTransferUnsub = window.KsriFirebase.listenForIncomingTransfers(function (docs, err) {
      /* A listener error used to kill incoming calls silently for the
         whole session — transfers retry the same way, up to 5 times. */
      if (err || !docs) {
        incomingTransferUnsub = null;
        if (incomingTransferRetries < 5) {
          incomingTransferRetries++;
          if (incomingTransferRetryTimer) { try { clearTimeout(incomingTransferRetryTimer); } catch (e) { /* ignore */ } }
          incomingTransferRetryTimer = setTimeout(function () {
            incomingTransferRetryTimer = null;
            var n = incomingTransferRetries; /* stop() inside start resets the count — keep it */
            startIncomingTransferListener();
            incomingTransferRetries = n;
          }, incomingRetryMs());
        }
        return;
      }
      incomingTransferRetries = 0;
      /* The sender's offer expired or was withdrawn while the prompt
         was on screen: dismiss it. */
      if (incomingTransferShown && !docs.some(function (d) { return d && d._id === incomingTransferShown; })) {
        dismissIncomingTransfer();
        return;
      }
      docs.forEach(function (doc) {
        if (!doc) return;
        if (doc._id === incomingTransferShown) {
          /* The shown prompt's own snapshot refreshed — the sender
             attaches the offer in a second write, so the first
             snapshot can arrive offer-less. Keep the stored doc
             current so Accept answers the offer that is there now.
             The visible prompt is unchanged (it never shows the
             offer); a different transfer still goes through the
             path below and replaces the prompt as before. */
          incomingTransferDoc = doc;
          return;
        }
        /* No "already handling" skip here: this query only returns
           transfers addressed TO me, and I am never the sender of
           one of those — the sender's own entry lives on their
           phone, not in this list. */
        incomingTransferShown = doc._id;
        showIncomingTransfer(doc);
      });
    });
  } catch (e) { /* best effort */ }
}
function stopIncomingTransferListener() {
  if (incomingTransferRetryTimer) { try { clearTimeout(incomingTransferRetryTimer); } catch (e) { /* ignore */ } incomingTransferRetryTimer = null; }
  incomingTransferRetries = 0;
  if (incomingTransferUnsub) { try { incomingTransferUnsub(); } catch (e) { /* ignore */ } incomingTransferUnsub = null; }
  incomingTransferShown = null;
  incomingTransferDoc = null;
}
function dismissIncomingTransfer() {
  incomingTransferShown = null;
  incomingTransferDoc = null;
  closeModal();
}
function showIncomingTransfer(doc) {
  incomingTransferDoc = doc;
  var name = (realUserCache[doc.from] && realUserCache[doc.from].displayName) || 'Unknown sender';
  var size = doc.fileSize ? formatFileSize(doc.fileSize) : '';
  /* A re-send of a file that broke mid-way resumes from the bytes
     already held — say so in the prompt. */
  var resumeFrom = p2pResumeFrom(doc);
  var resumeNote = resumeFrom > 0 && doc.fileSize
    ? ' · resumes from ' + Math.round(resumeFrom / doc.fileSize * 100) + '%'
    : '';
  /* The modal sits under the call screen (z-60) — lift this prompt
     above it so a file can be accepted during a call too. */
  openModal(
    avatarHtml((realUserCache[doc.from] && realUserCache[doc.from].avatarColor) || '#29B6F6', name, photoForUid(doc.from), 'call-avatar') +
    '<h3 style="margin-top:12px">' + esc(name) + ' wants to send you ' + (doc.viewOnce ? 'a view-once video' : 'a file') + '</h3>' +
    '<p><b>' + esc(doc.fileName || 'File') + '</b>' + (size ? ' · ' + esc(size) : '') + esc(resumeNote) + '</p>' +
    (doc.viewOnce
      ? '<p class="muted small">View once — it disappears after you view it and is never saved to your phone. Both phones must stay online until it arrives.</p>'
      : '<p class="muted small">Direct transfer — both phones must stay online until it finishes. The file is saved to Documents/Ksri when it arrives.</p>') +
    '<div class="modal-actions"><button class="btn-outline" onclick="declineTransfer(\'' + doc._id + '\')">Decline</button>' +
    '<button class="btn-primary" onclick="acceptTransfer(\'' + doc._id + '\')">Accept</button></div>');
  $('modal').classList.add('modal-above-call');
  /* Resolve the sender's name (async) — the prompt updates when it loads. */
  if (!realUserCache[doc.from] && window.KsriFirebase) {
    window.KsriFirebase.getUserProfile(doc.from).then(function (p) {
      if (!p) return;
      realUserCache[doc.from] = p;
      if (incomingTransferShown === doc._id) showIncomingTransfer(doc);
    }).catch(function () { /* name stays generic */ });
  }
}
function declineTransfer(transferId) {
  closeModal();
  incomingTransferShown = null;
  incomingTransferDoc = null;
  if (window.KsriFirebase) window.KsriFirebase.declineTransfer(transferId).catch(function () { /* best effort */ });
  toast('Transfer declined');
}
function acceptTransfer(transferId) {
  closeModal();
  var doc = incomingTransferDoc;
  incomingTransferShown = null;
  incomingTransferDoc = null;
  if (!doc || doc._id !== transferId || (doc.status && doc.status !== 'offered')) {
    toastError('That transfer is no longer available.');
    return;
  }
  if (!p2pSupported()) {
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  var pc = newPeerConnection();
  if (!pc) {
    toastError('Direct transfer is not supported in this WebView — use the installed app.');
    return;
  }
  /* Resume: a partial of this exact file from this sender is already
     held — adopt its chunks and tell the sender where to seek, via
     the transfer doc (resumeFrom). The partial is live in this
     transfer now, so it leaves the stash. */
  var partial = p2pPartialGet(doc.from, doc.fileName, doc.fileSize);
  var resumeFrom = partial ? partial.receivedBytes : 0;
  if (partial) p2pPartialDrop(doc.from, doc.fileName, doc.fileSize);
  var t = {
    transferId: transferId, chatId: doc.chatId, peerUid: doc.from,
    peerName: (realUserCache[doc.from] && realUserCache[doc.from].displayName) || 'Ksri user',
    role: 'receiver', pc: pc, dc: null, file: null, groupId: doc.groupId || null,
    meta: { fileName: doc.fileName, fileSize: doc.fileSize, fileType: doc.fileType, fileKind: doc.fileKind, viewOnce: !!doc.viewOnce },
    sentBytes: 0, received: resumeFrom, chunks: partial ? partial.chunks : [], seenCandidates: {},
    answered: false, connected: false, ended: false,
    expiryTimer: null, unsubs: [], lastRender: 0, headerSeen: false, savedWhere: null
  };
  p2pTransfers[transferId] = t;
  wireTransferConnection(t);
  pc.ondatachannel = function (e) {
    var ch = e && e.channel;
    if (!ch) return;
    t.dc = ch;
    onTransferDataChannel(t, ch);
  };
  /* The offer lives on the transfer doc — apply it, then answer.
     The sender writes the doc first and attaches the offer in a
     second write, so the invite can reach the receiver before the
     offer lands — and the stored invite snapshot used to never
     refresh. Never answer without a remote offer: a fresh peer
     connection in 'stable' state throws on createAnswer ("cannot
     create an answer in a state other than have-remote-offer").
     If the offer is not on the doc yet, wait for it on the live
     doc instead. */
  function answerWithOffer(offer) {
    pc.setRemoteDescription(offer).then(function () { return pc.createAnswer(); }).then(function (answer) {
      return pc.setLocalDescription(answer).then(function () { return answer; });
    }).then(function (answer) {
      return window.KsriFirebase.answerTransfer(transferId, answer, resumeFrom);
    }).then(function () {
      t.answered = true;
      t.unsubs.push(window.KsriFirebase.listenToTransfer(transferId, function (d, err) { onTransferDoc(t, d, err); }));
      t.unsubs.push(window.KsriFirebase.listenToTransferCandidates(transferId, function (docs) { addTransferCandidates(t, docs); }));
    }).catch(function (e) {
      failP2pTransfer(t, 'Could not accept the transfer: ' + plainError(e));
    });
  }
  if (doc.offer) {
    answerWithOffer(doc.offer);
    return;
  }
  /* No offer on the snapshot yet — wait for it on the live doc.
     Well under the sender's 60 s offer expiry, so the transfer is
     still 'offered' when this gives up. */
  var offerWaited = false;
  var offerWaitUnsub = null;
  var offerWaitTimer = setTimeout(function () {
    if (offerWaited) return;
    offerWaited = true;
    if (offerWaitUnsub) { try { offerWaitUnsub(); } catch (e) { /* ignore */ } }
    failP2pTransfer(t, "The sender's offer never arrived — ask them to send the file again.");
  }, transferOfferWaitMs());
  offerWaitUnsub = window.KsriFirebase.listenToTransfer(transferId, function (d, err) {
    if (offerWaited || t.ended) return;
    if (err) {
      offerWaited = true;
      clearTimeout(offerWaitTimer);
      failP2pTransfer(t, 'Could not accept the transfer: ' + plainError(err));
      return;
    }
    if (!d || (d.status && d.status !== 'offered')) {
      /* Withdrawn, declined or expired while waiting — give up
         plainly instead of answering a dead transfer. */
      offerWaited = true;
      clearTimeout(offerWaitTimer);
      failP2pTransfer(t, 'That transfer is no longer available.');
      return;
    }
    if (d.offer) {
      offerWaited = true;
      clearTimeout(offerWaitTimer);
      if (offerWaitUnsub) { try { offerWaitUnsub(); } catch (e) { /* ignore */ } }
      answerWithOffer(d.offer);
    }
    /* Still no offer — keep waiting until the timer gives up. */
  });
  t.unsubs.push(function () { try { if (offerWaitUnsub) offerWaitUnsub(); } catch (e) { /* ignore */ } });
}
function onTransferDataChannel(t, dc) {
  dc.binaryType = 'arraybuffer';
  dc.onmessage = function (e) {
    if (t.ended) return;
    var data = e && e.data;
    if (typeof data === 'string') {
      var msg = null;
      try { msg = JSON.parse(data); } catch (err) { /* ignore */ }
      if (!msg || msg.transferId !== t.transferId) return;
      if (msg.type === 'header') {
        if (t.headerSeen) return;
        t.headerSeen = true;
        /* Trust the header for the file details — it mirrors the doc. */
        t.meta = { fileName: msg.fileName || t.meta.fileName, fileSize: msg.fileSize || t.meta.fileSize, fileType: msg.fileType || '', fileKind: msg.fileKind || t.meta.fileKind, viewOnce: !!(msg.viewOnce || t.meta.viewOnce) };
        return;
      }
      if (msg.type === 'done') { finishP2pReceive(t); return; }
      return;
    }
    if (!data) return;
    /* Some WebViews deliver Blobs even with binaryType arraybuffer. */
    if (typeof data.arrayBuffer === 'function' && typeof data.byteLength === 'undefined') {
      data.arrayBuffer().then(function (buf) {
        if (t.ended) return;
        t.chunks.push(buf);
        t.received += buf.byteLength || 0;
        onP2pProgress(t);
      });
      return;
    }
    t.chunks.push(data);
    t.received += data.byteLength || 0;
    onP2pProgress(t);
  };
  dc.onclose = function () {
    if (!t.ended && t.received < (t.meta.fileSize || 0)) failP2pTransfer(t, 'Transfer interrupted — the connection closed. Ask them to send it again.');
  };
  dc.onerror = function () {
    if (!t.ended) failP2pTransfer(t, 'Transfer failed. Check your connection and try again.');
  };
}
function finishP2pReceive(t) {
  if (t.ended) return;
  var blob = null;
  try { blob = new Blob(t.chunks, { type: t.meta.fileType || 'application/octet-stream' }); } catch (e) { blob = null; }
  if (!blob) { failP2pTransfer(t, 'Could not assemble the received file. Ask them to send it again.'); return; }
  t.ended = true;
  clearP2pExpiry(t);
  var url = null;
  try { if (typeof URL !== 'undefined' && URL.createObjectURL) url = URL.createObjectURL(blob); } catch (e) { url = null; }
  var chat = getChat(t.chatId);
  var m = findP2pMessage(chat, t);
  var entry = { blob: blob, url: url, fileName: t.meta.fileName, fileSize: t.meta.fileSize };
  if (m) { p2pBlobs[m.id] = entry; m.p2pStatus = 'delivered'; m.pendingUpload = false; }
  else { p2pBlobByTransfer[t.transferId] = entry; }
  /* The file is whole now — no partial of it may linger for a later
     re-send of the same file. */
  p2pPartialDrop(t.peerUid, t.meta.fileName, t.meta.fileSize);
  /* View-once video: NO durable copy — it must never land in
     Documents/Ksri (or the cache). The blob plays once from memory
     and is dropped when viewed (see markViewOnceViewed). */
  if (t.meta && t.meta.viewOnce) {
    if (window.KsriFirebase) window.KsriFirebase.endTransfer(t.transferId, 'done').catch(function () { /* best effort */ });
    closeP2pTransfer(t);
    toast('View-once video received — tap to view it once');
    if (chat) renderUploadChat(chat);
    return;
  }
  /* Durable copy: Documents/Ksri, same folder + dedupe as received
     attachments (markFileSaved). On the web there is no silent save —
     the blob plays in the chat and Save downloads it. */
  saveP2pBlob(chat, m, blob, t.meta).then(function (where) {
    t.savedWhere = where;
    if (m && where) { markFileSaved(m.id); m._autoSaved = true; }
    if (window.KsriFirebase) window.KsriFirebase.endTransfer(t.transferId, 'done').catch(function () { /* best effort */ });
    closeP2pTransfer(t);
    toast(where === 'documents' ? 'File received — saved to Documents/Ksri' : where === 'cache' ? 'File received — saved to app storage' : 'File received');
    if (chat) renderUploadChat(chat);
  });
}
/* Write one received direct-transfer blob to the phone. Returns a
   promise of 'documents' | 'cache' | null — the same destinations as
   saveAttachmentBytes, but from a Blob instead of a data URL. */
function saveP2pBlob(chat, m, blob, meta) {
  var native = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
  var Filesystem = native ? getCapacitorPlugin('Filesystem') : null;
  if (!native || !Filesystem) return Promise.resolve(null);
  return new Promise(function (resolve) {
    if (typeof FileReader === 'undefined') { resolve(null); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var base64 = String(reader.result || '').split(',')[1] || '';
      if (!base64) { resolve(null); return; }
      var name = safeFileName((meta && meta.fileName) || 'file');
      Filesystem.writeFile({ path: 'Ksri/' + name, data: base64, directory: 'DOCUMENTS', recursive: true }).then(function () {
        resolve('documents');
      }).catch(function () {
        Filesystem.writeFile({ path: name, data: base64, directory: 'CACHE' }).then(function () {
          resolve('cache');
        }).catch(function () { resolve(null); });
      });
    };
    reader.onerror = function () { resolve(null); };
    try { reader.readAsDataURL(blob); } catch (e) { resolve(null); }
  });
}
/* ---------- REAL GROUP CALLS (mesh WebRTC over Firestore) ----------
   One peer connection per pair of members (mesh), signalled through
   groupCalls/{groupCallId} + pairs/{pairId} + candidates (firebase.js).
   Signalling model (see docs/GROUP_CALLS.md):
   - The caller (host) creates the groupCalls doc with status 'ringing'
     and members { uid: 'ringing' | 'joined' | 'declined' | 'left' }.
   - Every other member gets an incoming group-call prompt via
     listenForIncomingGroupCalls. Accept joins the mesh; Decline marks
     them declined and the call carries on without them.
   - Offerer rule: for a pair, the member with the lexicographically
     LARGER uid creates the offer, once both members are 'joined'.
     The other side answers any offer addressed to it. Each pair gets
     exactly one offer, no race.
   - The host's End ends the call for everyone (status 'ended'); a
     member leaving marks themselves 'left', closes their pcs, and the
     rest continue. Max 5 participants including the caller.
   - The same ICE config as the 1:1 calls (Google STUN + Metered TURN)
     and the same playRemoteMedia for remote streams — but a
     LONGER media timeout per peer (30s, groupMediaTimeoutMs):
     a group call runs several peer connections at once, and a
     pair that would connect at 20-30s must not be failed at the
     1:1 mark of 15s. A peer that fails gets exactly ONE automatic
     retry (retryGroupPeer): a fresh pc + a fresh offer on the same
     pair doc with a bumped `attempt` number, which the answerer
     watches and re-answers. A transient 'disconnected' before
     any media flowed waits a short grace (groupIceGraceMs) and
     tries an ICE restart first. A late connection clears the
     failure. The "N of M in the call" count excludes failed peers. */
var GROUP_CALL_MAX = 5;

/* The real UIDs of a group's members other than me. A group has no
   real members when it is a demo group (participants are demo contacts
   with no uid). Only real groups get a real mesh call. */
function realGroupMembers(chat) {
  if (!chat || !chat.isGroup || !chat.participants) return [];
  var me = myUid();
  return chat.participants.filter(function (u) { return u && u !== me; });
}
/* Pair doc id: the two uids sorted, so both sides agree on one id. */
function groupPairId(a, b) { return 'pair_' + [a, b].sort().join('_'); }
/* Offerer rule (pure, unit-tested): the larger uid offers. */
function groupOffererFor(a, b) { return a > b ? a : b; }
function groupPeerName(uid) {
  if (!uid) return 'Member';
  if (uid === myUid()) return state.user ? state.user.name : 'You';
  var p = realUserCache[uid];
  if (p && p.displayName) return p.displayName;
  return uid.length > 10 ? uid.slice(0, 10) : uid;
}
/* The group admin is the creator: new groups store `admin`, older
   ones do not, and the creator is always the first participant. */
function groupAdminUid(chat) {
  if (!chat) return null;
  if (chat.admin) return chat.admin;
  return (chat.participants || [])[0] || null;
}
/* Online presence (real mode): a profile counts as online only when
   its doc says online AND its lastSeen is fresh — a phone swiped
   away cannot write online:false, so a stale heartbeat means gone.
   Demo chats keep their seeded `online` flag instead. */
var PRESENCE_FRESH_MS = 6 * 60 * 1000;
function presenceMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  if (typeof v === 'number') return v;
  return 0;
}
function isProfileOnline(p) {
  if (!p || p.online !== true) return false;
  return (Date.now() - presenceMillis(p.lastSeen)) < PRESENCE_FRESH_MS;
}
function presenceText(p, uid) {
  var ownerUid = uid || (p && (p.uid || p._id)) || null;
  if (!canSeeLastSeen(ownerUid, p)) return '';
  if (isProfileOnline(p)) return 'online';
  var ms = presenceMillis(p && p.lastSeen);
  return ms ? 'last seen ' + nowTime(ms) : 'last seen recently';
}
function chatIsOnline(c) {
  if (!c) return false;
  if (c.real && !c.isGroup && c.otherUid) return canSeeLastSeen(c.otherUid, realUserCache[c.otherUid]) && isProfileOnline(realUserCache[c.otherUid]);
  return !!c.online;
}
function resolveGroupPeerNames(uids) {
  if (!window.KsriFirebase) return;
  (uids || []).forEach(function (uid) {
    if (!uid || realUserCache[uid]) return;
    window.KsriFirebase.getUserProfile(uid).then(function (p) {
      if (!p) return;
      realUserCache[uid] = p;
      renderGroupCallScreen();
    }).catch(function () { /* name stays a short id */ });
  });
}
function logGroupCallHistory(name, type, dir, durSeconds) {
  var chat = state.chats.find(function (c) { return c.name === name; });
  var dur = durSeconds > 2
    ? ('0' + Math.floor(durSeconds / 60)).slice(-2) + ':' + ('0' + (durSeconds % 60)).slice(-2)
    : 'Missed';
  state.calls.unshift({ id: uid(), name: name, color: chat ? chat.color : '#BC6C4A', type: type, dir: dir, time: Date.now(), duration: dir === 'missed' ? 'Missed' : dur });
  save(); renderCalls();
}

function startRealGroupCall(chat, type) {
  if (!chat || !chat.real || !chat.isGroup) return;
  var others = realGroupMembers(chat);
  if (!others.length) { startCall(chat.name, type, { group: true }); return; }
  if (realGroupCall || realCall) { toast('You are already in a call.'); return; }
  if (!realCallSupported()) { toastError('Calling is not supported in this WebView — use the installed app.'); return; }
  var me = myUid(); if (!me) return;
  var participants = [me].concat(others).slice(0, GROUP_CALL_MAX);
  if (participants.length < 2) { toast('This group has no other members to call.'); return; }
  /* Get the microphone/camera FIRST: if permission is denied the call
     must not start at all — showing "Calling…" with no media was the
     old 1:1 failure. */
  requestMedia(type === 'video' ? 'both' : 'audio').then(function (stream) {
    return window.KsriFirebase.createGroupCall({
      participants: participants, groupChatId: chat.id,
      groupName: chat.name, type: type
    }).then(function (groupCallId) {
      var members = {};
      participants.forEach(function (u) { members[u] = (u === me) ? 'joined' : 'ringing'; });
      realGroupCall = {
        groupCallId: groupCallId, chatId: chat.id, groupName: chat.name,
        type: type, participants: participants, members: members,
        peers: {}, localStream: stream, unsubs: [], role: 'host',
        connected: false, ended: false, remoteEnded: false,
        ringTimeout: null, pairDocs: {}, startedAt: null, mediaFailedToastShown: false
      };
      resolveGroupPeerNames(participants);
      showGroupCallScreen();
      startRingtone('ringback');
      startGroupCallRingTimeout();
      attachGroupCallListeners();
    }).catch(function (e) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      toast('Could not start the group call. ' + plainError(e));
    });
  }).catch(function (err) {
    showMediaDenied(type === 'video' ? 'both' : 'audio', err && err.message ? err.message : 'Microphone/camera unavailable.');
  });
}

/* The host rings back for up to 45s (same budget as the 1:1 ring
   timer) — then only the sound stops. The call itself stays open
   until the host taps End: one member joining is enough, and anyone
   can join late, so there is no "no answer" end for group calls any
   more. The timer is cleared when the call ends. */
function startGroupCallRingTimeout() {
  clearGroupCallRingTimeout();
  var call = realGroupCall; if (!call) return;
  call.ringTimeout = setTimeout(function () {
    if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
    stopRingtone();
  }, ringTimeoutMs());
}
function clearGroupCallRingTimeout() {
  var call = realGroupCall;
  if (call && call.ringTimeout) { try { clearTimeout(call.ringTimeout); } catch (e) { /* ignore */ } call.ringTimeout = null; }
}

function attachGroupCallListeners() {
  var call = realGroupCall; if (!call || !window.KsriFirebase) return;
  var F = window.KsriFirebase;
  call.unsubs.push(F.listenToGroupCall(call.groupCallId, function (data, err) {
    if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
    if (err) { endGroupCallLocal('failed'); toast('Group call failed: ' + plainError(err)); return; }
    if (!data) return;
    if (data.status === 'ended') { endGroupCallLocal('remote-ended'); return; }
    if (data.members) {
      var changed = false;
      Object.keys(data.members).forEach(function (uid) {
        var prev = realGroupCall.members[uid];
        realGroupCall.members[uid] = data.members[uid];
        if (data.members[uid] !== prev) changed = true;
        if (data.members[uid] === 'left' && prev !== 'left') closeGroupPeer(uid);
      });
      /* The 45s ringback-silence timer is NOT cleared when someone
         joins: if their media never connects, the ringback would
         otherwise play forever. It fires once at 45s and only
         silences the ringtone; the call stays open. */
      /* Always (re)check for pairs: a joiner who already marked
         themselves 'joined' locally gets a first snapshot identical
         to local state — no "change", but the offer still has to be
         made. maybeCreateGroupPairs is idempotent (guarded by
         peers[] and pairDocs[]), so running it on every snapshot
         cannot double-offer. */
      maybeCreateGroupPairs();
      if (changed) { resolveGroupPeerNames(call.participants); renderGroupCallScreen(); }
    }
  }));
  call.unsubs.push(F.listenToGroupPairs(call.groupCallId, function (pairs, err) {
    if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
    /* A dead pairs listener used to fail silently: the old rules
       denied the pairs list query, so no answerer ever saw an
       offer and every pair failed with no message at all. Say so
       plainly now — the call itself stays up for the members who
       did connect. */
    if (err) { toastError('Group call setup failed: ' + plainError(err)); return; }
    (pairs || []).forEach(function (doc) { handleGroupPairDoc(doc); });
  }));
}

/* Offerer side: for every other member who has joined, if I am the
   larger uid I create the pc + offer and write the pair doc. The
   smaller uid only answers (see handleGroupPairDoc) — so each pair
   gets exactly one offer. */
function maybeCreateGroupPairs() {
  var call = realGroupCall; if (!call || !window.KsriFirebase) return;
  var me = myUid(); if (!me) return;
  call.participants.forEach(function (peerUid) {
    if (peerUid === me) return;
    if (call.members[peerUid] !== 'joined') return;
    if (call.peers[peerUid]) return;
    if (call.pairDocs[groupPairId(me, peerUid)]) return;
    if (groupOffererFor(me, peerUid) !== me) {
      /* Not the offerer: the pair doc comes from the other side.
         Create the peer now anyway, so the tile shows "Connecting…"
         (never a blank tile) and the group media timeout is armed —
         if the offer never arrives, the peer fails after the group
         budget and the tile honestly says "Couldn't connect".
         When the offer does arrive, handleGroupPairDoc answers on
         this same peer. */
      ensureGroupPeer(peerUid);
      return;
    }
    var peer = ensureGroupPeer(peerUid);
    if (!peer) return;
    peer.pc.createOffer().then(function (offer) {
      return peer.pc.setLocalDescription(offer).then(function () { return offer; });
    }).then(function (offer) {
      if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
      return window.KsriFirebase.createGroupPair(call.groupCallId, groupPairId(me, peerUid), me, peerUid, offer, peer.attempt || 1);
    }).catch(function () { /* best effort — the pair may arrive from the other side */ });
  });
}

/* One peer connection per pair (mesh). Same ICE config as the 1:1
   calls (Google STUN + Metered TURN), but the group media timeout
   (groupMediaTimeoutMs, 30s) instead of the 1:1 15s. */
function ensureGroupPeer(peerUid, opts) {
  var call = realGroupCall; if (!call) return null;
  if (call.peers[peerUid]) return call.peers[peerUid];
  var pc = newPeerConnection();
  if (!pc) { toastError('Calling is not supported in this WebView — use the installed app.'); return null; }
  opts = opts || {};
  var peer = { pc: pc, remoteStream: null, connected: false, failed: false, seenCandidates: {}, candUnsub: null, timeout: null, offerHandled: false, answerApplied: false, attempt: opts.attempt || 1, retries: opts.retries || 0, offerAttempt: 0, answerAttempt: 0, appliedAnswerSdp: null, iceRestarting: false, graceTimer: null };
  call.peers[peerUid] = peer;
  if (call.localStream) call.localStream.getTracks().forEach(function (t) { try { pc.addTrack(t, call.localStream); } catch (e) { /* old WebView */ } });
  var pairId = groupPairId(myUid(), peerUid);
  pc.onicecandidate = function (e) {
    if (call.peers[peerUid] !== peer) return; /* stale pc after a retry */
    if (e && e.candidate && window.KsriFirebase) {
      window.KsriFirebase.sendGroupPairCandidate(call.groupCallId, pairId, e.candidate).catch(function () { /* best effort */ });
    }
  };
  pc.ontrack = function (e) {
    if (call.peers[peerUid] !== peer) return; /* stale pc after a retry */
    var stream = (e && e.streams && e.streams[0]) || null;
    if (!stream) return;
    peer.remoteStream = stream;
    playRemoteMedia($('group-tile-video-' + peerUid), stream);
    playRemoteMedia($('group-tile-audio-' + peerUid), stream);
    if (callFloated) syncCallFloatVideo();
  };
  /* ICE restart needs a fresh offer: restartIce() fires this, and the
     new offer travels through the pair doc as the single retry —
     see retryGroupPeer. Only the offerer re-offers, and only once. */
  pc.onnegotiationneeded = function () {
    if (call.peers[peerUid] !== peer) return; /* stale pc after a retry */
    if (!peer.iceRestarting || peer.connected || peer.retries >= 1) return;
    if (groupOffererFor(myUid(), peerUid) !== myUid()) return;
    peer.iceRestarting = false;
    if (peer.graceTimer) { clearTimeout(peer.graceTimer); peer.graceTimer = null; }
    retryGroupPeer(peerUid);
  };
  pc.onconnectionstatechange = function () {
    if (!pc || !realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
    if (call.peers[peerUid] !== peer) return; /* stale pc after a retry */
    if (pc.connectionState === 'connected') {
      peer.connected = true;
      /* A late connection clears the failure: the timeout may have
         fired first, or the peer may have been failed and then
         recovered — the tile must show the video, not
         "Couldn't connect". */
      peer.failed = false;
      peer.iceRestarting = false;
      if (peer.timeout) { clearTimeout(peer.timeout); peer.timeout = null; }
      if (peer.graceTimer) { clearTimeout(peer.graceTimer); peer.graceTimer = null; }
      if (!call.connected) { call.connected = true; call.startedAt = Date.now(); startCallTimer(); stopRingtone(); }
      renderGroupCallScreen();
      return;
    }
    if (pc.connectionState === 'failed') {
      if (peer.graceTimer) { clearTimeout(peer.graceTimer); peer.graceTimer = null; }
      peer.iceRestarting = false;
      failGroupPeer(peerUid);
      return;
    }
    if (pc.connectionState === 'disconnected' && !peer.connected) {
      /* Transient flap before any media flowed: wait a short grace
         and try an ICE restart instead of failing at once. If the
         state recovers, the 'connected' branch clears the timer.
         The grace timer is armed BEFORE restartIce() because the
         restart fires onnegotiationneeded synchronously, and the
         retry it triggers must be able to clear this timer. */
      if (peer.graceTimer) return;
      peer.iceRestarting = true;
      peer.graceTimer = setTimeout(function () {
        peer.graceTimer = null;
        peer.iceRestarting = false;
        if (call.peers[peerUid] !== peer || peer.connected) return;
        failGroupPeer(peerUid);
      }, groupIceGraceMs());
      if (pc.restartIce) { try { pc.restartIce(); } catch (e) { /* older WebView */ } }
    }
  };
  /* Per-peer media timeout (group budget, see groupMediaTimeoutMs):
     ICE never connecting must not leave a "Connecting…" tile
     forever. Unlike the 1:1 call, one dead peer does NOT end the
     call — the rest of the group carries on. A timeout is a failure
     like any other: it gets the one retry (see failGroupPeer). */
  peer.timeout = setTimeout(function () {
    if (call.peers[peerUid] !== peer || peer.connected || peer.failed) return;
    failGroupPeer(peerUid);
  }, groupMediaTimeoutMs());
  if (window.KsriFirebase) {
    peer.candUnsub = window.KsriFirebase.listenToGroupPairCandidates(call.groupCallId, pairId, function (docs) {
      if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
      if (call.peers[peerUid] !== peer) return; /* stale pc after a retry */
      (docs || []).forEach(function (d) {
        if (!d || d.from === myUid() || peer.seenCandidates[d._id]) return;
        peer.seenCandidates[d._id] = true;
        try {
          var p = pc.addIceCandidate(d.candidate);
          if (p && p.catch) p.catch(function () { /* stale candidate — ignore */ });
        } catch (e) { /* ignore */ }
      });
    });
  }
  return peer;
}

/* One failure entry for a group peer: timeout, ICE 'failed', or a
   'disconnected' that survived the grace. The offerer gets exactly
   ONE automatic retry (a fresh pc + a fresh offer on the same pair
   doc); the answerer cannot re-offer, so its failure stands until
   the offerer's retry arrives with a new attempt. A second failure
   stays failed, honestly. A peer that HAD connected and then loses
   media fails the same way — media is gone, so the tile must say
   so and the count must drop it (a stale 'failed' from a replaced
   pc can never reach here: the state handlers ignore pcs that are
   no longer the current peer). */
function failGroupPeer(peerUid) {
  var call = realGroupCall; if (!call) return;
  var peer = call.peers[peerUid]; if (!peer || peer.failed) return;
  if (peer.retries < 1 && groupOffererFor(myUid(), peerUid) === myUid()) {
    if (retryGroupPeer(peerUid)) return;
  }
  peer.failed = true;
  peer.connected = false;
  renderGroupCallScreen();
  checkGroupMediaFailed();
}

/* The single retry for a pair: close the dead pc, open a fresh one,
   and write a NEW offer on the SAME pair doc with a bumped attempt
   number (and the old answer cleared). The answerer watches the
   attempt: a new attempt resets its guards and it answers again.
   Same pairId, same candidate subcollection, no glare — only the
   larger uid ever writes offers. Returns false when no retry could
   be started (the caller then marks the peer failed). */
function retryGroupPeer(peerUid) {
  var call = realGroupCall; if (!call || !window.KsriFirebase) return false;
  var me = myUid(); if (!me) return false;
  if (groupOffererFor(me, peerUid) !== me) return false;
  var old = call.peers[peerUid];
  if (!old || old.retries >= 1) return false;
  var attempt = (old.attempt || 1) + 1;
  var retries = (old.retries || 0) + 1;
  var peer = resetGroupPeer(peerUid, { attempt: attempt, retries: retries });
  if (!peer) return false;
  renderGroupCallScreen();
  peer.pc.createOffer().then(function (offer) {
    return peer.pc.setLocalDescription(offer).then(function () { return offer; });
  }).then(function (offer) {
    if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
    return window.KsriFirebase.createGroupPair(call.groupCallId, groupPairId(me, peerUid), me, peerUid, offer, attempt);
  }).catch(function () { /* best effort — the pair may arrive from the other side */ });
  return true;
}

/* Close a peer's pc and open a fresh one for it, carrying the
   attempt/retry counts across. The fresh peer gets a new media
   timeout, a new candidate listener and reset guards. */
function resetGroupPeer(peerUid, opts) {
  var call = realGroupCall; if (!call) return null;
  closeGroupPeer(peerUid, call);
  return ensureGroupPeer(peerUid, opts);
}

/* Pair-doc side: answer an offer addressed to me, or apply the answer
   to my own offer. Pairs between two other members are ignored.
   Attempts: the pair doc carries an `attempt` number (default 1).
   A new attempt means the offerer retried — the old pc is dead, so
   the answerer answers on a fresh pc, and the offerer applies the
   fresh answer. A duplicate delivery of the same attempt is ignored,
   and an answer stamped with an older attempt than my current offer
   is a stale answer and is never applied. */
function handleGroupPairDoc(doc) {
  var call = realGroupCall; if (!call || !doc) return;
  var me = myUid(); if (!me) return;
  if (doc.from !== me && doc.to !== me) return;
  var pairId = doc._id || groupPairId(doc.from, doc.to);
  var peerUid = doc.from === me ? doc.to : doc.from;
  var attempt = doc.attempt || 1;
  call.pairDocs[pairId] = doc;
  if (doc.to === me && doc.offer) {
    var peer = call.peers[peerUid];
    if (peer && peer.offerAttempt && peer.offerAttempt !== attempt) {
      peer = resetGroupPeer(peerUid, { attempt: attempt, retries: peer.retries || 0 });
    }
    if (!peer) peer = ensureGroupPeer(peerUid, { attempt: attempt });
    if (!peer || peer.offerHandled) return;
    peer.offerHandled = true;
    peer.offerAttempt = attempt;
    peer.attempt = attempt;
    peer.pc.setRemoteDescription(doc.offer).then(function () {
      return peer.pc.createAnswer();
    }).then(function (answer) {
      return peer.pc.setLocalDescription(answer).then(function () { return answer; });
    }).then(function (answer) {
      if (!realGroupCall || realGroupCall.groupCallId !== call.groupCallId) return;
      return window.KsriFirebase.answerGroupPair(call.groupCallId, pairId, answer, attempt);
    }).catch(function () { /* best effort */ });
    return;
  }
  if (doc.from === me && doc.answer) {
    var mine = call.peers[peerUid];
    if (!mine) return;
    var ansAttempt = doc.answerAttempt || doc.attempt || 1;
    if (ansAttempt !== mine.attempt) return; /* stale answer for an old attempt */
    var ansSdp = doc.answer && doc.answer.sdp;
    if (mine.answerAttempt === ansAttempt && mine.answerApplied && mine.appliedAnswerSdp === ansSdp) return;
    mine.answerAttempt = ansAttempt;
    mine.answerApplied = true;
    mine.appliedAnswerSdp = ansSdp;
    mine.pc.setRemoteDescription(doc.answer).catch(function () { /* stale answer */ });
  }
}

function closeGroupPeer(uid, call) {
  call = call || realGroupCall; if (!call) return;
  var peer = call.peers[uid]; if (!peer) return;
  delete call.peers[uid];
  if (peer.timeout) { try { clearTimeout(peer.timeout); } catch (e) { /* ignore */ } }
  if (peer.graceTimer) { try { clearTimeout(peer.graceTimer); } catch (e) { /* ignore */ } }
  if (peer.candUnsub) { try { peer.candUnsub(); } catch (e) { /* ignore */ } }
  if (peer.pc) { try { peer.pc.close(); } catch (e) { /* ignore */ } }
}

/* If every attempted peer failed and none connected, say so once —
   the call itself stays up (a late member can still join). */
function checkGroupMediaFailed() {
  var call = realGroupCall; if (!call || call.mediaFailedToastShown) return;
  var peers = Object.keys(call.peers).map(function (u) { return call.peers[u]; });
  if (!peers.length) return;
  var anyConnected = peers.some(function (p) { return p.connected; });
  var allFailed = peers.every(function (p) { return p.failed; });
  if (allFailed && !anyConnected) {
    call.mediaFailedToastShown = true;
    toast('Could not connect to anyone in the group. Check your connection and try again.');
  }
}

/* ---------- GROUP CALL SCREEN ---------- */
function showGroupCallScreen() {
  var call = realGroupCall; if (!call) return;
  var cs = $('call-screen');
  callSeconds = 0;
  var isVideo = call.type === 'video';
  cs.innerHTML = '<button class="call-float-btn" onclick="floatCall()" title="Float call">' + ic('window') + '</button>' +
    '<h2 style="margin-top:6px">' + ic('users') + ' ' + esc(call.groupName) + '</h2>' +
    '<div class="muted" style="color:#F2D3B8">' + (isVideo ? ic('video') + ' Video conference' : ic('phone') + ' Voice conference') + ' · real group call</div>' +
    '<div class="call-timer" id="call-timer">Ringing…</div>' +
    '<div id="group-call-count" class="muted" style="color:#F2D3B8"></div>' +
    '<div class="group-tiles" id="group-tiles"></div>' +
    '<div class="call-controls">' +
    '<button class="call-ctrl" id="group-mute-btn" onclick="toggleGroupCallMute(this)">' + ic('mic-off') + '<small>Mute</small></button>' +
    (isVideo ? '<button class="call-ctrl" id="group-video-btn" onclick="toggleGroupCallVideo(this)">' + ic('video') + '<small>Video</small></button>' : '') +
    (isVideo ? '<button class="call-ctrl" id="group-flip-btn" onclick="flipGroupCallCamera()">' + ic('flip') + '<small>Flip</small></button>' : '') +
    '<button class="call-ctrl" id="group-chat-btn" onclick="openInCallChat()">' + ic('chat') + '<small>Chat</small></button>' +
    '<button class="call-ctrl end" onclick="endGroupCall()">' + ic('phone', 'ic-end') + '<small>End</small></button></div>';
  cs.classList.remove('video-on');
  cs.classList.remove('ringing');
  /* A re-render while floated must not bring the full screen back. */
  if (callFloated) { cs.classList.add('hidden'); } else { cs.classList.remove('hidden'); }
  renderGroupCallScreen();
}
function groupTileHtml(uid, name, isVideo, memberState, isLocal) {
  var call = realGroupCall;
  var peer = (!isLocal && call) ? call.peers[uid] : null;
  var stateText = '';
  if (memberState === 'ringing') stateText = 'Ringing…';
  else if (memberState === 'declined') stateText = 'Declined';
  else if (memberState === 'joined' && peer && peer.failed) stateText = 'Couldn\'t connect';
  /* A joined member whose pair is not set up yet has no peer object
     — that used to render a blank tile with no status at all. It is
     still connecting: say so. (The local tile is exempt: your own
     preview never carries a status line.) */
  else if (memberState === 'joined' && !isLocal && (!peer || !peer.connected)) stateText = 'Connecting…';
  var media = '';
  if (isVideo && memberState === 'joined') {
    media = isLocal
      ? '<video id="group-local-video" class="group-tile-video" autoplay muted playsinline></video>'
      : '<video id="group-tile-video-' + uid + '" class="group-tile-video" autoplay playsinline></video>';
  } else if (!isVideo && memberState === 'joined' && !isLocal) {
    media = '<audio id="group-tile-audio-' + uid + '" autoplay></audio>';
  }
  var showAvatar = !(isVideo && memberState === 'joined');
  var tilePhoto = isLocal ? (state.user && state.user.photo) : photoForUid(uid);
  var tileColor = isLocal ? '#BC6C4A' : '#29B6F6';
  return '<div class="participant-tile' + (memberState === 'declined' ? ' group-tile-dim' : '') + '">' +
    (showAvatar ? avatarHtml(tileColor, name, tilePhoto, '') : '') +
    media +
    '<div class="group-tile-name">' + esc(name) + (isLocal ? ' (you)' : '') + '</div>' +
    (stateText ? '<div class="group-tile-state">' + esc(stateText) + '</div>' : '') +
    '</div>';
}
function renderGroupCallScreen() {
  var call = realGroupCall; if (!call) return;
  var tiles = $('group-tiles'); if (!tiles) return;
  var me = myUid();
  var isVideo = call.type === 'video';
  /* Honest count: a member whose media failed is not "in the call",
     even though their member state is still 'joined'. A member
     still connecting counts — they may yet join. */
  var joined = call.participants.filter(function (u) {
    if (call.members[u] !== 'joined') return false;
    var p = call.peers[u];
    return !(p && p.failed);
  }).length;
  var count = $('group-call-count');
  if (count) count.textContent = joined + ' of ' + call.participants.length + ' in the call';
  if (!call.connected) setCallTimerText(joined > 1 ? 'Connected' : 'Ringing…');
  var html = groupTileHtml('me', state.user ? state.user.name : 'You', isVideo, 'joined', true);
  var n = 1; /* local preview tile counts as one member */
  call.participants.forEach(function (uid) {
    if (uid === me) return;
    var st = call.members[uid] || 'ringing';
    if (st === 'left') return; /* their tile disappears when they leave */
    html += groupTileHtml(uid, groupPeerName(uid), isVideo, st, false);
    n++;
  });
  tiles.innerHTML = html;
  /* Equal-share layout, re-applied on every re-render so joining or
     leaving mid-call reflows the grid (see layoutGroupTiles). */
  layoutGroupTiles(tiles, n);
  /* Rebuilding the tiles destroys the old video/audio elements, so
     every live stream is re-attached (with an explicit play — see
     playRemoteMedia). */
  if (isVideo) {
    var lv = $('group-local-video');
    if (lv && call.localStream) lv.srcObject = call.localStream;
  }
  Object.keys(call.peers).forEach(function (uid) {
    var peer = call.peers[uid];
    if (!peer || !peer.remoteStream) return;
    playRemoteMedia($('group-tile-video-' + uid), peer.remoteStream);
    playRemoteMedia($('group-tile-audio-' + uid), peer.remoteStream);
  });
  /* A peer joining or connecting while floated must reach the float. */
  if (callFloated) syncCallFloatVideo();
}
/* Equal-share tile layout: one grid class per tile count, so every
   member's window takes the same share of the call screen instead of
   a fixed 96px box. 1 fills the screen, 2 is two equal halves, 3-4
   is a 2x2 grid, 5 is a 2x3 grid of equal cells. */
function layoutGroupTiles(el, n) {
  if (!el || !el.classList) return;
  var count = Math.max(1, Math.min(n || 1, 5));
  ['tiles-1', 'tiles-2', 'tiles-3', 'tiles-4', 'tiles-5'].forEach(function (c) { el.classList.remove(c); });
  el.classList.add('tiles-' + count);
}
function toggleGroupCallMute(btn) {
  var call = realGroupCall; if (!call || !call.localStream) return;
  var muted = false;
  call.localStream.getAudioTracks().forEach(function (t) { t.enabled = !t.enabled; muted = !t.enabled; });
  if (btn) btn.classList.toggle('active', muted);
}
function toggleGroupCallVideo(btn) {
  var call = realGroupCall; if (!call || !call.localStream) return;
  var off = false;
  call.localStream.getVideoTracks().forEach(function (t) { t.enabled = !t.enabled; off = !t.enabled; });
  if (btn) btn.classList.toggle('active', off);
}
function flipGroupCallCamera() {
  var call = realGroupCall;
  if (!call || call.type !== 'video' || !call.localStream) return;
  if (call.flipping) return;
  var oldTrack = call.localStream.getVideoTracks ? call.localStream.getVideoTracks()[0] : null;
  if (!oldTrack) { toast('This call has no camera to flip.'); return; }
  var next = (call.facingMode || 'user') === 'user' ? 'environment' : 'user';
  call.flipping = true;
  requestCamera(next).then(function (stream) {
    if (!realGroupCall || realGroupCall !== call || call.ended) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
      call.flipping = false;
      return;
    }
    var newTrack = stream.getVideoTracks && stream.getVideoTracks()[0];
    if (!newTrack) { call.flipping = false; toast('The other camera did not return a video track.'); return; }
    if (!oldTrack.enabled) newTrack.enabled = false;
    /* Mesh call: one sender per peer — replace on every peer, so
       everyone in the conference sees the new camera. */
    Object.keys(call.peers || {}).forEach(function (uid) {
      var peer = call.peers[uid];
      if (!peer || !peer.pc || !peer.pc.getSenders) return;
      var senders = peer.pc.getSenders();
      for (var i = 0; i < senders.length; i++) {
        if (senders[i] && senders[i].track && senders[i].track.kind === 'video') {
          try { senders[i].replaceTrack(newTrack); } catch (e) { /* ignore */ }
        }
      }
    });
    try { call.localStream.removeTrack(oldTrack); } catch (e) { /* ignore */ }
    try { call.localStream.addTrack(newTrack); } catch (e) { /* ignore */ }
    try { oldTrack.stop(); } catch (e) { /* ignore */ }
    call.facingMode = next;
    call.flipping = false;
    toast(next === 'environment' ? 'Back camera 📷' : 'Front camera 🤳');
  }).catch(function (err) {
    call.flipping = false;
    if (err && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) { toast('This phone has only one camera — nothing to flip to.'); return; }
    if (err && err.name === 'NotAllowedError') { showMediaDenied('video', mediaDeniedMessage(err, 'video')); return; }
    toastError('Could not flip the camera: ' + plainError(err));
  });
}

/* Host ends for everyone (status 'ended'); a member just leaves
   (their own state 'left') and the rest continue. */
function endGroupCall() {
  var call = realGroupCall; if (!call) return;
  stopRingtone();
  if (call.role === 'host' && window.KsriFirebase) {
    window.KsriFirebase.endGroupCall(call.groupCallId).catch(function () { /* best effort */ });
  } else if (window.KsriFirebase) {
    window.KsriFirebase.updateGroupCallMember(call.groupCallId, myUid(), 'left').catch(function () { /* best effort */ });
  }
  endGroupCallLocal('ended');
}
function endGroupCallLocal(reason) {
  var call = realGroupCall; if (!call) return;
  stopRingtone();
  clearGroupCallRingTimeout();
  realGroupCall = null;
  hideCallFloat();
  exitPipMode();
  clearInterval(callTimerInt);
  (call.unsubs || []).forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
  Object.keys(call.peers || {}).forEach(function (uid) { closeGroupPeer(uid, call); });
  if (call.localStream) { try { call.localStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } }
  var cs = $('call-screen');
  if (cs) { cs.classList.add('hidden'); cs.innerHTML = ''; }
  var dur = call.startedAt ? Math.floor((Date.now() - call.startedAt) / 1000) : 0;
  if (reason === 'no-answer') logGroupCallHistory(call.groupName, call.type, 'missed', 0);
  else logGroupCallHistory(call.groupName, call.type, call.role === 'host' ? 'outgoing' : 'incoming', dur);
}

/* ---------- INCOMING GROUP CALLS ---------- */
function startIncomingGroupCallListener() {
  stopIncomingGroupCallListener();
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.user) return;
  try {
    incomingGroupCallUnsub = window.KsriFirebase.listenForIncomingGroupCalls(function (docs, err) {
      if (err || !docs) return;
      var me = myUid();
      /* The host ended the call before we answered: the ringing doc
         left the list while its prompt was still on screen. */
      if (incomingGroupCallShown && !docs.some(function (d) { return d && d._id === incomingGroupCallShown; })) {
        var gone = incomingGroupCallDoc;
        dismissIncomingGroupCall();
        if (gone) logGroupCallHistory(gone.groupName || 'Group', gone.type || 'voice', 'missed', 0);
        return;
      }
      docs.forEach(function (doc) {
        if (!doc || doc._id === incomingGroupCallShown) return;
        if (doc.hostUid === me) return; /* my own call, echoed back */
        if (!doc.members || doc.members[me] !== 'ringing') return;
        if (!ringingDocFresh(doc, RINGING_GROUP_CALL_FRESH_MS)) return; /* dead host, doc stuck ringing */
        if (realGroupCall || realCall) {
          /* Already in a call: decline quietly so the host sees it. */
          window.KsriFirebase.updateGroupCallMember(doc._id, me, 'declined').catch(function () { /* best effort */ });
          return;
        }
        incomingGroupCallShown = doc._id;
        showIncomingGroupCall(doc);
      });
    });
  } catch (e) { /* best effort */ }
}
function stopIncomingGroupCallListener() {
  if (incomingGroupCallUnsub) { try { incomingGroupCallUnsub(); } catch (e) { /* ignore */ } incomingGroupCallUnsub = null; }
  if (incomingGroupRingTimeout) { clearTimeout(incomingGroupRingTimeout); incomingGroupRingTimeout = null; }
}
function dismissIncomingGroupCall() {
  stopRingtone();
  if (incomingGroupCallDoc) withdrawIncomingCallNotification(incomingGroupCallDoc._id);
  incomingGroupCallShown = null;
  incomingGroupCallDoc = null;
  if (incomingGroupRingTimeout) { clearTimeout(incomingGroupRingTimeout); incomingGroupRingTimeout = null; }
  var cs = $('call-screen');
  if (cs) { cs.classList.add('hidden'); cs.innerHTML = ''; }
}
function showIncomingGroupCall(doc) {
  incomingGroupCallDoc = doc;
  var cs = $('call-screen');
  cs.innerHTML = '<div class="avatar call-avatar">' + ic('users') + '</div>' +
    '<h2 style="margin-top:14px">' + esc(doc.groupName || 'Group') + '</h2>' +
    '<div style="color:#F2D3B8">' + ic('users') + ' Incoming group ' + (doc.type === 'video' ? 'video' : 'voice') + ' call…</div>' +
    '<div class="muted small" style="color:#F2D3B8">from <span id="incoming-group-host">' + esc(groupPeerName(doc.hostUid)) + '</span> · ' + (doc.participants ? doc.participants.length : 0) + ' members</div>' +
    '<div class="call-controls"><button class="call-ctrl end" onclick="declineGroupCall()">✕<small>Decline</small></button>' +
    '<button class="call-ctrl" style="background:#BC6C4A" onclick="acceptGroupCall()">' + ic('phone') + '<small>Join</small></button></div>';
  cs.classList.remove('video-on');
  cs.classList.add('ringing');
  cs.classList.remove('hidden');
  startRingtone('incoming');
  /* Backgrounded: the tray notification is the only thing that
     reaches the user — the prompt is behind the other app. */
  if (isAppHidden()) notifyIncomingCall(doc._id, doc.groupName || 'Group', 'Incoming group ' + (doc.type === 'video' ? 'video' : 'voice') + ' call from ' + groupPeerName(doc.hostUid));
  /* The prompt stays up until the host ends the call or the member
     taps Decline — one member joining late is enough, so there is
     no 45s auto-decline any more. After 45s only the audible
     ringtone stops (it must not blare forever); the Join button
     stays live and working. */
  if (incomingGroupRingTimeout) clearTimeout(incomingGroupRingTimeout);
  incomingGroupRingTimeout = setTimeout(function () {
    if (incomingGroupCallShown === doc._id) stopRingtone();
  }, incomingRingTimeoutMs());
  /* The host's name loads async — update the prompt when it lands. */
  if (window.KsriFirebase) {
    window.KsriFirebase.getUserProfile(doc.hostUid).then(function (p) {
      if (!p) return;
      realUserCache[doc.hostUid] = p;
      var el = $('incoming-group-host');
      if (el && incomingGroupCallShown === doc._id) el.textContent = p.displayName || doc.hostUid;
    }).catch(function () { /* name stays a short id */ });
  }
}
function declineGroupCall(silent) {
  var doc = incomingGroupCallDoc;
  dismissIncomingGroupCall();
  if (doc && window.KsriFirebase) window.KsriFirebase.updateGroupCallMember(doc._id, myUid(), 'declined').catch(function () { /* best effort */ });
  if (doc) logGroupCallHistory(doc.groupName || 'Group', doc.type || 'voice', 'missed', 0);
  if (!silent) toast('Group call declined');
}
function acceptGroupCall() {
  var doc = incomingGroupCallDoc;
  if (!doc) return;
  dismissIncomingGroupCall();
  joinGroupCall(doc);
}
/* Delay between 'joined'-write retries when joining a group call:
   the first attempt usually lands at once; a short wait covers a
   blip without leaving the joiner hanging. */
function joinRetryMs() {
  return (typeof window !== 'undefined' && window.KSRI_JOIN_RETRY_MS) || 2000;
}
/* Write one group-call member state, retrying a few times. The write
   is what tells the host (and the other members) we are in — it used
   to be fire-and-forget with the failure swallowed, so a failed write
   left the joiner on a dead call screen and the host staring at
   "Ringing…" with nobody told why. Resolves on the first success,
   rejects with the last error after the final attempt. */
function writeGroupMemberWithRetry(groupCallId, uid, state, triesLeft) {
  var tries = (typeof triesLeft === 'number') ? triesLeft : 3;
  var attempt;
  try {
    attempt = window.KsriFirebase.updateGroupCallMember(groupCallId, uid, state);
  } catch (e) {
    attempt = Promise.reject(e);
  }
  return Promise.resolve(attempt).catch(function (err) {
    if (tries <= 1) throw err;
    return new Promise(function (resolve) { setTimeout(resolve, joinRetryMs()); }).then(function () {
      return writeGroupMemberWithRetry(groupCallId, uid, state, tries - 1);
    });
  });
}
function joinGroupCall(doc) {
  if (!doc) return;
  if (realGroupCall || realCall) { toast('You are already in a call.'); return; }
  if (!realCallSupported()) { toastError('Calling is not supported in this WebView — use the installed app.'); return; }
  var me = myUid(); if (!me) return;
  requestMedia(doc.type === 'video' ? 'both' : 'audio').then(function (stream) {
    /* Confirm the 'joined' write before opening the screen: the
       screen alone proves nothing — only the write tells the host
       we are in. On failure, stop the media we just acquired and
       say so plainly instead of joining a call that is not a call. */
    toast('Joining the call…');
    return writeGroupMemberWithRetry(doc._id, me, 'joined').then(function () {
      realGroupCall = {
        groupCallId: doc._id, chatId: doc.groupChatId || null, groupName: doc.groupName || 'Group',
        type: doc.type || 'voice', participants: doc.participants || [me],
        members: doc.members || {}, peers: {}, localStream: stream, unsubs: [],
        role: 'member', connected: false, ended: false, remoteEnded: false,
        ringTimeout: null, pairDocs: {}, startedAt: null, mediaFailedToastShown: false
      };
      realGroupCall.members[me] = 'joined';
      resolveGroupPeerNames(realGroupCall.participants);
      showGroupCallScreen();
      attachGroupCallListeners();
    }, function (err) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* ignore */ } });
      toastError('Could not join the call: ' + plainError(err));
    });
  }).catch(function (err) {
    showMediaDenied(doc.type === 'video' ? 'both' : 'audio', err && err.message ? err.message : 'Microphone/camera unavailable.');
  });
}
function simulateIncomingCall() {
  var name = 'Rahul Sharma';
  var cs = $('call-screen');
  cs.innerHTML = '<div class="avatar call-avatar">RS</div>' +
    '<h2 style="margin-top:14px">' + name + '</h2><div style="color:#F2D3B8">' + ic('phone') + ' Incoming voice call…</div>' +
    '<div class="call-controls"><button class="call-ctrl end" onclick="declineCall()">✕<small>Decline</small></button>' +
    '<button class="call-ctrl" style="background:#BC6C4A" onclick="acceptCall(\'' + name + '\')">' + ic('phone') + '<small>Accept</small></button></div>';
  cs.classList.remove('video-on');
  cs.classList.add('ringing');
  cs.classList.remove('hidden');
  startRingtone('incoming');
}
function declineCall() {
  stopRingtone();
  stopScreenShare(true);
  $('call-screen').classList.add('hidden'); $('call-screen').innerHTML = '';
  state.calls.unshift({ id: uid(), name: 'Rahul Sharma', color: '#29B6F6', type: 'voice', dir: 'missed', time: Date.now(), duration: 'Missed', simulated: true });
  save(); renderCalls(); toast('Call declined');
}
function acceptCall(name) { stopRingtone(); $('call-screen').classList.add('hidden'); $('call-screen').innerHTML = ''; startCall(name, 'voice'); }
function startGroupCall(share) { startCall('🚀 Project Team', share ? 'video' : 'voice', { group: true, share: !!share }); toast('Group call started with 5 members 👥' + (share ? ' — screen sharing on' : '')); }

/* ---------- SOFTWARE UPDATES ----------
   Ksri updates itself from the rolling "latest" GitHub Release of
   the public hadhvikcc-ux/Ksri repo: CI publishes each build's APK
   there as ksri.apk, named "Ksri build <run number>" with a
   "Build: <run number>" line in the notes. versionCode IS the run
   number (versionName 1.0.<run>), so "newer" is a plain number
   comparison against the installed build (native KsriUpdater
   plugin, plugins/ksri-updater).

   The honest Android limit, stated in the UI: a regular app
   cannot silently install its own update. Ksri checks
   automatically (at most once per 6 hours), shows a banner when
   a newer build exists, downloads it with progress on tap, and
   hands it to the system installer — Android then asks for one
   confirmation tap, and the one-time "install unknown apps"
   grant is deep-linked when missing. The fixed debug keystore
   means the new APK installs over the old one, keeping chats
   and the signed-in session.

   Until the release-publishing workflow is pasted on GitHub, no
   release exists: the check says "No updates available yet"
   instead of failing, and never loops offering the same build. */
var UPDATE_RELEASE_API = 'https://api.github.com/repos/hadhvikcc-ux/Ksri/releases/latest';
var UPDATE_AUTO_CHECK_MS = 6 * 60 * 60 * 1000;
var updateState = {
  status: 'idle', /* idle|checking|uptodate|available|unavailable|error|downloading|downloaded|permission|installing */
  currentBuild: null, currentVersion: '', canInstall: null,
  latestBuild: null, latestSize: 0, downloadUrl: '', sha256: '',
  progress: -1, downloadedBytes: 0, downloaded: false, message: ''
};
var updateCheckPromise = null;
var updateProgressWired = false;
var updateAwaitingPermission = false;
var updateBannerDismissedBuild = null;

function getUpdaterPlugin() { return getCapacitorPlugin('KsriUpdater'); }

/* Parse the latest-release JSON into {build, size, url, sha256},
   or null when it is malformed/incomplete. The build number is
   read from the release name ("Ksri build 125"), the notes
   ("Build: 125") or the asset name — the workflow writes all
   three, and any one of them is enough. */
function parseUpdateRelease(release) {
  if (!release || typeof release !== 'object') return null;
  var assets = Array.isArray(release.assets) ? release.assets : [];
  var apk = null;
  assets.forEach(function (a) {
    if (!a || !a.browser_download_url) return;
    if (a.name === 'ksri.apk') apk = a;
    else if (!apk && /\.apk$/i.test(a.name || '')) apk = a;
  });
  if (!apk) return null;
  var haystacks = [release.name || '', release.body || '', apk.name || '', release.tag_name || ''];
  var build = null;
  for (var i = 0; i < haystacks.length && build === null; i++) {
    var m = /build[:\s#-]*(\d+)/i.exec(haystacks[i]);
    if (m) build = parseInt(m[1], 10);
  }
  if (build === null || !(build > 0)) return null;
  var sha = '';
  if (apk.digest && /^sha256:[0-9a-f]{64}$/i.test(apk.digest)) sha = apk.digest.slice(7).toLowerCase();
  return {
    build: build,
    size: Number(apk.size) || 0,
    url: String(apk.browser_download_url),
    sha256: sha
  };
}
/* 1 when latest is newer, 0 when equal, -1 when older, null when
   either side is not a usable build number. */
function compareUpdateBuilds(currentBuild, latestBuild) {
  var cur = Number(currentBuild), lat = Number(latestBuild);
  if (!isFinite(cur) || !isFinite(lat) || cur <= 0 || lat <= 0) return null;
  if (lat > cur) return 1;
  if (lat < cur) return -1;
  return 0;
}
function updateCurrentLabel() {
  if (updateState.currentBuild) {
    return 'Build ' + updateState.currentBuild +
      (updateState.currentVersion ? ' (version ' + updateState.currentVersion + ')' : '');
  }
  return 'this build';
}
function updateSettingsValue() {
  var s = updateState;
  if (s.status === 'checking') return 'Checking for updates…';
  if (s.status === 'downloading') return 'Downloading build ' + s.latestBuild + '… ' + (s.progress >= 0 ? s.progress + '%' : '');
  if (s.status === 'available') return 'Build ' + s.latestBuild + ' available' + (s.latestSize ? ' · ' + formatFileSize(s.latestSize) : '') + ' — tap to update';
  if (s.status === 'downloaded' || s.status === 'installing') return 'Build ' + s.latestBuild + ' downloaded — tap to install';
  if (s.status === 'permission') return 'Build ' + s.latestBuild + ' downloaded — allow Ksri to install updates';
  if (s.currentBuild) return updateCurrentLabel() + (s.status === 'uptodate' ? ' · up to date' : ' · tap to check for a newer build');
  return 'Tap to check for a newer build';
}
function renderUpdateSurfaces() {
  renderUpdateBanner();
  try { if ($('settings-list')) renderSettings(); } catch (e) { /* settings not up yet */ }
  renderUpdateModalIfOpen();
}
function renderUpdateBanner() {
  var b = $('update-banner'); if (!b) return;
  var s = updateState;
  var show = (s.status === 'available' || s.status === 'downloaded' || s.status === 'permission') &&
    s.latestBuild && updateBannerDismissedBuild !== s.latestBuild;
  if (!show) { b.classList.add('hidden'); return; }
  $('update-banner-text').textContent =
    'Ksri build ' + s.latestBuild + ' is ready' +
    (s.latestSize ? ' (' + formatFileSize(s.latestSize) + ')' : '') +
    (s.downloaded ? ' — tap Update to install it.' : ' — tap Update to download it.');
  b.classList.remove('hidden');
}
function dismissUpdateBanner() {
  updateBannerDismissedBuild = updateState.latestBuild;
  renderUpdateBanner();
}
/* Read the installed build from the native plugin. Also the
   "Updated to build N" confirmation: the previously seen build
   is persisted, so the first open after an update (same app
   data, new versionCode) can say so exactly once. */
function refreshInstalledVersion() {
  var plugin = getUpdaterPlugin();
  if (!plugin || !plugin.getInfo) return Promise.resolve(null);
  return plugin.getInfo().then(function (info) {
    if (!info) return null;
    var build = Number(info.versionCode) || null;
    updateState.currentBuild = build;
    updateState.currentVersion = info.versionName || '';
    updateState.canInstall = info.canInstall !== false;
    if (build) {
      var prev = null;
      try { prev = Number(localStorage.getItem('ksri_update_previous_build')) || null; } catch (e) { /* ignore */ }
      if (prev && build > prev) toast('Updated to build ' + build + ' ✅');
      try { localStorage.setItem('ksri_update_previous_build', String(build)); } catch (e) { /* ignore */ }
    }
    return info;
  }).catch(function () { return null; });
}
function checkForUpdates(manual) {
  var plugin = getUpdaterPlugin();
  if (!plugin || !isNativeApp()) {
    updateState.status = 'unavailable';
    updateState.message = 'Software updates work in the installed Android app.';
    renderUpdateSurfaces();
    return Promise.resolve(updateState);
  }
  if (updateState.status === 'downloading') return Promise.resolve(updateState);
  if (updateCheckPromise) return updateCheckPromise;
  updateState.status = 'checking';
  updateState.message = '';
  renderUpdateSurfaces();
  updateCheckPromise = refreshInstalledVersion().then(function () {
    if (!updateState.currentBuild) throw new Error('no-version');
    return fetch(UPDATE_RELEASE_API, { headers: { 'Accept': 'application/vnd.github+json' } });
  }).then(function (res) {
    if (res.status === 404) {
      updateState.status = 'unavailable';
      updateState.message = 'No updates available yet. Once the first update is published, Ksri will find it here.';
      return null;
    }
    if (res.status === 403 || res.status === 429) {
      updateState.status = 'error';
      updateState.message = 'Couldn’t check right now — GitHub is rate-limiting update checks. Please try again later.';
      return null;
    }
    if (!res.ok) {
      updateState.status = 'error';
      updateState.message = 'Couldn’t check for updates (GitHub answered ' + res.status + '). Please try again later.';
      return null;
    }
    return res.json();
  }).then(function (release) {
    if (!release) return updateState;
    var parsed = parseUpdateRelease(release);
    if (!parsed) {
      updateState.status = 'error';
      updateState.message = 'Couldn’t check — the latest update information was incomplete.';
      return updateState;
    }
    var cmp = compareUpdateBuilds(updateState.currentBuild, parsed.build);
    if (cmp === null) {
      updateState.status = 'error';
      updateState.message = 'Couldn’t check — the latest update information was incomplete.';
      return updateState;
    }
    updateState.latestBuild = parsed.build;
    updateState.latestSize = parsed.size;
    updateState.downloadUrl = parsed.url;
    updateState.sha256 = parsed.sha256;
    if (cmp > 0) {
      if (!updateState.downloaded) updateState.status = 'available';
      updateState.message = '';
    } else {
      updateState.status = 'uptodate';
      updateState.downloaded = false;
      updateState.message = 'Ksri is up to date (' + updateCurrentLabel() + ').';
    }
    return updateState;
  }).catch(function (err) {
    updateState.status = 'error';
    updateState.message = (err && err.message === 'no-version')
      ? 'Couldn’t read the installed version, so Ksri can’t check for updates.'
      : 'Couldn’t check — check your internet connection and try again.';
    return updateState;
  }).then(function (state) {
    /* Every real attempt starts the 6-hour auto-check clock, so a
       rate-limited or offline phone is not re-checking on every
       open. Manual checks always run. */
    try { localStorage.setItem('ksri_update_last_check', String(Date.now())); } catch (e) { /* ignore */ }
    updateCheckPromise = null;
    renderUpdateSurfaces();
    return state;
  });
  return updateCheckPromise;
}
/* Automatic check on entering the app: throttled, silent unless a
   newer build exists (banner), and it never downloads anything
   without a tap. */
function maybeAutoCheckForUpdates() {
  var plugin = getUpdaterPlugin();
  if (!plugin || !isNativeApp()) return;
  refreshInstalledVersion().then(function () {
    renderUpdateSurfaces();
    var last = 0;
    try { last = Number(localStorage.getItem('ksri_update_last_check')) || 0; } catch (e) { /* ignore */ }
    if (Date.now() - last < UPDATE_AUTO_CHECK_MS) return;
    checkForUpdates(false);
  });
}
function wireUpdateProgress(plugin) {
  if (updateProgressWired || !plugin.addListener) return;
  updateProgressWired = true;
  try {
    plugin.addListener('downloadProgress', function (ev) {
      if (!ev) return;
      updateState.downloadedBytes = Number(ev.downloaded) || 0;
      updateState.progress = (typeof ev.percent === 'number') ? ev.percent : -1;
      renderUpdateSurfaces();
    });
  } catch (e) { /* progress is best-effort; the download still runs */ }
}
function startUpdateDownload() {
  var plugin = getUpdaterPlugin();
  var s = updateState;
  if (!plugin || !s.downloadUrl || s.status === 'downloading') return Promise.resolve(s);
  wireUpdateProgress(plugin);
  s.status = 'downloading';
  s.progress = 0;
  s.downloadedBytes = 0;
  s.message = '';
  renderUpdateSurfaces();
  return plugin.downloadUpdate({ url: s.downloadUrl, size: s.latestSize, sha256: s.sha256 })
    .then(function () {
      s.downloaded = true;
      s.status = 'downloaded';
      s.progress = 100;
      renderUpdateSurfaces();
      return tryInstallDownloadedUpdate();
    })
    .catch(function (err) {
      /* Back to "available" with the reason shown; tapping
         Download again resumes the partial file natively. */
      s.status = 'available';
      s.message = plainError(err, 'The update download failed. Please try again.');
      renderUpdateSurfaces();
      return s;
    });
}
function tryInstallDownloadedUpdate() {
  var plugin = getUpdaterPlugin();
  var s = updateState;
  if (!plugin || !s.downloaded) return Promise.resolve(s);
  return refreshInstalledVersion().then(function () {
    if (s.canInstall === false) {
      s.status = 'permission';
      updateAwaitingPermission = true;
      s.message = 'Android needs your permission before Ksri can install updates. ' +
        'Tap “Open install settings”, allow “Install unknown apps” for Ksri, then come back — ' +
        'the download is kept and Ksri will continue.';
      renderUpdateSurfaces();
      return s;
    }
    return plugin.installDownloaded().then(function (res) {
      if (res && res.launched) {
        s.status = 'installing';
        s.message = 'The Android installer is open — tap Update there to finish. ' +
          'Your chats and sign-in stay as they are.';
      } else if (res && res.needsPermission) {
        s.status = 'permission';
        updateAwaitingPermission = true;
        s.message = 'Android needs your permission before Ksri can install updates. ' +
          'Tap “Open install settings”, allow “Install unknown apps” for Ksri, then come back.';
      }
      renderUpdateSurfaces();
      return s;
    }).catch(function (err) {
      s.status = 'downloaded';
      s.message = plainError(err, 'Could not open the installer. Please try again.');
      renderUpdateSurfaces();
      return s;
    });
  });
}
function openUpdateInstallSettings() {
  var plugin = getUpdaterPlugin();
  if (!plugin || !plugin.openInstallSettings) return;
  updateAwaitingPermission = true;
  plugin.openInstallSettings().catch(function () {
    toastError('Could not open the install settings');
  });
}
/* Returning from the install-permission settings page (or the
   installer): if the grant landed and a download is waiting,
   continue straight to the installer. */
function maybeResumeUpdateInstall() {
  if (!updateAwaitingPermission || !updateState.downloaded) return;
  refreshInstalledVersion().then(function () {
    if (updateState.canInstall) {
      updateAwaitingPermission = false;
      tryInstallDownloadedUpdate();
    }
  });
}
function updateModalHtml() {
  var s = updateState;
  var html = '<h3>' + ic('download') + ' Software update</h3>' +
    '<p class="muted small">You are on ' + esc(updateCurrentLabel()) + '. ' +
    'Ksri checks for new builds automatically and downloads them here — ' +
    'Android then asks you to confirm the install, because apps cannot ' +
    'update themselves silently.</p>';
  if (s.status === 'checking') {
    html += '<p>Checking for updates…</p>';
  } else if (s.status === 'available') {
    html += '<p><b>Build ' + s.latestBuild + ' is available</b>' +
      (s.latestSize ? ' (' + formatFileSize(s.latestSize) + ')' : '') + '.</p>' +
      (s.message ? '<p class="error">' + esc(s.message) + '</p>' : '') +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Later</button>' +
      '<button class="btn-primary" onclick="startUpdateDownload()">Download update</button></div>';
  } else if (s.status === 'downloading') {
    html += '<p>Downloading build ' + s.latestBuild + '… ' +
      (s.progress >= 0 ? s.progress + '%' : '') +
      (s.latestSize ? ' (' + formatFileSize(s.downloadedBytes) + ' of ' + formatFileSize(s.latestSize) + ')' : '') + '</p>' +
      '<div class="update-progress"><div class="update-progress-bar" style="width:' + Math.max(0, s.progress) + '%"></div></div>' +
      '<p class="muted small">Keep Ksri open while it downloads. If it is interrupted, tapping Download again resumes it.</p>';
  } else if (s.status === 'permission') {
    html += '<p><b>Build ' + s.latestBuild + ' is downloaded.</b></p>' +
      '<p>' + esc(s.message) + '</p>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Later</button>' +
      '<button class="btn-primary" onclick="openUpdateInstallSettings()">Open install settings</button></div>';
  } else if (s.status === 'downloaded' || s.status === 'installing') {
    html += '<p><b>Build ' + s.latestBuild + ' is downloaded.</b></p>' +
      (s.message ? '<p>' + esc(s.message) + '</p>' : '') +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Later</button>' +
      '<button class="btn-primary" onclick="tryInstallDownloadedUpdate()">Install update</button></div>';
  } else {
    if (s.message) html += '<p>' + esc(s.message) + '</p>';
    html += '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Close</button>' +
      '<button class="btn-primary" onclick="checkForUpdates(true)">Check again</button></div>';
  }
  return html;
}
function renderUpdateModalIfOpen() {
  var modal = $('modal'), card = $('modal-card');
  if (!modal || !card || modal.classList.contains('hidden')) return;
  if ((card.innerHTML || '').indexOf('Software update') === -1) return;
  card.innerHTML = updateModalHtml();
}
function openUpdateSettings() {
  openModal(updateModalHtml());
  /* Opening the update screen is the manual check, unless a
     download/install step is already in flight. */
  if (['idle', 'uptodate', 'unavailable', 'error'].indexOf(updateState.status) !== -1) {
    checkForUpdates(true);
  } else if (!updateState.currentBuild) {
    refreshInstalledVersion().then(renderUpdateSurfaces);
  }
}

function openBatterySettings() {
  var p = getKeepAlivePlugin();
  if (p && p.promptSystemAccess) {
    try { var r = p.promptSystemAccess(); if (r && r.catch) r.catch(function () {}); toast('Allow Ksri to run in the background / ignore battery optimization'); return; } catch (e) {}
  }
  toast('Open Android Settings → Apps → Ksri → Battery → Unrestricted');
}
/* ---------- SETTINGS ---------- */
function renderSettings() {
  var s = state.settings;
  var row = function (label, val, onclick) {
    return '<div class="settings-row" onclick="' + onclick + '"><div><div class="lbl">' + label + '</div><div class="val">' + val + '</div></div><span>›</span></div>';
  };
  var tog = function (label, val, on, onclick) {
    return '<div class="settings-row"><div><div class="lbl">' + label + '</div><div class="val">' + val + '</div></div><div class="toggle' + (on ? ' on' : '') + '" onclick="' + onclick + '"></div></div>';
  };
  $('settings-list').innerHTML =
    row(ic('wifi') + ' Connection', 'Connected' + (state.user && state.user.value ? ' · ' + esc(state.user.value) : ''), 'openModeInfo()') +
    row(ic('phone') + ' Test call connection', 'Checks the direct path and your Metered relay (STUN/TURN)', 'runIceDiagnostics()') +
    row(ic('user') + ' Profile', 'Name, bio, avatar colour', 'editMyProfile()') +
    row(ic('shield') + ' Privacy', 'Last seen: ' + s.lastSeen + ' · Read receipts: ' + (s.readReceipts ? 'On' : 'Off'), 'openPrivacy()') +
    tog(ic('lock') + ' App Lock', appLockEnabled() ? 'Ksri asks for your PIN on open and after 30 s away' : 'Lock Ksri behind a PIN when you open it', appLockEnabled(), 'toggleAppLock()') +
    (s.appLockPin ? tog(ic('shield') + ' Fingerprint unlock', appLockBiometricOn() ? 'Your fingerprint unlocks Ksri' : 'Fingerprint unlock is off', appLockBiometricOn(), 'toggleAppLockBiometric()') : '') +
    tog(ic('moon') + ' Dark mode', s.theme === 'dark' ? 'Dark theme is on' : 'Light theme is on', s.theme === 'dark', 'toggleTheme()') +
    row(ic('type') + ' Font size', s.fontSize.charAt(0).toUpperCase() + s.fontSize.slice(1), 'cycleFontSize()') +
    tog(ic('chat') + ' Message notifications', notifMessagesOn() ? (s.notifPermDenied ? 'Blocked in system settings — turn notifications on in Apps › Ksri › Notifications' : 'New messages notify') : 'Message notifications off', notifMessagesOn(), 'toggleNotifMessages()') +
    tog(ic('phone') + ' Call notifications', notifCallsOn() ? (s.notifPermDenied ? 'Blocked in system settings — turn notifications on in Apps › Ksri › Notifications' : 'Incoming calls notify') : 'Call notifications off', notifCallsOn(), 'toggleNotifCalls()') +
    row(ic('zap') + ' Keep Ksri running', 'Ksri stays listening in the background — calls can ring even when the app is closed. On OnePlus, also turn battery optimization off for Ksri (Settings › Battery › Battery optimization), or the service may be killed and calls will not wake the phone', 'openBatterySettings()') +
    tog(ic('bell') + ' Ringtone', ringtoneOn() ? 'Incoming calls ring (with vibration), outgoing calls play a dial tone' : 'Calls are silent — no ringtone, dial tone or vibration', ringtoneOn(), 'toggleRingtone()') +
    tog(ic('download') + ' Auto-save attachments', autoSaveOn() ? 'Photos, videos and files you receive are saved to Documents/Ksri' : 'Attachments are not saved automatically — use Save on each file', autoSaveOn(), 'toggleAutoSaveAttachments()') +
    tog(ic('screen') + ' Screen sharing', s.screenShare ? 'Screen sharing allowed in calls' : 'Screen sharing off — Share button hidden', s.screenShare, 'toggleScreenShareSetting()') +
    row(ic('info') + ' Screen sharing help', 'How sharing works on this device', 'openScreenShareSettings()') +
    row(ic('star') + ' Starred messages', 'Your saved messages', 'viewStarred()') +
    row(ic('note') + ' Notes & reminders', state.notes.filter(function (n) { return !n.done; }).length + ' open notes · ' + state.reminders.length + ' reminders', 'openNotesPanel()') +
    row(ic('book') + ' English learning', 'Phrases, idioms, words, conversations & meeting skills', 'openLearningHub()') +
    row(ic('clock') + ' Scheduled messages', state.scheduled.length + ' scheduled', 'openScheduledList()') +
    row(ic('calendar') + ' Calendar & ' + ic('check-square') + ' Tasks', (state.events || []).length + ' events · ' + (state.todos || []).filter(function (t) { return !t.done; }).length + ' open tasks', 'openPlannerFromSettings()') +
    row(ic('database') + ' Chat backup', 'Back up or restore chats, notes & tasks', 'openBackup()') +
    row(ic('image') + ' Clean up photos', 'Duplicates, chat media, blurry & dark photos, screenshots, biggest files & more', 'openPhotoCleanup()') +
    row(ic('download') + ' Check for updates', updateSettingsValue(), 'openUpdateSettings()') +
    row(ic('info') + ' About Ksri', updateState.currentVersion ? 'Version ' + updateState.currentVersion : 'Version 1.0.0', 'openAbout()');
}
/* The photo picked (or removed) in this edit-profile modal, not
   yet saved. undefined = no change in this edit. */
var pendingAvatarPhoto;
function editMyProfile() {
  if (!state.user) return;
  var curPhoto = pendingAvatarPhoto !== undefined ? pendingAvatarPhoto : state.user.photo;
  var html = '<h3>Edit profile</h3>' +
    '<label>Profile photo</label><div style="display:flex;gap:12px;align-items:center">' + avatarHtml(state.user.color, state.user.name, curPhoto, 'lg') +
    '<div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start"><button class="btn-outline" style="margin:0" onclick="chooseProfilePhoto()">Choose photo</button>' +
    (curPhoto ? '<button class="btn-outline" style="margin:0" onclick="removeProfilePhoto()">Remove</button>' : '') +
    '</div></div>' +
    '<input type="file" id="profile-photo-input" accept="image/*" style="display:none" onchange="pickProfilePhoto(event)">' +
    '<label>Display name</label><input id="edit-name" type="text" value="' + esc(state.user.name) + '">' +
    '<label>Bio</label><input id="edit-bio" type="text" value="' + esc(state.user.bio) + '">' +
    '<label>Avatar colour</label><div>' + AVATAR_COLORS.map(function (c, i) {
      return '<div class="wallpaper-opt' + (state.user.color === c ? ' sel' : '') + '" style="background:' + c + '" onclick="setMyColor(' + i + ')"></div>';
    }).join('') + '</div>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="cancelMyProfile()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveMyProfile()">Save</button></div>';
  openModal(html);
}
function cancelMyProfile() { pendingAvatarPhoto = undefined; closeModal(); }
function chooseProfilePhoto() { var i = $('profile-photo-input'); if (i) i.click(); }
function pickProfilePhoto(ev) {
  var file = ev.target.files && ev.target.files[0]; if (!file) return;
  if (!file.type || file.type.indexOf('image/') !== 0) { toastError('Choose an image file.'); return; }
  var reader = new FileReader();
  reader.onload = function () {
    try {
      compressAvatarDataUrl(String(reader.result), function (dataUrl) {
        if (estimateDataUrlBytes(dataUrl) > AVATAR_MAX_BYTES) { toastError('This photo is still too large after compression — try a smaller photo.'); return; }
        pendingAvatarPhoto = dataUrl;
        closeModal(); editMyProfile();
      });
    } catch (e) { toastError('Could not read that photo — try another one.'); }
  };
  reader.onerror = function () { toastError('Could not read that photo — try another one.'); };
  reader.readAsDataURL(file);
  ev.target.value = '';
}
function removeProfilePhoto() { pendingAvatarPhoto = null; closeModal(); editMyProfile(); }
function setMyColor(i) { state.user.color = AVATAR_COLORS[i]; save(); updateMyAvatar(); closeModal(); editMyProfile(); }
function saveMyProfile() {
  var n = $('edit-name').value.trim(); if (!n) { toast('Name cannot be empty'); return; }
  state.user.name = n; state.user.bio = $('edit-bio').value.trim() || state.user.bio;
  if (pendingAvatarPhoto !== undefined) { state.user.photo = pendingAvatarPhoto; pendingAvatarPhoto = undefined; }
  save(); closeModal(); updateMyAvatar(); renderSettings(); toast('Profile updated');
  /* REAL MODE: write the profile to Firestore now — the photo (and
     the name/bio) must reach other phones live through the profile
     listener, not only on the next sign-in. */
  if (firebaseReady && window.KsriFirebase && window.KsriFirebase.user) {
    window.KsriFirebase.upsertUserProfile({
      displayName: state.user.name, bio: state.user.bio, avatarColor: state.user.color,
      avatarPhoto: state.user.photo || null,
      photoVisibility: normalizeVisibility(state.settings.profilePhoto),
      statusVisibility: normalizeVisibility(state.settings.statusVisibility),
      lastSeenVisibility: normalizeVisibility(state.settings.lastSeen)
    }).catch(function () { /* best effort */ });
  }
}
function openPrivacy() {
  var s = state.settings;
  var html = '<h3>' + ic('shield') + ' Privacy</h3>' +
    '<label>Last seen</label><select id="privacy-lastseen"><option' + (s.lastSeen === 'Everyone' ? ' selected' : '') + '>Everyone</option><option' + (s.lastSeen === 'My contacts' ? ' selected' : '') + '>My contacts</option><option' + (s.lastSeen === 'Nobody' ? ' selected' : '') + '>Nobody</option></select>' +
    '<label>Profile photo</label><select id="privacy-photo"><option' + (s.profilePhoto === 'Everyone' ? ' selected' : '') + '>Everyone</option><option' + (s.profilePhoto === 'My contacts' ? ' selected' : '') + '>My contacts</option><option' + (s.profilePhoto === 'Nobody' ? ' selected' : '') + '>Nobody</option></select>' +
    '<label>Status</label><select id="privacy-status"><option' + ((s.statusVisibility || 'Everyone') === 'Everyone' ? ' selected' : '') + '>Everyone</option><option' + (s.statusVisibility === 'My contacts' ? ' selected' : '') + '>My contacts</option><option' + (s.statusVisibility === 'Nobody' ? ' selected' : '') + '>Nobody</option></select>' +
    '<div class="settings-row" style="padding-left:0;padding-right:0"><div><div class="lbl">Read receipts</div><div class="val">Show blue ticks when you read messages</div></div><div class="toggle' + (s.readReceipts ? ' on' : '') + '" onclick="toggleReadReceipts()"></div></div>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="savePrivacy()">Save</button></div>';
  openModal(html);
}
function toggleReadReceipts() { state.settings.readReceipts = !state.settings.readReceipts; save(); closeModal(); openPrivacy(); renderSettings(); }
function savePrivacy() {
  state.settings.lastSeen = normalizeVisibility($('privacy-lastseen').value);
  state.settings.profilePhoto = normalizeVisibility($('privacy-photo').value);
  state.settings.statusVisibility = normalizeVisibility($('privacy-status').value);
  save(); closeModal(); renderSettings(); toast('Privacy settings saved 🔒');
  /* The visibility lives on the Firestore profile doc too, so other
     phones enforce the NEW setting — a local-only change would leave
     them showing (or hiding) the photo under the old rule. */
  if (firebaseReady && window.KsriFirebase && window.KsriFirebase.user && state.user) {
    window.KsriFirebase.upsertUserProfile({
      displayName: state.user.name, bio: state.user.bio, avatarColor: state.user.color,
      avatarPhoto: state.user.photo || null,
      photoVisibility: normalizeVisibility(state.settings.profilePhoto),
      statusVisibility: normalizeVisibility(state.settings.statusVisibility),
      lastSeenVisibility: normalizeVisibility(state.settings.lastSeen)
    }).catch(function () { /* best effort */ });
  }
}
function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  save(); applyTheme(); renderSettings();
  toast(state.settings.theme === 'dark' ? 'Dark mode on 🌙' : 'Light mode on ☀️');
}
function cycleFontSize() {
  var order = ['small', 'medium', 'large'];
  state.settings.fontSize = order[(order.indexOf(state.settings.fontSize) + 1) % order.length];
  save(); applyFontSize(); renderSettings(); toast('Font size: ' + state.settings.fontSize);
}
/* Call and message notifications are separate switches (both on by
   default). The old single `notifications` master is the fallback
   for saved settings that predate the split — a user who had turned
   the master off keeps both off until they flip one on. */
function toggleNotifMessages() {
  state.settings.notifMessages = !notifMessagesOn();
  /* Turning it back on is a fresh opt-in: a past denial may be
     re-asked once, on the next incoming message or call. */
  if (state.settings.notifMessages) state.settings.notifPermDenied = false;
  save(); syncNotifPrefsToNative(); renderSettings(); toast(state.settings.notifMessages ? 'Message notifications on 🔔' : 'Message notifications off 🔕');
}
function toggleNotifCalls() {
  state.settings.notifCalls = !notifCallsOn();
  if (state.settings.notifCalls) state.settings.notifPermDenied = false;
  save(); syncNotifPrefsToNative(); renderSettings(); toast(state.settings.notifCalls ? 'Call notifications on 🔔' : 'Call notifications off 🔕');
}
function toggleNotifications() {
  var on = !notificationsOn();
  state.settings.notifMessages = on; state.settings.notifCalls = on;
  if (on) state.settings.notifPermDenied = false;
  save(); syncNotifPrefsToNative(); renderSettings(); toast(on ? 'Notifications on 🔔' : 'Notifications off 🔕');
}
function toggleRingtone() {
  state.settings.ringtone = !ringtoneOn();
  save(); renderSettings();
  if (!ringtoneOn()) stopRingtone();
  toast(state.settings.ringtone ? 'Ringtone on 🔔 — calls will ring' : 'Ringtone off — calls are silent');
}
function toggleAutoSaveAttachments() {
  state.settings.autoSaveAttachments = !autoSaveOn();
  save(); renderSettings();
  toast(state.settings.autoSaveAttachments ? 'Auto-save on 💾 — new attachments save to Documents/Ksri' : 'Auto-save off — use 💾 Save on a file to save it');
}
function toggleScreenShareSetting() { state.settings.screenShare = !state.settings.screenShare; save(); renderSettings(); toast(state.settings.screenShare ? 'Screen sharing on 🖥️' : 'Screen sharing off — Share button hidden'); }
function openScreenShareSettings() {
  var supported = navigator.mediaDevices && !!navigator.mediaDevices.getDisplayMedia;
  var html = '<h3>' + ic('screen') + ' Screen sharing</h3>' +
    '<p class="muted small">Share your screen in a voice or video call. Tap Share in a call, or the screen icon in a chat header to start a video call with sharing on.</p>' +
    '<p class="small">On this device: <b>' + (supported ? 'Real screen sharing is available — your browser / WebView will ask which screen or window to share.' : 'Real screen sharing is NOT available here — Ksri can show a preview share so you can still try the flow.') + '</b></p>' +
    '<p class="muted small">Real sharing works in a desktop browser. On Android, the WebView cannot capture the screen, so this app cannot share for real there yet — a native MediaProjection plugin would be needed (see docs/SCREEN_SHARING.md). Nothing you share is recorded or saved by Ksri — sharing stops automatically when the call ends.</p>' +
    '<div class="settings-row" style="padding-left:0;padding-right:0"><div><div class="lbl">Allow screen sharing</div><div class="val">Show the Share button in calls</div></div><div class="toggle' + (state.settings.screenShare ? ' on' : '') + '" onclick="toggleScreenShareSetting();closeModal();openScreenShareSettings()"></div></div>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Close</button>' +
    '<button class="btn-primary" onclick="closeModal();startDemoScreenShare()">Try a preview share</button></div>';
  openModal(html);
}
function openScheduledList() {
  var html = '<h3>' + ic('clock') + ' Scheduled messages</h3><div>' + scheduledListHtml() + '</div>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
  openModal(html);
}
function openPlannerFromSettings() { closeModal(); switchTab('calendar'); }
/* ================= CHAT BACKUP & RESTORE =================
   Settings → Chat backup. Replaces the old whole-state JSON dump,
   which exported EVERYTHING in ksri_v1 (including the App Lock PIN
   in settings), downloaded through an anchor that does nothing in
   the installed app, and whose import REPLACED the whole state —
   wiping current chats. This feature instead:

   EXPORT reads every real chat's messages fresh from Firestore
   (messages are otherwise only loaded for the open chat), plus
   Notes to Self, any restored copies, and local notes / tasks /
   events / reminders, and writes ONE versioned file to
   Documents/Ksri (or the share sheet; a download on the web).
   Settings are never exported (they hold the App Lock PIN),
   scheduled messages are never exported (restoring them could
   send messages), and view-once media is never exported.
   Photos, voice notes and small files that already travel inside
   the Firestore message as a data URL are embedded as-is.
   Direct-transfer (P2P) files and Storage files are reference-only:
   their bytes were never in Firestore — P2P bytes live in
   Documents/Ksri on the phone that received them. The file can
   optionally be password-encrypted (AES-GCM + PBKDF2 via
   WebCrypto); a forgotten password cannot be recovered.

   RESTORE never writes to Firestore. Writing restored messages
   back into shared chats would re-send old messages to the other
   participants (sendChatMessage always sends as you, now), and
   the rules rightly forbid forging another sender or time. So a
   restore merges into read-only local copies named
   "<chat> (restored)" on this phone only, deduped by original
   chat id + message id. Existing chats are never wiped or
   touched; restoring the same file twice adds nothing the second
   time. The whole file is validated before anything is written,
   and if the phone's local storage cannot hold the result the
   restore is rolled back completely instead of half-applied. */

/* === CHAT BACKUP PURE LOGIC START ===
   Everything between these markers is pure (no DOM, no state):
   format, sanitising, merge/dedupe and the optional encryption.
   It is extracted and round-trip tested outside the app. */
var BACKUP_FORMAT = 'ksri-backup';
var BACKUP_VERSION = 1;
var BACKUP_MAX_CHATS = 1000;
var BACKUP_MAX_MESSAGES_PER_CHAT = 50000;
var BACKUP_MAX_MESSAGES_TOTAL = 200000;
var BACKUP_MAX_TEXT = 100000;
var BACKUP_MAX_DATA_URL = 1600000; /* inline media budget is ~900k chars; headroom, not a hole */
var BACKUP_MESSAGE_TYPES = ['text', 'image', 'video', 'voice', 'file', 'poll', 'live-location'];

function backupHash(s) {
  var h = 5381, str = String(s || '');
  for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/* Local id for a restored copy. Original ids come from a file, so
   they are never trusted inside an inline onclick: keep only safe
   characters and add a hash so sanitising cannot collide two ids. */
function backupRestoredChatId(originalId) {
  var safe = String(originalId || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
  return 'restored-' + safe + '-' + backupHash(originalId);
}
function backupStr(v, max) {
  if (typeof v !== 'string') return '';
  return v.length > (max || BACKUP_MAX_TEXT) ? v.slice(0, max || BACKUP_MAX_TEXT) : v;
}
function backupTimeMs(v) {
  if (typeof v === 'number' && isFinite(v) && v > 0) return Math.round(v);
  if (v && typeof v.toMillis === 'function') { var t = v.toMillis(); return (typeof t === 'number' && t > 0) ? t : 0; }
  if (v && typeof v.seconds === 'number') return v.seconds * 1000 + Math.round((v.nanoseconds || 0) / 1e6);
  if (typeof v === 'string') { var p = Date.parse(v); return isNaN(p) ? 0 : p; }
  return 0;
}
/* Same allow-list idea as safeMediaSrc, self-contained for the pure
   section: only base64 data URLs of kinds this app itself produces
   (plus generic base64 for small inline files). Anything else in a
   backup file is dropped, never rendered. */
function backupSafeDataUrl(s, type) {
  var v = String(s || '');
  if (!v || v.length > BACKUP_MAX_DATA_URL) return null;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  if (/^data:audio\/(mpeg|wav|ogg|mp4|webm|x-wav);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  if (/^data:video\/(mp4|webm|ogg|quicktime|x-matroska);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  if (type === 'file' && /^data:[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+;base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return null;
}
/* Storage URLs: only this project's own chat-files/ objects, the
   same rule safeFileUrl applies at render time. */
function backupSafeFileUrl(s, bucket) {
  var v = String(s || '');
  var b = bucket || 'ksri-8974b.firebasestorage.app';
  var prefix = 'https://firebasestorage.googleapis.com/v0/b/' + b + '/o/chat-files%2F';
  if (v.indexOf(prefix) !== 0) return null;
  if (/[<>"'`\s\\]/.test(v) || v.length > 4000) return null;
  return v;
}
function backupSanitizePoll(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.options)) return null;
  var options = [];
  p.options.slice(0, 12).forEach(function (o) {
    if (!o || typeof o !== 'object') return;
    var text = backupStr(o.text, 500);
    if (!text) return;
    options.push({ text: text, votes: (typeof o.votes === 'number' && o.votes > 0) ? Math.floor(o.votes) : 0 });
  });
  if (options.length < 2) return null;
  return {
    question: backupStr(p.question, 1000),
    options: options,
    voted: (typeof p.voted === 'number' && p.voted >= 0 && p.voted < options.length) ? Math.floor(p.voted) : null
  };
}
/* One message, from any of the three shapes it can arrive in:
   a raw Firestore doc, a local state message, or a backup message.
   Returns the backup shape, or null when the entry is unusable or
   was deleted for the backup owner (a backup must not resurrect
   what the owner deleted for themselves). */
function backupNormalizeMessage(raw, ctx) {
  if (!raw || typeof raw !== 'object') return null;
  var accountUid = (ctx && ctx.accountUid) || null;
  var id = backupStr(raw.id || raw._id, 200);
  if (!id || id === 'preview') return null; /* 'preview' is the chat-list placeholder, not a message */
  if (raw.deletedForMe) return null;
  if (accountUid && Array.isArray(raw.deletedFor) && raw.deletedFor.indexOf(accountUid) !== -1) return null;
  if (raw.pendingUpload) return null; /* a local upload bubble, never a sent message */
  var type = BACKUP_MESSAGE_TYPES.indexOf(raw.type) !== -1 ? raw.type : 'text';
  var senderId = backupStr(raw.senderId, 200) || null;
  var fromMe;
  if (typeof raw.fromMe === 'boolean') fromMe = raw.fromMe;
  else if (senderId && accountUid) fromMe = senderId === accountUid;
  else fromMe = raw.from === 'me';
  var senderName = backupStr(raw.senderName, 200) ||
    (fromMe ? '' : (raw.from && raw.from !== 'me' && raw.from !== 'other' ? backupStr(raw.from, 200) : ''));
  var deleted = !!raw.deleted;
  var viewOnce = !!raw.viewOnce;
  var m = {
    id: id,
    senderId: senderId,
    senderName: senderName,
    fromMe: fromMe,
    text: deleted ? '' : backupStr(raw.text),
    type: type,
    time: backupTimeMs(raw.time != null ? raw.time : raw.createdAt),
    edited: !!raw.edited,
    deleted: deleted,
    replyTo: backupStr(raw.replyTo, 200) || null,
    starred: !!raw.starred
  };
  var reactions = [];
  if (Array.isArray(raw.reactions)) reactions = raw.reactions;
  else if (raw.reactions && typeof raw.reactions === 'object') {
    reactions = Object.keys(raw.reactions).filter(function (k) { return raw.reactions[k]; });
  }
  reactions = reactions.filter(function (r) { return typeof r === 'string' && r.length <= 16; }).slice(0, 20);
  if (reactions.length) m.reactions = reactions;
  if (raw.status === 'read' || raw.status === 'delivered' || raw.status === 'sent') m.status = raw.status;
  if (type === 'poll') {
    var poll = backupSanitizePoll(raw.poll);
    if (poll) m.poll = poll;
    else { m.type = 'text'; if (!m.text) m.text = 'Poll (could not be read from the backup)'; }
  }
  if (raw.fileName) m.fileName = backupStr(raw.fileName, 300);
  if (typeof raw.fileSize === 'number' && raw.fileSize > 0) m.fileSize = Math.floor(raw.fileSize);
  if (raw.fileType) m.fileType = backupStr(raw.fileType, 200);
  if (raw.fileKind) m.fileKind = backupStr(raw.fileKind, 50);
  if (typeof raw.voiceSecs === 'number' && raw.voiceSecs > 0) m.voiceSecs = Math.round(raw.voiceSecs);
  if (type === 'live-location') {
    if (raw.liveLocationUid) m.liveLocationUid = backupStr(raw.liveLocationUid, 200);
    if (typeof raw.liveLocationUntil === 'number') m.liveLocationUntil = raw.liveLocationUntil;
  }
  /* Media. View-once and deleted media are stripped here, at the
     single choke point, so no caller can leak them into a file or
     resurrect them from one. */
  var hadMediaRef = !!(raw.dataUrl || raw.fileUrl || raw.p2pTransferId || raw.p2pGroupId || raw.p2p);
  if (viewOnce) {
    m.viewOnce = true;
    m.viewOnceState = raw.viewOnceState === 'viewed' ? 'viewed' : 'unopened';
    m.mediaExcluded = 'view-once';
  } else if (deleted) {
    if (hadMediaRef) m.mediaExcluded = 'deleted';
  } else {
    var dataUrl = raw.dataUrl ? backupSafeDataUrl(raw.dataUrl, type) : null;
    if (dataUrl) m.dataUrl = dataUrl;
    var fileUrl = raw.fileUrl ? backupSafeFileUrl(raw.fileUrl, ctx && ctx.bucket) : null;
    if (fileUrl) m.fileUrl = fileUrl;
    if (raw.p2pTransferId || raw.p2pGroupId || raw.p2p) m.p2p = true;
    if ((type === 'image' || type === 'video' || type === 'voice' || type === 'file') && !m.dataUrl && !m.fileUrl) {
      m.mediaMissing = true; /* bytes are elsewhere (P2P / Documents/Ksri) or were unusable */
    }
  }
  return m;
}
function backupNormalizeChat(raw, ctx) {
  if (!raw || typeof raw !== 'object') return null;
  var id = backupStr(raw.id || raw._id, 200);
  if (!id) return null;
  var participants = [];
  (Array.isArray(raw.participants) ? raw.participants : []).slice(0, 500).forEach(function (p) {
    if (typeof p === 'string' && p) participants.push({ uid: backupStr(p, 200), name: '' });
    else if (p && typeof p === 'object' && p.uid) participants.push({ uid: backupStr(p.uid, 200), name: backupStr(p.name, 200) });
  });
  var isGroup = raw.isGroup != null ? !!raw.isGroup : (raw.type === 'group');
  var kind = raw.kind === 'notes' || raw.isNotes ? 'notes' : (isGroup ? 'group' : 'dm');
  var seen = {};
  var messages = [];
  var skipped = 0, duplicates = 0;
  (Array.isArray(raw.messages) ? raw.messages : []).forEach(function (rm) {
    if (messages.length >= BACKUP_MAX_MESSAGES_PER_CHAT) { skipped++; return; }
    var m = backupNormalizeMessage(rm, ctx);
    if (!m) { skipped++; return; }
    if (seen[m.id]) { duplicates++; return; }
    seen[m.id] = true;
    messages.push(m);
  });
  messages.sort(function (a, b) { return (a.time - b.time) || (a.id < b.id ? -1 : 1); });
  var chat = {
    id: id,
    name: backupStr(raw.name, 300) || (kind === 'group' ? 'Group' : 'Ksri chat'),
    kind: kind,
    isGroup: isGroup,
    participants: participants,
    messages: messages
  };
  if (raw.otherUid) chat.otherUid = backupStr(raw.otherUid, 200);
  if (raw.admin) chat.admin = backupStr(raw.admin, 200);
  if (raw.color) chat.color = backupStr(raw.color, 50);
  var prefs = {};
  ['pinned', 'muted'].forEach(function (k) {
    var v = raw.prefs && typeof raw.prefs === 'object' ? raw.prefs[k] : raw[k];
    if (typeof v === 'boolean') prefs[k] = v;
  });
  var wallpaper = (raw.prefs && raw.prefs.wallpaper) || raw.wallpaper;
  if (typeof wallpaper === 'string' && wallpaper.length <= 50) prefs.wallpaper = wallpaper;
  if (Object.keys(prefs).length) chat.prefs = prefs;
  return { chat: chat, skippedMessages: skipped, duplicateMessages: duplicates };
}
/* Local items (notes/tasks/events/reminders): plain JSON only,
   size-capped, secret-looking keys stripped. Settings never pass
   through here at all. */
function backupSanitizeLocalItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  var clone;
  try { clone = JSON.parse(JSON.stringify(item)); } catch (e) { return null; }
  ['appLockPin', 'lockPin', 'password', 'pin'].forEach(function (k) { delete clone[k]; });
  var text = '';
  try { text = JSON.stringify(clone); } catch (e) { return null; }
  if (text.length > 20000) return null;
  if (!clone.id) clone.id = 'bk-' + backupHash(text);
  return clone;
}
function backupSanitizeLocal(local) {
  var out = { notes: [], todos: [], events: [], reminders: [] };
  var skipped = 0;
  Object.keys(out).forEach(function (key) {
    var seen = {};
    (local && Array.isArray(local[key]) ? local[key] : []).slice(0, 5000).forEach(function (item) {
      var clean = backupSanitizeLocalItem(item);
      if (!clean || seen[clean.id]) { skipped++; return; }
      seen[clean.id] = true;
      out[key].push(clean);
    });
  });
  return { local: out, skipped: skipped };
}
/* Build a backup object from collected raw chats + local data.
   Chats with the same original id (a live chat and its restored
   copy) merge into one, messages unioned by id. */
function backupBuild(input) {
  var ctx = { accountUid: input.account && input.account.uid, bucket: input.bucket };
  var byId = {};
  var order = [];
  var skippedMessages = 0, duplicateMessages = 0, skippedChats = 0;
  (input.chats || []).forEach(function (raw) {
    var norm = backupNormalizeChat(raw, ctx);
    if (!norm) { skippedChats++; return; }
    skippedMessages += norm.skippedMessages;
    duplicateMessages += norm.duplicateMessages;
    var existing = byId[norm.chat.id];
    if (!existing) {
      if (order.length >= BACKUP_MAX_CHATS) { skippedChats++; return; }
      byId[norm.chat.id] = norm.chat;
      order.push(norm.chat.id);
      return;
    }
    var seen = {};
    existing.messages.forEach(function (m) { seen[m.id] = true; });
    norm.chat.messages.forEach(function (m) {
      if (seen[m.id]) { duplicateMessages++; return; }
      seen[m.id] = true;
      existing.messages.push(m);
    });
    existing.messages.sort(function (a, b) { return (a.time - b.time) || (a.id < b.id ? -1 : 1); });
    if (!existing.participants.length && norm.chat.participants.length) existing.participants = norm.chat.participants;
  });
  var local = backupSanitizeLocal(input.local);
  var backup = {
    app: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt || new Date().toISOString(),
    account: {
      uid: (input.account && input.account.uid) || null,
      name: backupStr(input.account && input.account.name, 200),
      email: backupStr(input.account && input.account.email, 300)
    },
    chats: order.map(function (id) { return byId[id]; }),
    local: local.local
  };
  return {
    backup: backup,
    stats: backupStats(backup),
    skippedMessages: skippedMessages,
    duplicateMessages: duplicateMessages,
    skippedChats: skippedChats,
    skippedLocal: local.skipped
  };
}
function backupStats(backup) {
  var s = {
    chats: 0, messages: 0, mediaEmbedded: 0, mediaEmbeddedBytes: 0,
    mediaReferenceOnly: 0, viewOnceExcluded: 0,
    notes: 0, todos: 0, events: 0, reminders: 0
  };
  (backup.chats || []).forEach(function (c) {
    s.chats++;
    (c.messages || []).forEach(function (m) {
      s.messages++;
      if (m.dataUrl) { s.mediaEmbedded++; s.mediaEmbeddedBytes += m.dataUrl.length; }
      else if (m.mediaMissing || m.fileUrl) s.mediaReferenceOnly++;
      if (m.mediaExcluded === 'view-once') s.viewOnceExcluded++;
    });
  });
  ['notes', 'todos', 'events', 'reminders'].forEach(function (k) {
    s[k] = (backup.local && Array.isArray(backup.local[k])) ? backup.local[k].length : 0;
  });
  return s;
}
/* The old whole-state export ({format:'ksri-backup-v1', state}):
   read its chats + local items, ignore its settings/user entirely
   (they can contain the App Lock PIN). */
function backupFromLegacy(obj) {
  var st = obj && obj.state;
  if (!st || !Array.isArray(st.chats)) return null;
  return {
    exportedAt: obj.exportedAt || null,
    account: {
      uid: (st.user && st.user.uid) || null,
      name: (st.user && st.user.name) || '',
      email: (st.user && st.user.value && String(st.user.value).indexOf('@') !== -1) ? st.user.value : ''
    },
    chats: st.chats,
    local: { notes: st.notes, todos: st.todos, events: st.events, reminders: st.reminders }
  };
}
/* Validate a parsed backup object fully, before anything is
   written. Returns {ok:true, backup, stats, warnings} with every
   chat/message re-sanitised (a hand-edited file gets the same
   treatment as our own), or {ok:false, code, error}. */
function backupValidate(obj, bucket) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, code: 'not-a-backup', error: 'That file is not a Ksri backup.' };
  }
  if (obj.format === 'ksri-backup-v1') {
    var legacy = backupFromLegacy(obj);
    if (!legacy) return { ok: false, code: 'not-a-backup', error: 'That old-format backup file is damaged — it has no chats in it.' };
    var builtLegacy = backupBuild({ exportedAt: legacy.exportedAt, account: legacy.account, chats: legacy.chats, local: legacy.local, bucket: bucket });
    return { ok: true, backup: builtLegacy.backup, stats: builtLegacy.stats, legacy: true,
      warnings: ['This is an old-format backup. Its settings were ignored; only chats, notes, tasks, events and reminders will be restored.'],
      skippedMessages: builtLegacy.skippedMessages, duplicateMessages: builtLegacy.duplicateMessages, skippedLocal: builtLegacy.skippedLocal };
  }
  if (obj.app !== BACKUP_FORMAT) {
    return { ok: false, code: 'not-a-backup', error: 'That file is not a Ksri backup.' };
  }
  if (typeof obj.version !== 'number') {
    return { ok: false, code: 'corrupt', error: 'That backup file is damaged — it has no version number.' };
  }
  if (obj.version > BACKUP_VERSION) {
    return { ok: false, code: 'newer-version', error: 'That backup was made by a newer version of Ksri (backup version ' + obj.version + '). Update Ksri first, then restore it.' };
  }
  if (!Array.isArray(obj.chats)) {
    return { ok: false, code: 'corrupt', error: 'That backup file is damaged — its chat list is missing.' };
  }
  if (obj.chats.length > BACKUP_MAX_CHATS) {
    return { ok: false, code: 'too-large', error: 'That backup has more chats than Ksri can restore safely.' };
  }
  var totalMessages = 0;
  for (var i = 0; i < obj.chats.length; i++) {
    var c = obj.chats[i];
    if (c && Array.isArray(c.messages)) totalMessages += c.messages.length;
  }
  if (totalMessages > BACKUP_MAX_MESSAGES_TOTAL) {
    return { ok: false, code: 'too-large', error: 'That backup has more messages than Ksri can restore safely.' };
  }
  var built = backupBuild({
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null,
    account: obj.account || {},
    chats: obj.chats,
    local: obj.local || {},
    bucket: bucket
  });
  var warnings = [];
  if (built.skippedMessages) warnings.push(built.skippedMessages + ' unreadable or deleted-for-you message(s) in the file will be skipped.');
  if (built.duplicateMessages) warnings.push(built.duplicateMessages + ' duplicate message(s) in the file will be skipped.');
  if (built.skippedChats) warnings.push(built.skippedChats + ' unreadable chat(s) in the file will be skipped.');
  return { ok: true, backup: built.backup, stats: built.stats, warnings: warnings,
    skippedMessages: built.skippedMessages, duplicateMessages: built.duplicateMessages, skippedLocal: built.skippedLocal };
}
function backupParseText(text, bucket) {
  var obj;
  try { obj = JSON.parse(text); } catch (e) {
    return { ok: false, code: 'corrupt', error: 'That file could not be read — it is damaged, or it is not a Ksri backup file.' };
  }
  if (obj && obj.app === BACKUP_FORMAT && obj.encrypted) {
    if (typeof obj.version === 'number' && obj.version > BACKUP_VERSION) {
      return { ok: false, code: 'newer-version', error: 'That backup was made by a newer version of Ksri (backup version ' + obj.version + '). Update Ksri first, then restore it.' };
    }
    return { ok: false, code: 'encrypted', envelope: obj };
  }
  return backupValidate(obj, bucket);
}
/* Backup message -> local state message (the shape messageHtml
   renders). Media the backup does not carry becomes an honest
   note on the bubble instead of a broken attachment. */
function backupLocalMessage(bm, includeMedia) {
  var m = {
    id: bm.id,
    from: bm.fromMe ? 'me' : (bm.senderName || 'Ksri user'),
    senderId: bm.senderId || null,
    text: bm.text || '',
    time: bm.time || 0,
    type: bm.type,
    ticks: 2,
    starred: !!bm.starred,
    reactions: {},
    edited: !!bm.edited,
    deleted: !!bm.deleted,
    replyTo: bm.replyTo || null,
    restored: true
  };
  (bm.reactions || []).forEach(function (r) { m.reactions[r] = true; });
  if (bm.poll) m.poll = bm.poll;
  if (bm.fileName) m.fileName = bm.fileName;
  if (bm.fileSize) m.fileSize = bm.fileSize;
  if (bm.fileType) m.fileType = bm.fileType;
  if (bm.fileKind) m.fileKind = bm.fileKind;
  if (bm.voiceSecs) m.voiceSecs = bm.voiceSecs;
  if (bm.liveLocationUid) m.liveLocationUid = bm.liveLocationUid;
  if (bm.liveLocationUntil) m.liveLocationUntil = bm.liveLocationUntil;
  if (bm.viewOnce) {
    /* The media was deliberately never backed up. A plain note is
       honest; a "tap to view" placeholder would promise media
       that does not exist. */
    m.type = 'text';
    m.text = (bm.type === 'video' ? 'View-once video' : 'View-once photo') + ' — not included in the backup';
    return m;
  }
  if (!bm.deleted) {
    if (bm.dataUrl && includeMedia) m.dataUrl = bm.dataUrl;
    else if (bm.dataUrl && !includeMedia) m.backupNote = 'Photo/file stored in the backup was not restored (you chose text only)';
    if (bm.fileUrl) m.fileUrl = bm.fileUrl;
    if (bm.p2p) m.p2pRestored = true;
    if (bm.mediaMissing && !m.dataUrl && !m.fileUrl) {
      m.backupNote = bm.p2p
        ? 'Direct-transfer file — its bytes are not in the backup (check Documents/Ksri)'
        : 'File itself is not in the backup';
    }
  }
  return m;
}
/* Merge a validated backup into the chat list as read-only local
   copies. Pure: returns a NEW chats array (only restored copies
   are cloned; live chats pass through untouched) plus a per-chat
   report. Dedupe is by original chat id + message id, so
   restoring the same file twice adds nothing. */
function backupMergeRestored(existingChats, backup, opts) {
  var includeMedia = !opts || opts.includeMedia !== false;
  var chats = (existingChats || []).slice();
  var report = [];
  (backup.chats || []).forEach(function (bc) {
    var restoredId = backupRestoredChatId(bc.id);
    var idx = -1;
    for (var i = 0; i < chats.length; i++) {
      if (chats[i].restored && chats[i].restoredFrom === bc.id) { idx = i; break; }
    }
    var isNew = idx === -1;
    var chat;
    if (isNew) {
      chat = {
        id: restoredId,
        name: bc.name + ' (restored)',
        restoredName: bc.name,
        restored: true,
        restoredFrom: bc.id,
        restoredAt: (opts && opts.now) || Date.now(),
        real: false,
        isGroup: !!bc.isGroup,
        isNotes: bc.kind === 'notes',
        participants: (bc.participants || []).map(function (p) { return p.uid; }),
        participantNames: bc.participants || [],
        otherUid: bc.otherUid || null,
        admin: bc.admin || null,
        color: bc.color || '#8A7B66',
        folder: bc.isGroup ? 'groups' : 'personal',
        pinned: !!(bc.prefs && bc.prefs.pinned),
        muted: !!(bc.prefs && bc.prefs.muted),
        archived: false,
        locked: false,
        online: false,
        typing: false,
        unread: 0,
        disappearing: 'off',
        wallpaper: (bc.prefs && bc.prefs.wallpaper) || 'default',
        members: null,
        messages: []
      };
      chats.push(chat);
    } else {
      chat = JSON.parse(JSON.stringify(chats[idx]));
      chat.archived = false; /* an explicit restore should be findable */
      chats[idx] = chat;
    }
    var byId = {};
    chat.messages.forEach(function (m, mi) { byId[m.id] = mi; });
    var added = 0, updated = 0, unchanged = 0;
    bc.messages.forEach(function (bm) {
      var local = backupLocalMessage(bm, includeMedia);
      if (byId[local.id] == null) {
        byId[local.id] = chat.messages.length;
        chat.messages.push(local);
        added++;
      } else {
        var prev = chat.messages[byId[local.id]];
        local.starred = !!prev.starred || !!local.starred; /* a local star survives a re-restore */
        if (JSON.stringify(prev) === JSON.stringify(local)) unchanged++;
        else { chat.messages[byId[local.id]] = local; updated++; }
      }
    });
    chat.messages.sort(function (a, b) { return (a.time - b.time) || (a.id < b.id ? -1 : 1); });
    report.push({
      originalId: bc.id, restoredId: chat.id, name: bc.name, isNew: isNew,
      added: added, updated: updated, unchanged: unchanged, total: chat.messages.length
    });
  });
  return { chats: chats, report: report };
}
function backupMergeLocal(existingLocal, backupLocal) {
  var out = {};
  var report = {};
  ['notes', 'todos', 'events', 'reminders'].forEach(function (key) {
    var existing = (existingLocal && Array.isArray(existingLocal[key])) ? existingLocal[key] : [];
    var seen = {};
    existing.forEach(function (item) { if (item && item.id) seen[item.id] = true; });
    var merged = existing.slice();
    var added = 0, skipped = 0;
    ((backupLocal && backupLocal[key]) || []).forEach(function (item) {
      if (!item || seen[item.id]) { skipped++; return; }
      seen[item.id] = true;
      merged.push(item);
      added++;
    });
    out[key] = merged;
    report[key] = { added: added, skipped: skipped };
  });
  return { local: out, report: report };
}
/* ---- optional password encryption (WebCrypto) ----
   AES-GCM-256 with a PBKDF2-SHA256 key (210k iterations, random
   salt + IV per file). The envelope is self-describing; the
   plaintext inside is the ordinary backup JSON. A wrong password
   fails the GCM tag check and is reported as exactly that. */
function backupCrypto() {
  if (typeof crypto !== 'undefined' && crypto && crypto.subtle) return crypto;
  return null;
}
function backupBytesToB64(bytes) {
  var bin = '';
  var chunk = 0x8000;
  for (var i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function backupB64ToBytes(b64) {
  var bin = atob(String(b64 || ''));
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function backupTextToBytes(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  var utf8 = unescape(encodeURIComponent(text));
  var bytes = new Uint8Array(utf8.length);
  for (var i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
  return bytes;
}
function backupBytesToText(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  var bin = '';
  for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(bin));
}
function backupDeriveKey(c, password, salt, iterations) {
  return c.subtle.importKey('raw', backupTextToBytes(password), 'PBKDF2', false, ['deriveKey']).then(function (base) {
    return c.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  });
}
var BACKUP_KDF_ITERATIONS = 210000;
function backupEncryptText(plainText, password) {
  var c = backupCrypto();
  if (!c) {
    var e = new Error('Password protection is not available on this device.');
    e.code = 'crypto-unavailable';
    return Promise.reject(e);
  }
  var salt = c.getRandomValues(new Uint8Array(16));
  var iv = c.getRandomValues(new Uint8Array(12));
  return backupDeriveKey(c, password, salt, BACKUP_KDF_ITERATIONS).then(function (key) {
    return c.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, backupTextToBytes(plainText));
  }).then(function (cipher) {
    return {
      app: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      encrypted: true,
      exportedAt: new Date().toISOString(),
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: BACKUP_KDF_ITERATIONS, salt: backupBytesToB64(salt) },
      cipher: { name: 'AES-GCM', iv: backupBytesToB64(iv) },
      data: backupBytesToB64(new Uint8Array(cipher))
    };
  });
}
function backupDecryptEnvelope(envelope, password) {
  var c = backupCrypto();
  if (!c) {
    var e0 = new Error('Password-protected backups cannot be opened on this device.');
    e0.code = 'crypto-unavailable';
    return Promise.reject(e0);
  }
  var kdf = envelope && envelope.kdf, cipher = envelope && envelope.cipher;
  var iterations = kdf && kdf.iterations;
  if (!kdf || kdf.name !== 'PBKDF2' || !cipher || cipher.name !== 'AES-GCM' ||
      typeof iterations !== 'number' || iterations < 10000 || iterations > 1000000 ||
      typeof envelope.data !== 'string' || envelope.data.length > 300000000) {
    var e1 = new Error('That encrypted backup file is damaged.');
    e1.code = 'corrupt';
    return Promise.reject(e1);
  }
  var salt, iv, data;
  try {
    salt = backupB64ToBytes(kdf.salt);
    iv = backupB64ToBytes(cipher.iv);
    data = backupB64ToBytes(envelope.data);
  } catch (e) {
    var e2 = new Error('That encrypted backup file is damaged.');
    e2.code = 'corrupt';
    return Promise.reject(e2);
  }
  if (salt.length < 8 || salt.length > 64 || iv.length < 8 || iv.length > 32 || !data.length) {
    var e3 = new Error('That encrypted backup file is damaged.');
    e3.code = 'corrupt';
    return Promise.reject(e3);
  }
  return backupDeriveKey(c, password, salt, iterations).then(function (key) {
    return c.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, data);
  }).then(function (plain) {
    return backupBytesToText(new Uint8Array(plain));
  }).catch(function (err) {
    if (err && err.code) throw err;
    var e = new Error('Wrong password — that password does not open this backup.');
    e.code = 'wrong-password';
    throw e;
  });
}
/* === CHAT BACKUP PURE LOGIC END === */

/* ---- backup UI + device plumbing (DOM/state live here) ---- */
var backupPendingExport = null;  /* { built, text, fileName } awaiting Save/Share */
var backupPendingRestore = null; /* validated restore awaiting confirmation */
var backupPendingEnvelope = null; /* encrypted file awaiting its password */
var backupBusy = false;

function backupBucket() {
  return (window.KSRI_FIREBASE_CONFIG && window.KSRI_FIREBASE_CONFIG.storageBucket) || 'ksri-8974b.firebasestorage.app';
}
function backupIsNative() {
  return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
}
function backupDateLabel(iso) {
  var t = backupTimeMs(iso);
  return t ? new Date(t).toLocaleString() : 'date unknown';
}
function backupFileName(encrypted) {
  var d = new Date();
  function p(n) { return ('0' + n).slice(-2); }
  return 'ksri-backup-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
    '-' + p(d.getHours()) + p(d.getMinutes()) + (encrypted ? '-encrypted' : '') + '.json';
}
/* Read-only guard for restored copies: sending from one must never
   look like messaging the real person (and must never trigger the
   local simulated reply). Returns true when the action is blocked. */
function restoredChatGuard(chat) {
  if (!chat || !chat.restored) return false;
  toast('This is a restored backup copy on this phone only — open the original chat to message.');
  return true;
}
function openBackup() {
  var realChats = state.chats.filter(function (c) { return c.real; }).length;
  var restored = state.chats.filter(function (c) { return c.restored; }).length;
  var html = '<h3>' + ic('database') + ' Chat backup</h3>' +
    '<p class="muted small">' + realChats + ' real chat' + (realChats === 1 ? '' : 's') +
    (restored ? ' · ' + restored + ' restored cop' + (restored === 1 ? 'y' : 'ies') : '') +
    ' · ' + state.notes.length + ' notes · ' + state.todos.length + ' tasks · ' +
    state.events.length + ' events · ' + state.reminders.length + ' reminders</p>' +
    '<div class="backup-note">' + ic('shield') + '<span>A backup file contains your <b>private chats</b>. ' +
    'Keep it somewhere safe, or protect it with a password when you export.</span></div>' +
    '<p class="small">Export saves your chats and messages, Notes to Self, notes, tasks, events and reminders ' +
    'into one file. Photos and voice notes stored inside messages are included; big direct-transfer files are ' +
    'listed by name only (their bytes stay in Documents/Ksri). View-once media, settings and scheduled ' +
    'messages are never included.</p>' +
    '<p class="small">Restore adds the backup back as <b>read-only copies on this phone</b> (“… (restored)”). ' +
    'Nothing is sent to anyone, and your current chats are never wiped or changed.</p>' +
    '<button class="btn-primary" onclick="exportBackup()">' + ic('download') + ' Export backup</button>' +
    '<label style="margin-top:14px">Restore from a backup file</label>' +
    '<input id="backup-import-file" type="file" accept=".json,application/json" onchange="importBackup(event)">' +
    '<button class="btn-danger-outline" onclick="clearAllData()">Erase all Ksri data on this phone</button>' +
    '<p class="muted tiny">Erasing removes local data on this phone only. Your real chats stay in your account and come back when you sign in.</p>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
  openModal(html);
}
/* Fetch one real chat's full message history. The public
   KsriFirebase API only listens to the open chat (newest listener
   capped at the first 500), so a complete backup reads the same
   collection through the adapter's Firestore handle, paged.
   If that handle is unavailable (adapter changed), fall back to
   the listener and report truncation honestly. */
function backupFetchChatMessages(chat) {
  var F = window.KsriFirebase;
  var fs = F && F._fns && F._fns.fs;
  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (resolve, reject) {
      setTimeout(function () { reject(new Error('timed out')); }, ms);
    })]);
  }
  if (fs && F._db && fs.getDocs && fs.collection && fs.query && fs.orderBy && fs.limit) {
    var docs = [];
    var fromCache = false;
    var page = function (after) {
      var parts = [fs.collection(F._db, 'chats', chat.id, 'messages'), fs.orderBy('createdAt', 'asc')];
      if (after && fs.startAfter) parts.push(fs.startAfter(after));
      parts.push(fs.limit(500));
      return withTimeout(fs.getDocs(fs.query.apply(null, parts)), 30000).then(function (snap) {
        if (snap.metadata && snap.metadata.fromCache) fromCache = true;
        var last = null, count = 0;
        snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); last = d; count++; });
        if (docs.length >= BACKUP_MAX_MESSAGES_PER_CHAT) return { docs: docs, truncated: true, fromCache: fromCache };
        if (count === 500 && last && fs.startAfter) return page(last);
        return { docs: docs, truncated: count === 500 && !fs.startAfter, fromCache: fromCache };
      });
    };
    return page(null);
  }
  if (F && F.listenToMessages) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        try { unsub(); } catch (e) { /* ignore */ }
        reject(new Error('timed out'));
      }, 20000);
      var unsub = F.listenToMessages(chat.id, function (docs, err) {
        if (done) return; done = true;
        clearTimeout(timer);
        try { unsub(); } catch (e) { /* ignore */ }
        if (err) reject(err);
        else resolve({ docs: docs || [], truncated: (docs || []).length >= 500, fromCache: false });
      });
    });
  }
  return Promise.reject(new Error('chat history is not available'));
}
function backupCollectExport(onProgress) {
  var me = myUid();
  var realChats = state.chats.filter(function (c) { return c.real; });
  var localChats = state.chats.filter(function (c) {
    return !c.real && (c.isNotes || c.restored || !realMode);
  });
  var fetched = {};
  var failures = [];
  var truncated = [];
  var fromCacheChats = [];
  var queue = realChats.slice();
  var doneCount = 0;
  function worker() {
    var chat = queue.shift();
    if (!chat) return Promise.resolve();
    return backupFetchChatMessages(chat).then(function (res) {
      /* An empty read for a chat whose list preview proves it has
         messages means the history never reached this phone
         (offline, never opened) — fail loudly instead of writing
         a backup that silently misses the whole chat. */
      var hasPreview = (chat.messages || []).some(function (m) { return m.id === 'preview' && m.text; });
      if (!res.docs.length && hasPreview) throw new Error('history not on this phone yet');
      fetched[chat.id] = res.docs;
      if (res.truncated) truncated.push(chat.name);
      if (res.fromCache) fromCacheChats.push(chat.name);
    }).catch(function () {
      failures.push(chat.name);
    }).then(function () {
      doneCount++;
      if (onProgress) onProgress(doneCount, realChats.length);
      return worker();
    });
  }
  var workers = [];
  for (var i = 0; i < Math.min(3, realChats.length); i++) workers.push(worker());
  return Promise.all(workers).then(function () {
    if (failures.length) {
      var err = new Error('Could not read ' + failures.length + ' chat(s): ' + failures.slice(0, 5).join(', ') +
        (failures.length > 5 ? '…' : '') + '. No backup was made — check your connection and try again.');
      err.code = 'fetch-failed';
      throw err;
    }
    function participantList(chat) {
      return (chat.participants || []).map(function (uid) {
        var name = '';
        if (uid === me) name = state.user ? state.user.name : '';
        else if (realUserCache[uid]) name = realUserCache[uid].displayName || '';
        else if (!chat.isGroup && chat.otherUid === uid) name = chat.name;
        return { uid: uid, name: name };
      });
    }
    var rawChats = [];
    realChats.forEach(function (chat) {
      var starred = {};
      (chat.messages || []).forEach(function (m) { if (m.starred) starred[m.id] = true; });
      var messages = (fetched[chat.id] || []).map(function (d) {
        var copy = Object.assign({}, d);
        if (!copy.createdAt) copy.createdAt = Date.now(); /* server timestamp not acknowledged yet */
        if (starred[d._id]) copy.starred = true;
        if (!copy.senderName && copy.senderId && copy.senderId !== me && realUserCache[copy.senderId]) {
          copy.senderName = realUserCache[copy.senderId].displayName || '';
        }
        if (!copy.senderName && !chat.isGroup && copy.senderId === chat.otherUid) copy.senderName = chat.name;
        return copy;
      });
      rawChats.push({
        id: chat.id, name: chat.name, isGroup: !!chat.isGroup,
        participants: participantList(chat), otherUid: chat.otherUid || null,
        admin: chat.admin || null, color: chat.color,
        pinned: !!chat.pinned, muted: !!chat.muted, wallpaper: chat.wallpaper,
        messages: messages
      });
    });
    localChats.forEach(function (chat) {
      rawChats.push({
        id: chat.restored ? chat.restoredFrom : chat.id,
        name: chat.restored ? (chat.restoredName || chat.name.replace(/ \(restored\)$/, '')) : chat.name,
        isGroup: !!chat.isGroup, isNotes: !!chat.isNotes,
        participants: chat.participantNames && chat.participantNames.length ? chat.participantNames : participantList(chat),
        otherUid: chat.otherUid || null, admin: chat.admin || null, color: chat.color,
        pinned: !!chat.pinned, muted: !!chat.muted, wallpaper: chat.wallpaper,
        messages: (chat.messages || []).filter(function (m) { return !m._hiddenForMe; })
      });
    });
    var built = backupBuild({
      exportedAt: new Date().toISOString(),
      account: {
        uid: me,
        name: state.user ? state.user.name : '',
        email: state.user && state.user.value && String(state.user.value).indexOf('@') !== -1 ? state.user.value : ''
      },
      chats: rawChats,
      local: { notes: state.notes, todos: state.todos, events: state.events, reminders: state.reminders },
      bucket: backupBucket()
    });
    built.truncatedChats = truncated;
    built.fromCacheChats = fromCacheChats;
    return built;
  });
}
function exportBackup() {
  if (backupBusy) return;
  backupBusy = true;
  backupPendingExport = null;
  openModal('<h3>' + ic('database') + ' Export backup</h3>' +
    '<p class="small" id="backup-progress">Reading your chats…</p>' +
    '<p class="muted small">Every chat is read fresh, so the backup is complete — not just the chat you have open.</p>');
  backupCollectExport(function (done, total) {
    var el = $('backup-progress');
    if (el) el.textContent = 'Reading your chats… ' + done + ' of ' + total;
  }).then(function (built) {
    backupBusy = false;
    var text = JSON.stringify(built.backup, null, 2);
    backupPendingExport = { built: built, text: text };
    backupShowExportSummary();
  }).catch(function (err) {
    backupBusy = false;
    openModal('<h3>' + ic('database') + ' Export backup</h3>' +
      '<p class="error">' + esc(plainError(err, 'Could not make the backup.')) + '</p>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="openBackup()">Back</button>' +
      '<button class="btn-primary" onclick="exportBackup()">Try again</button></div>');
  });
}
function backupShowExportSummary() {
  var pending = backupPendingExport;
  if (!pending) { openBackup(); return; }
  var s = pending.built.stats;
  var size = pending.text.length;
  var native = backupIsNative();
  var lines = [
    s.chats + ' chats · ' + s.messages + ' messages',
    s.mediaEmbedded + ' photos / voice notes / small files included (' + formatFileSize(s.mediaEmbeddedBytes) + ')',
    s.mediaReferenceOnly + ' big files listed by name only — their bytes stay in Documents/Ksri',
    s.notes + ' notes · ' + s.todos + ' tasks · ' + s.events + ' events · ' + s.reminders + ' reminders'
  ];
  if (s.viewOnceExcluded) lines.push(s.viewOnceExcluded + ' view-once item(s) left out, as always');
  if (pending.built.skippedMessages) lines.push(pending.built.skippedMessages + ' deleted-for-you / unreadable message(s) left out');
  var html = '<h3>' + ic('database') + ' Export backup</h3>' +
    '<div class="backup-list">' + lines.map(function (l) { return '<div>' + ic('check') + '<span>' + esc(l) + '</span></div>'; }).join('') + '</div>' +
    '<p class="small">File size: <b>' + formatFileSize(size) + '</b>' +
    (size > 25 * 1024 * 1024 ? ' — a large file; sharing it may be slow.' : '') + '</p>' +
    (pending.built.truncatedChats && pending.built.truncatedChats.length
      ? '<div class="backup-note backup-warn">' + ic('info') + '<span>These chats have more messages than could be read, so only the first 500 are included: ' +
        esc(pending.built.truncatedChats.join(', ')) + '</span></div>' : '') +
    (pending.built.fromCacheChats && pending.built.fromCacheChats.length
      ? '<div class="backup-note">' + ic('info') + '<span>Read from this phone’s offline copy (' +
        esc(pending.built.fromCacheChats.slice(0, 5).join(', ')) +
        (pending.built.fromCacheChats.length > 5 ? '…' : '') +
        '). If you are offline, very recent messages may be missing — export again when online for a complete copy.</span></div>' : '') +
    '<div class="backup-note backup-warn">' + ic('lock') + '<span>This file contains your <b>private chats</b>. ' +
    'Anyone who gets the file can read them unless you set a password below. ' +
    'If you forget the password, the backup can never be opened — Ksri cannot recover it.</span></div>' +
    '<label>Password (optional, recommended)</label>' +
    '<input id="backup-password" type="password" autocomplete="new-password" placeholder="Leave empty for no password">' +
    '<label>Repeat password</label>' +
    '<input id="backup-password2" type="password" autocomplete="new-password" placeholder="Repeat it">' +
    '<p class="error hidden" id="backup-export-error"></p>' +
    (native
      ? '<button class="btn-primary" onclick="backupDeliver(\'documents\')">' + ic('download') + ' Save to Documents/Ksri</button>' +
        '<button class="btn-outline" style="width:100%" onclick="backupDeliver(\'share\')">' + ic('forward') + ' Share backup file…</button>'
      : '<button class="btn-primary" onclick="backupDeliver(\'download\')">' + ic('download') + ' Download backup file</button>') +
    '<button class="btn-outline" style="width:100%" onclick="backupCancelExport()">Cancel</button>';
  openModal(html);
}
function backupCancelExport() { backupPendingExport = null; openBackup(); }
function backupCancelRestore() { backupPendingRestore = null; openBackup(); }
function backupCancelUnlock() { backupPendingEnvelope = null; openBackup(); }
function backupExportError(message) {
  var el = $('backup-export-error');
  if (el) { el.textContent = message; el.classList.remove('hidden'); }
  else toastError(message);
}
function backupDeliver(mode) {
  var pending = backupPendingExport;
  if (!pending || backupBusy) return;
  var pwEl = $('backup-password'), pw2El = $('backup-password2');
  var password = pwEl ? pwEl.value : '';
  var password2 = pw2El ? pw2El.value : '';
  if (password && password.length < 6) { backupExportError('Use a password of at least 6 characters, or leave it empty.'); return; }
  if (password !== password2) { backupExportError('The two passwords do not match.'); return; }
  backupBusy = true;
  var prepare = password
    ? backupEncryptText(pending.text, password).then(function (envelope) {
        return { text: JSON.stringify(envelope, null, 2), fileName: backupFileName(true), encrypted: true };
      })
    : Promise.resolve({ text: pending.text, fileName: backupFileName(false), encrypted: false });
  prepare.then(function (file) {
    if (mode === 'download' || !backupIsNative()) {
      var blob = new Blob([file.text], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.fileName;
      if (document.body && document.body.appendChild) {
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
      } else a.click();
      return { where: 'downloaded', fileName: file.fileName, encrypted: file.encrypted };
    }
    var Filesystem = getCapacitorPlugin('Filesystem');
    if (!Filesystem) throw new Error('File saving is not available in this build.');
    if (mode === 'share') {
      var Share = getCapacitorPlugin('Share');
      if (!Share) throw new Error('Sharing is not available in this build.');
      return Filesystem.writeFile({ path: file.fileName, data: file.text, directory: 'CACHE', encoding: 'utf8' })
        .then(function (res) {
          return Share.share({ title: 'Ksri chat backup', files: [res.uri], dialogTitle: 'Save or send your Ksri backup' });
        })
        .then(function () { return { where: 'shared', fileName: file.fileName, encrypted: file.encrypted }; })
        .catch(function (err) {
          var e = new Error('Sharing did not finish — the backup was not shared. You can save it to Documents/Ksri instead.');
          e.code = 'share-failed';
          throw e;
        });
    }
    return Filesystem.writeFile({ path: 'Ksri/' + file.fileName, data: file.text, directory: 'DOCUMENTS', recursive: true, encoding: 'utf8' })
      .then(function () { return { where: 'Documents/Ksri', fileName: file.fileName, encrypted: file.encrypted }; })
      .catch(function () {
        /* Scoped storage can refuse Documents: keep the file in the
           app cache and hand it to the share sheet so the user can
           still put it somewhere safe — and say exactly that. */
        var Share = getCapacitorPlugin('Share');
        if (!Share) throw new Error('Could not save to Documents/Ksri on this phone.');
        return Filesystem.writeFile({ path: file.fileName, data: file.text, directory: 'CACHE', encoding: 'utf8' })
          .then(function (res) {
            return Share.share({ title: 'Ksri chat backup', files: [res.uri], dialogTitle: 'Save your Ksri backup' });
          })
          .then(function () { return { where: 'shared (Documents/Ksri was not writable)', fileName: file.fileName, encrypted: file.encrypted }; });
      });
  }).then(function (result) {
    backupBusy = false;
    backupPendingExport = null;
    var s = pending.built.stats;
    openModal('<h3>' + ic('check') + ' Backup ' + (result.where === 'downloaded' ? 'downloaded' : result.where.indexOf('shared') === 0 ? 'shared' : 'saved') + '</h3>' +
      '<p class="small"><b>' + esc(result.fileName) + '</b>' +
      (result.where === 'Documents/Ksri' ? ' is in your <b>Documents/Ksri</b> folder.' : '') +
      '<br>' + s.chats + ' chats · ' + s.messages + ' messages' +
      (result.encrypted ? '<br>Password-protected — you will need that password to restore it.' : '<br>Not password-protected — keep the file private.') + '</p>' +
      '<button class="btn-primary" onclick="closeModal()">Done</button>');
  }).catch(function (err) {
    backupBusy = false;
    if (err && err.code === 'crypto-unavailable') {
      backupExportError('Password protection is not available on this device. Clear the password to export without one, or update the app.');
      return;
    }
    backupExportError(plainError(err, 'Could not save the backup file.'));
  });
}
function importBackup(ev) {
  var file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file || backupBusy) return;
  if (file.size > 200 * 1024 * 1024) { toastError('That file is too large to be a Ksri backup.'); return; }
  backupBusy = true;
  openModal('<h3>' + ic('database') + ' Restore backup</h3><p class="small">Reading the file…</p>');
  var reader = new FileReader();
  reader.onload = function () {
    backupBusy = false;
    backupHandleRestoreText(String(reader.result || ''));
  };
  reader.onerror = function () {
    backupBusy = false;
    openModal('<h3>' + ic('database') + ' Restore backup</h3>' +
      '<p class="error">That file could not be read. Nothing was changed.</p>' +
      '<button class="btn-outline" style="width:100%" onclick="openBackup()">Back</button>');
  };
  reader.readAsText(file);
}
function backupHandleRestoreText(text) {
  var parsed = backupParseText(text, backupBucket());
  if (parsed.code === 'encrypted') {
    backupPendingEnvelope = parsed.envelope;
    backupShowUnlock('');
    return;
  }
  if (!parsed.ok) {
    openModal('<h3>' + ic('database') + ' Restore backup</h3>' +
      '<p class="error">' + esc(parsed.error) + ' Nothing was changed.</p>' +
      '<button class="btn-outline" style="width:100%" onclick="openBackup()">Back</button>');
    return;
  }
  backupPendingRestore = parsed;
  backupShowRestoreSummary();
}
function backupShowUnlock(error) {
  openModal('<h3>' + ic('lock') + ' Password-protected backup</h3>' +
    '<p class="small">This backup is encrypted. Enter the password you set when you exported it.</p>' +
    '<label>Backup password</label>' +
    '<input id="backup-unlock-password" type="password" autocomplete="current-password" placeholder="Password">' +
    (error ? '<p class="error">' + esc(error) + '</p>' : '') +
    '<div class="modal-actions"><button class="btn-outline" onclick="backupCancelUnlock()">Cancel</button>' +
    '<button class="btn-primary" onclick="backupUnlock()">Unlock</button></div>');
}
function backupUnlock() {
  var envelope = backupPendingEnvelope;
  if (!envelope || backupBusy) return;
  var pwEl = $('backup-unlock-password');
  var password = pwEl ? pwEl.value : '';
  if (!password) { backupShowUnlock('Enter the backup password.'); return; }
  backupBusy = true;
  backupDecryptEnvelope(envelope, password).then(function (text) {
    backupBusy = false;
    backupPendingEnvelope = null;
    var parsed = backupParseText(text, backupBucket());
    if (!parsed.ok) {
      openModal('<h3>' + ic('database') + ' Restore backup</h3>' +
        '<p class="error">' + esc(parsed.error || 'That backup could not be read.') + ' Nothing was changed.</p>' +
        '<button class="btn-outline" style="width:100%" onclick="openBackup()">Back</button>');
      return;
    }
    backupPendingRestore = parsed;
    backupShowRestoreSummary();
  }).catch(function (err) {
    backupBusy = false;
    if (err && err.code === 'wrong-password') backupShowUnlock('Wrong password — that password does not open this backup. Try again.');
    else backupShowUnlock(plainError(err, 'That backup could not be opened.'));
  });
}
function backupShowRestoreSummary() {
  var pending = backupPendingRestore;
  if (!pending) { openBackup(); return; }
  var backup = pending.backup;
  var s = pending.stats;
  var me = myUid();
  var account = backup.account || {};
  var differentAccount = !!(account.uid && me && account.uid !== me);
  var liveIds = {};
  state.chats.forEach(function (c) { if (c.real) liveIds[c.id] = true; });
  var stillLive = backup.chats.filter(function (c) { return liveIds[c.id]; }).length;
  var warnings = (pending.warnings || []).slice();
  if (differentAccount) {
    warnings.push('This backup belongs to a different Ksri account' +
      (account.email ? ' (' + account.email + ')' : account.name ? ' (' + account.name + ')' : '') +
      '. It will still restore as read-only copies on this phone, shown as they were in the backup. Nothing is sent to anyone.');
  }
  if (stillLive) {
    warnings.push(stillLive + ' of these chats still exist in your account. The restore adds separate “(restored)” copies — the live chats are not changed.');
  }
  var missingLive = backup.chats.filter(function (c) { return c.kind !== 'notes' && !liveIds[c.id]; }).length;
  if (missingLive) {
    warnings.push(missingLive + ' chat(s) in this backup are not in your account any more (left, removed, or a different account). They restore as read-only copies on this phone only.');
  }
  if (s.mediaReferenceOnly) {
    warnings.push(s.mediaReferenceOnly + ' big file(s) are listed by name only; their bytes were never in the backup (check Documents/Ksri).');
  }
  if (s.viewOnceExcluded) {
    warnings.push(s.viewOnceExcluded + ' view-once item(s) were never backed up and cannot be restored.');
  }
  var mediaHeavy = s.mediaEmbeddedBytes > 3 * 1024 * 1024;
  var html = '<h3>' + ic('database') + ' Restore this backup?</h3>' +
    '<p class="small">Made <b>' + esc(backupDateLabel(backup.exportedAt)) + '</b>' +
    (account.name || account.email ? ' by <b>' + esc(account.name || account.email) + '</b>' : '') + '</p>' +
    '<div class="backup-list">' +
    '<div>' + ic('chat') + '<span>' + s.chats + ' chats · ' + s.messages + ' messages</span></div>' +
    '<div>' + ic('image') + '<span>' + s.mediaEmbedded + ' photos / voice notes / small files stored in the file (' + formatFileSize(s.mediaEmbeddedBytes) + ')</span></div>' +
    '<div>' + ic('note') + '<span>' + s.notes + ' notes · ' + s.todos + ' tasks · ' + s.events + ' events · ' + s.reminders + ' reminders</span></div>' +
    '</div>' +
    warnings.map(function (w) {
      return '<div class="backup-note backup-warn">' + ic('info') + '<span>' + esc(w) + '</span></div>';
    }).join('') +
    '<p class="small">Restoring <b>merges</b>: chats come back as read-only “(restored)” copies on this phone, ' +
    'duplicates are skipped, and your current chats, notes and tasks are never wiped or changed. ' +
    'Nothing is sent to other people.</p>' +
    '<label class="backup-check"><input type="checkbox" id="backup-include-media"' + (mediaHeavy ? '' : ' checked') + '> ' +
    '<span>Also restore the photos / voice notes / small files stored in the backup' +
    (mediaHeavy ? ' (a lot of media — this phone may not have room for all of it; text-only restore is safer)' : '') +
    '</span></label>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="backupCancelRestore()">Cancel</button>' +
    '<button class="btn-primary" onclick="confirmBackupRestore()">Restore (merge)</button></div>';
  openModal(html);
}
function confirmBackupRestore() {
  var pending = backupPendingRestore;
  if (!pending || backupBusy) return;
  var mediaEl = $('backup-include-media');
  var includeMedia = !mediaEl || mediaEl.checked;
  backupPendingRestore = null;
  /* Snapshot for a complete rollback: if local storage cannot
     hold the result, nothing is left half-restored. */
  var snapshot = JSON.stringify({
    chats: state.chats, notes: state.notes, todos: state.todos,
    events: state.events, reminders: state.reminders
  });
  var merged = backupMergeRestored(state.chats, pending.backup, { includeMedia: includeMedia, now: Date.now() });
  var mergedLocal = backupMergeLocal(
    { notes: state.notes, todos: state.todos, events: state.events, reminders: state.reminders },
    pending.backup.local);
  state.chats = merged.chats;
  state.notes = mergedLocal.local.notes;
  state.todos = mergedLocal.local.todos;
  state.events = mergedLocal.local.events;
  state.reminders = mergedLocal.local.reminders;
  save();
  if (!backupVerifyPersisted(merged.report)) {
    var snap = JSON.parse(snapshot);
    state.chats = snap.chats; state.notes = snap.notes; state.todos = snap.todos;
    state.events = snap.events; state.reminders = snap.reminders;
    save();
    renderChats();
    openModal('<h3>' + ic('database') + ' Restore did not fit</h3>' +
      '<p class="error">This phone does not have enough local storage for that backup, so nothing was restored and nothing was changed.</p>' +
      '<p class="small">Try again with “Also restore photos / voice notes…” turned off — messages and notes take far less room than media.</p>' +
      '<button class="btn-outline" style="width:100%" onclick="openBackup()">Back</button>');
    return;
  }
  renderChats();
  if (currentChatId) renderMessages();
  var totalAdded = 0, totalUpdated = 0, totalUnchanged = 0, newChats = 0;
  merged.report.forEach(function (r) {
    totalAdded += r.added; totalUpdated += r.updated; totalUnchanged += r.unchanged;
    if (r.isNew) newChats++;
  });
  var localAdded = ['notes', 'todos', 'events', 'reminders'].reduce(function (sum, k) {
    return sum + mergedLocal.report[k].added;
  }, 0);
  var rows = merged.report.slice(0, 30).map(function (r) {
    return '<div>' + ic(r.isNew ? 'plus' : 'check') + '<span><b>' + esc(r.name) + '</b> — ' +
      (r.added ? r.added + ' message(s) restored' : 'already up to date') +
      (r.updated ? ', ' + r.updated + ' updated' : '') +
      (r.unchanged ? ', ' + r.unchanged + ' already here' : '') + '</span></div>';
  }).join('');
  if (merged.report.length > 30) rows += '<div>' + ic('info') + '<span>and ' + (merged.report.length - 30) + ' more chats</span></div>';
  openModal('<h3>' + ic('check') + ' Backup restored</h3>' +
    '<p class="small">' + newChats + ' new restored chat(s) · ' + totalAdded + ' message(s) added' +
    (totalUpdated ? ' · ' + totalUpdated + ' updated' : '') +
    (totalUnchanged ? ' · ' + totalUnchanged + ' already here (skipped)' : '') +
    (localAdded ? ' · ' + localAdded + ' note/task/event/reminder item(s) added' : '') +
    '.<br>Find them in your chat list as “(restored)” copies. They live on this phone only.</p>' +
    '<div class="backup-list">' + rows + '</div>' +
    '<button class="btn-primary" onclick="closeModal()">Done</button>');
}
/* save() swallows a full-storage failure, so prove the restore
   actually persisted before claiming success. */
function backupVerifyPersisted(report) {
  try {
    var raw = localStorage.getItem(KEY);
    if (!raw) return false;
    var stored = JSON.parse(raw);
    var byId = {};
    (stored.chats || []).forEach(function (c) { byId[c.id] = c; });
    return report.every(function (r) {
      var chat = byId[r.restoredId];
      return chat && (chat.messages || []).length >= r.total;
    });
  } catch (e) { return false; }
}
function clearAllData() {
  confirmModal('Erase ALL Ksri data on this device (chats, statuses, settings)?', function () {
    localStorage.removeItem(KEY);
    location.reload();
  });
}
function openAbout() {
  openModal('<h3>About Ksri</h3><p>Ksri v1.0.0 — a WhatsApp-style messenger. Sign in with your Google account; your chats sync live and keep working offline.</p>' +
    '<p class="muted small">Beyond WhatsApp: scheduled messages, keyword smart replies, dictionary translation, chat folders, chat lock, polls, notes &amp; reminders, custom themes &amp; wallpapers, broadcast lists, Learning practice and photo cleanup.</p>' +
    '<p class="muted small">Built with Capacitor 8 · App ID com.hadhvik.ksri</p>' +
    '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
}

/* ---------- CLEAN UP PHOTOS: DUPLICATE IMAGES ----------
   Settings → Clean duplicate images. The native half is the local
   KsriMediaCleaner plugin (plugins/ksri-media-cleaner): it scans
   ALL photos on the phone via MediaStore, perceptual-hashes each
   one (64-bit dHash, hex; hashes cached natively so repeat scans
   are fast), streams batches back with progress, serves
   thumbnails for the results screen, and moves duplicates into
   Pictures/KsriDelete. Move mode depends on optional All-files
   access: when the user has deliberately enabled it in Android
   Settings, native direct file moves need no dialog; when it is
   off, RELATIVE_PATH updates use one system write-approval dialog
   for the whole batch on Android 11+. Grouping, best-pick and UI
   live here.

   Nothing is ever permanently deleted: the best copy of each photo
   stays exactly where it is, the rest move to the KsriDelete
   folder for the user to review and delete from their gallery app.
   Images already in KsriDelete are excluded from the scan (native
   query and again here), so re-running never re-groups copies that
   were already moved. Images only — videos are never touched.

   Partial photo access (Android 14+ "Select photos") is a
   first-class state: only the selected photos are visible, so
   duplicates among the rest cannot be found. The intro and
   results screens say so prominently and offer "Allow all
   photos" (re-request) and a deep link to Android Settings;
   access is re-checked whenever the app returns to the
   foreground, so upgrading in Settings is picked up on return.
   All-files access is re-checked the same way, so enabling
   automatic moves in Settings is picked up on return too. */
var DUP_DELETE_PATH = 'Pictures/KsriDelete';
/* Similarity sensitivity: two hashes within this many differing
   bits (of 64) count as the same photo. Identical / resized /
   recompressed copies differ by 0-3 bits; edited, watermarked or
   slightly cropped copies by roughly 4-8; burst shots and similar
   scenes by roughly 9-14; unrelated photos sit near 32 and almost
   never below 15. Strict (4) groups only near-identical copies.
   Balanced (8, the default) also catches edited/re-saved copies
   while false groups stay rare. Loose (12) also groups similar
   shots — the results are always review-first (keeper marked
   Keep, the rest Move, nothing moves without a tap; Android then
   either moves automatically with All-files access on or asks
   approval once with it off), so a loose group can be inspected
   before anything happens. Switching sensitivity regroups instantly
   from the hashes already scanned — no rescan. */
var DUP_SENSITIVITY_LEVELS = { strict: 4, balanced: 8, loose: 12 };
var DUP_SENSITIVITY_ORDER = ['strict', 'balanced', 'loose'];
var DUP_SENSITIVITY_LABELS = { strict: 'Strict', balanced: 'Balanced', loose: 'Loose' };
var DUP_SENSITIVITY_HINTS = {
  strict: 'Only near-identical copies.',
  balanced: 'Copies including edited and re-saved ones.',
  loose: 'Also similar shots — check each group carefully.'
};
var dupClean = null; /* { phase, access, allFilesAccess,
                        allFilesSupported, sensitivity, items,
                        scanned, total, skipped, cached, plan,
                        thumbs, result, error } */
var dupScanListener = null;
var dupVisibilityHandler = null;

function getMediaCleanerPlugin() { return getCapacitorPlugin('KsriMediaCleaner'); }
function dupStoredSensitivity() {
  try {
    var v = localStorage.getItem('ksri_dup_sensitivity');
    if (v && DUP_SENSITIVITY_LEVELS[v] !== undefined) return v;
  } catch (e) { /* storage unavailable; default below */ }
  return 'balanced';
}
function dupMaxDistance() {
  var level = (dupClean && dupClean.sensitivity) || 'balanced';
  return DUP_SENSITIVITY_LEVELS[level];
}

/* Hamming distance between two 16-char hex dHashes, via byte
   popcounts (the grouping pass compares many pairs, so this is
   kept allocation-light). `limit` lets the loop bail out early
   once the distance is already too big — most unlike pairs
   exceed it within a few bytes, which keeps grouping a big
   gallery, and regrouping on a sensitivity change, fast. */
var DUP_BYTE_BITS = (function () {
  var table = [];
  for (var i = 0; i < 256; i++) {
    var n = i, c = 0;
    while (n) { c += n & 1; n >>= 1; }
    table.push(c);
  }
  return table;
})();
function dupHashBytes(hash) {
  if (!hash || hash.length !== 16) return null;
  var bytes = [];
  for (var i = 0; i < 16; i += 2) bytes.push(parseInt(hash.substr(i, 2), 16));
  return bytes;
}
function dupByteDistance(a, b, limit) {
  if (!a || !b) return 999;
  var dist = 0;
  for (var i = 0; i < 8; i++) {
    dist += DUP_BYTE_BITS[a[i] ^ b[i]];
    if (limit !== undefined && dist > limit) return dist;
  }
  return dist;
}
function dupHashDistance(a, b, limit) {
  if (!a || !b || a.length !== b.length) return 999;
  return dupByteDistance(dupHashBytes(a), dupHashBytes(b), limit);
}
function isDupDeleteFolderPath(path) {
  var p = String(path || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  var target = DUP_DELETE_PATH.toLowerCase();
  return p === target || p.slice(-(target.length + 1)) === '/' + target || p.indexOf('/' + target + '/') !== -1;
}
/* The keeper: highest resolution, then largest file, then oldest
   (the original — dateTaken when known, else dateAdded), then
   lowest id so the pick is deterministic. */
function dupImageTime(img) { return img.dateTaken || img.dateAdded || 0; }
function pickBestImage(group) {
  var best = null;
  (group || []).forEach(function (img) {
    if (!best) { best = img; return; }
    var px = (img.width || 0) * (img.height || 0);
    var bestPx = (best.width || 0) * (best.height || 0);
    if (px !== bestPx) { if (px > bestPx) best = img; return; }
    if ((img.size || 0) !== (best.size || 0)) { if ((img.size || 0) > (best.size || 0)) best = img; return; }
    if (dupImageTime(img) !== dupImageTime(best)) { if (dupImageTime(img) < dupImageTime(best)) best = img; return; }
    if (img.id < best.id) best = img;
  });
  return best;
}
/* Group similar images with union-find: two images join one group
   when their hashes are within maxDistance bits. Identical
   hashes are bucketed first; the pairwise pass then only compares
   distinct hashes that could possibly be within the threshold.
   That candidate filter is what keeps regrouping instant on a
   big gallery: a naive all-pairs pass over 8,000 photos is 32M
   comparisons (many seconds), while the filter below cuts it to
   a few hundred thousand.
   How the filter works: split the 64-bit hash into 5 segments.
   If two hashes differ by at most maxDistance bits in total, at
   least one segment differs by at most floor(maxDistance/5) bits
   (otherwise every segment would differ by more and the total
   would exceed the threshold). So indexing each segment's value
   and, per photo, looking up segment values within that many bit
   flips finds every possible match — no true pair is missed
   (verified equivalent to brute force in testing), and unlike
   photos almost never share a near-identical segment.
   Images with no hash (Android could not decode them) and images
   already in the delete folder never group. */
var DUP_HASH_SEGMENTS = [[0, 13], [13, 13], [26, 13], [39, 13], [52, 12]]; /* [startBit, width] */
function dupSegmentValue(hi, lo, seg) {
  var start = seg[0], width = seg[1], v;
  if (start + width <= 32) v = lo >>> start;
  else if (start >= 32) v = hi >>> (start - 32);
  else v = (lo >>> start) | (hi << (32 - start));
  return v & ((1 << width) - 1);
}
/* All bit-flip masks with up to `flips` bits set within `width`
   bits — the segment values a match could hide under. */
function dupFlipMasks(width, flips) {
  var out = [0], i, j, k;
  if (flips >= 1) for (i = 0; i < width; i++) out.push(1 << i);
  if (flips >= 2) for (i = 0; i < width; i++) for (j = i + 1; j < width; j++) out.push((1 << i) | (1 << j));
  if (flips >= 3) for (i = 0; i < width; i++) for (j = i + 1; j < width; j++) for (k = j + 1; k < width; k++) out.push((1 << i) | (1 << j) | (1 << k));
  return out;
}
function groupDuplicateImages(items, maxDistance) {
  var limit = (maxDistance === undefined) ? DUP_SENSITIVITY_LEVELS.balanced : maxDistance;
  var usable = (items || []).filter(function (img) {
    return img && img.hash && !isDupDeleteFolderPath(img.path);
  });
  var parent = usable.map(function (_, i) { return i; });
  function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
  function union(a, b) { a = find(a); b = find(b); if (a !== b) parent[b] = a; }
  var firstByHash = {};
  var reps = [];      /* usable-index of each distinct hash */
  var repBytes = [];  /* its 8 hash bytes, for distance checks */
  var repSegs = [];   /* its 5 segment values, for the index */
  usable.forEach(function (img, i) {
    if (firstByHash[img.hash] !== undefined) { union(firstByHash[img.hash], i); return; }
    firstByHash[img.hash] = i;
    reps.push(i);
    repBytes.push(dupHashBytes(img.hash));
    var hi = parseInt(img.hash.slice(0, 8), 16) >>> 0;
    var lo = parseInt(img.hash.slice(8), 16) >>> 0;
    repSegs.push(DUP_HASH_SEGMENTS.map(function (seg) { return dupSegmentValue(hi, lo, seg); }));
  });
  var flips = Math.floor(limit / DUP_HASH_SEGMENTS.length);
  var masks = DUP_HASH_SEGMENTS.map(function (seg) { return dupFlipMasks(seg[1], flips); });
  var indexes = DUP_HASH_SEGMENTS.map(function () { return {}; });
  reps.forEach(function (_, r) {
    for (var s = 0; s < DUP_HASH_SEGMENTS.length; s++) {
      var bucket = indexes[s][repSegs[r][s]];
      if (!bucket) bucket = indexes[s][repSegs[r][s]] = [];
      bucket.push(r);
    }
  });
  for (var a = 0; a < reps.length; a++) {
    for (var s2 = 0; s2 < DUP_HASH_SEGMENTS.length; s2++) {
      var value = repSegs[a][s2];
      var segMasks = masks[s2];
      for (var m = 0; m < segMasks.length; m++) {
        var candidates = indexes[s2][value ^ segMasks[m]];
        if (!candidates) continue;
        for (var c = 0; c < candidates.length; c++) {
          var b = candidates[c];
          if (b <= a) continue;
          if (find(reps[a]) === find(reps[b])) continue;
          if (dupByteDistance(repBytes[a], repBytes[b], limit) <= limit) {
            union(reps[a], reps[b]);
          }
        }
      }
    }
  }
  var byRoot = {};
  usable.forEach(function (img, i) {
    var r = find(i);
    if (!byRoot[r]) byRoot[r] = [];
    byRoot[r].push(img);
  });
  return Object.keys(byRoot).map(function (r) { return byRoot[r]; })
    .filter(function (g) { return g.length > 1; });
}
/* The full plan the results screen renders and the move button
   acts on: per group the keeper plus the duplicates to move,
   biggest space saving first. The keeper is never in duplicates. */
function dupCleanPlan(items, maxDistance) {
  var groups = groupDuplicateImages(items, maxDistance).map(function (group) {
    var keeper = pickBestImage(group);
    var duplicates = group.filter(function (img) { return img !== keeper; });
    var bytes = duplicates.reduce(function (s, img) { return s + (img.size || 0); }, 0);
    return { keeper: keeper, duplicates: duplicates, bytes: bytes };
  }).sort(function (a, b) { return b.bytes - a.bytes; });
  return {
    groups: groups,
    duplicateCount: groups.reduce(function (s, g) { return s + g.duplicates.length; }, 0),
    duplicateBytes: groups.reduce(function (s, g) { return s + g.bytes; }, 0)
  };
}

function closeDupCleaner() {
  /* compressor: leaving stops any running compression */
  if (dupClean && dupClean.tools && dupClean.tools.compressor &&
      dupClean.tools.compressor.compressing) cancelCompression();
  var plugin = getMediaCleanerPlugin();
  var toolState = dupClean && dupClean.tools && dupClean.tools[dupClean.tool];
  if (dupClean && (dupClean.phase === 'scanning' ||
      (toolState && toolState.phase === 'scanning')) && plugin && plugin.cancelScan) {
    try { plugin.cancelScan(); } catch (e) { /* ignore */ }
  }
  removeDupScanListener();
  if (dupVisibilityHandler && document.removeEventListener) {
    document.removeEventListener('visibilitychange', dupVisibilityHandler);
  }
  dupVisibilityHandler = null;
  dupClean = null;
  var el = $('dupclean-screen'); if (!el) return;
  el.classList.add('hidden'); el.innerHTML = '';
}
function removeDupScanListener() {
  if (dupScanListener) {
    var handle = dupScanListener; dupScanListener = null;
    try {
      if (handle.remove) handle.remove();
      else if (handle.then) handle.then(function (h) { if (h && h.remove) h.remove(); });
    } catch (e) { /* ignore */ }
  }
}
/* Re-read photo-access and All-files-access state; re-render only
   if either changed (called on open and whenever the app returns
   to the foreground with the cleaner open). Returning from the
   All-files-access Settings page therefore turns the move mode
   automatic without closing and reopening the screen. */
function refreshDupAccess() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !dupClean) return;
  var session = dupClean;
  if (plugin.checkPhotoAccess) {
    plugin.checkPhotoAccess().then(function (res) {
      if (!dupClean || dupClean !== session) return;
      var state = res && res.state;
      if (!state || state === dupClean.access) return;
      var before = dupClean.access;
      dupClean.access = state;
      if (state === 'granted' && before === 'partial') {
        toast('All photos allowed — scan again to check your whole gallery');
      }
      if (dupClean.phase !== 'scanning' && dupClean.phase !== 'moving') renderDupCleaner();
    }).catch(function () { /* keep the last known state */ });
  }
  if (plugin.checkVideoAccess) {
    plugin.checkVideoAccess().then(function (res) {
      if (!dupClean || dupClean !== session || !res) return;
      var vstate = res.state;
      if (!vstate || vstate === dupClean.videoAccess) return;
      dupClean.videoAccess = vstate;
      var ts = dupClean.tools && dupClean.tools[dupClean.tool];
      if (dupClean.phase !== 'scanning' && dupClean.phase !== 'moving' &&
          !(ts && (ts.phase === 'scanning' || ts.phase === 'working'))) {
        renderDupCleaner();
      }
    }).catch(function () { /* keep the last known state */ });
  }
  if (plugin.checkAllFilesAccess) {
    plugin.checkAllFilesAccess().then(function (res) {
      if (!dupClean || dupClean !== session || !res) return;
      var granted = !!res.granted;
      var supported = res.supported !== false;
      if (granted === dupClean.allFilesAccess &&
          supported === dupClean.allFilesSupported) return;
      var before = dupClean.allFilesAccess;
      dupClean.allFilesAccess = granted;
      dupClean.allFilesSupported = supported;
      if (granted && before === false) {
        toast('Automatic moves are on — duplicates will move with no approval dialog');
      }
      /* downloads tool: pick up the grant on return from Settings */
      if (granted && dupClean.tool === 'downloads' &&
          dupClean.tools.downloads.phase === 'needsAccess') {
        loadDownloads();
        return;
      }
      if (dupClean.phase !== 'scanning' && dupClean.phase !== 'moving') renderDupCleaner();
    }).catch(function () {
      if (!dupClean || dupClean !== session || dupClean.allFilesAccess !== null) return;
      dupClean.allFilesAccess = false;
      dupClean.allFilesSupported = false;
      if (dupClean.phase !== 'scanning' && dupClean.phase !== 'moving') renderDupCleaner();
    });
  } else if (dupClean.allFilesAccess === null) {
    dupClean.allFilesAccess = false;
    dupClean.allFilesSupported = false;
    if (dupClean.phase !== 'scanning' && dupClean.phase !== 'moving') renderDupCleaner();
  }
}
/* "Allow all photos": re-requesting while access is partial is
   the Android 14+ upgrade path — the system dialog offers
   "Allow all" / "Select more". If it stays partial, point at
   Android Settings, which always works. */
function allowAllDupPhotos() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.requestPhotoAccess) { openDupAppSettings(); return; }
  plugin.requestPhotoAccess().then(function (res) {
    if (!dupClean) return;
    var before = dupClean.access;
    dupClean.access = res && res.state;
    if (dupClean.access === 'granted' && before === 'partial') {
      toast('All photos allowed — scan again to check your whole gallery');
    } else if (dupClean.access === 'partial') {
      toast('Still selected photos only — try Open Android Settings below');
    }
    renderDupCleaner();
  }).catch(function () {
    if (dupClean) renderDupCleaner();
  });
}
function openDupAppSettings() {
  var plugin = getMediaCleanerPlugin();
  if (plugin && plugin.openAppSettings) {
    plugin.openAppSettings().then(function (res) {
      if (!res || !res.opened) {
        toast('Open Android Settings → Apps → Ksri → Permissions → Photos');
      }
    }).catch(function () {
      toast('Open Android Settings → Apps → Ksri → Permissions → Photos');
    });
  } else {
    toast('Open Android Settings → Apps → Ksri → Permissions → Photos');
  }
}
/* Optional automatic moves: deep-link to Android's All-files-access
   page for Ksri. Declaring the permission does not grant it; the
   user turns on "Allow access to manage all files" there once.
   The foreground re-check picks the grant up on return. */
function enableAutomaticDupMoves() {
  var plugin = getMediaCleanerPlugin();
  var fallback = 'Open Android Settings → Apps → Special app access → All files access → Ksri';
  if (!plugin || !plugin.openAllFilesAccessSettings) { toast(fallback); return; }
  plugin.openAllFilesAccessSettings().then(function (res) {
    if (!res || !res.opened) toast(fallback);
  }).catch(function () { toast(fallback); });
}
/* Sensitivity switch: regroup instantly from the hashes already
   scanned (no rescan), remember the choice, and fetch thumbnails
   only for images newly brought into groups. */
function setDupSensitivity(level) {
  if (!dupClean || DUP_SENSITIVITY_LEVELS[level] === undefined) return;
  dupClean.sensitivity = level;
  try { localStorage.setItem('ksri_dup_sensitivity', level); } catch (e) { /* ignore */ }
  if (dupClean.phase === 'results') {
    dupClean.plan = dupCleanPlan(dupClean.items, dupMaxDistance());
    renderDupCleaner();
    fetchDupThumbnails();
  } else {
    renderDupCleaner();
  }
}
function startDupScan() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.scanImages) { renderDupCleaner(); return; }
  var begin = function () {
    dupClean.phase = 'scanning';
    dupClean.items = []; dupClean.scanned = 0; dupClean.total = 0;
    dupClean.skipped = 0; dupClean.cached = 0;
    dupClean.plan = null; dupClean.thumbs = {}; dupClean.result = null; dupClean.error = '';
    renderDupCleaner();
    removeDupScanListener();
    if (plugin.addListener) {
      dupScanListener = plugin.addListener('scanBatch', function (ev) {
        if (!dupClean || dupClean.phase !== 'scanning') return;
        (ev.items || []).forEach(function (img) { dupClean.items.push(img); });
        dupClean.scanned = ev.scanned || dupClean.items.length;
        dupClean.total = ev.total || dupClean.total;
        updateDupScanProgress();
      });
    }
    plugin.scanImages().then(function (res) {
      removeDupScanListener();
      if (!dupClean) return;
      dupClean.total = (res && res.total) || dupClean.total;
      dupClean.scanned = (res && res.scanned) || dupClean.items.length;
      dupClean.skipped = (res && res.skipped) || 0;
      dupClean.cached = (res && res.cached) || 0;
      if (res && res.cancelled) { dupClean.phase = 'intro'; renderDupCleaner(); return; }
      dupClean.plan = dupCleanPlan(dupClean.items, dupMaxDistance());
      dupClean.phase = 'results';
      renderDupCleaner();
      fetchDupThumbnails();
    }).catch(function (err) {
      removeDupScanListener();
      if (!dupClean) return;
      dupClean.phase = 'error';
      dupClean.error = (err && err.message) || 'The scan failed.';
      renderDupCleaner();
    });
  };
  if (dupClean.access === 'granted' || dupClean.access === 'partial') { begin(); return; }
  if (!plugin.requestPhotoAccess) { begin(); return; }
  plugin.requestPhotoAccess().then(function (res) {
    if (!dupClean) return;
    dupClean.access = res && res.state;
    if (dupClean.access === 'granted' || dupClean.access === 'partial') begin();
    else { dupClean.phase = 'denied'; renderDupCleaner(); }
  }).catch(function () {
    if (!dupClean) return;
    dupClean.phase = 'denied'; renderDupCleaner();
  });
}
function cancelDupScan() {
  var plugin = getMediaCleanerPlugin();
  if (plugin && plugin.cancelScan) { try { plugin.cancelScan(); } catch (e) { /* ignore */ } }
}
/* Progress updates touch only the count + bar, not the whole
   screen: a big gallery streams many batches, and rebuilding the
   DOM for each one is what made scanning feel sluggish. */
function updateDupScanProgress() {
  var count = $('dup-scan-count');
  var fill = $('dup-scan-fill');
  if (!count || !fill) { renderDupCleaner(); return; }
  count.textContent = dupClean.scanned + (dupClean.total ? ' of ' + dupClean.total : '') + ' photos compared';
  fill.style.width = (dupClean.total ? Math.round(dupClean.scanned / dupClean.total * 100) : 0) + '%';
}
/* Thumbnails only for images in duplicate groups that do not
   have one yet, fetched in chunks so the bridge never carries
   the whole gallery — regrouping at a looser sensitivity only
   fetches the newly grouped images. */
function fetchDupThumbnails() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.getThumbnails || !dupClean || !dupClean.plan) return;
  var ids = [];
  var seen = {};
  dupClean.plan.groups.forEach(function (g) {
    [g.keeper].concat(g.duplicates).forEach(function (img) {
      if (!dupClean.thumbs['image:' + img.id] && !seen[img.id]) { seen[img.id] = true; ids.push(img.id); }
    });
  });
  var next = function (i) {
    if (!dupClean || dupClean.phase !== 'results' || i >= ids.length) return;
    plugin.getThumbnails({ items: ids.slice(i, i + 48).map(function (id) {
      return { id: id, kind: 'image' };
    }) }).then(function (res) {
      if (!dupClean) return;
      var thumbs = (res && res.thumbnails) || {};
      Object.keys(thumbs).forEach(function (id) {
        if (typeof thumbs[id] === 'string' && thumbs[id].indexOf('data:image/jpeg;base64,') === 0) {
          dupClean.thumbs[id] = thumbs[id];
        }
      });
      renderDupCleaner();
      next(i + 48);
    }).catch(function () { next(i + 48); });
  };
  next(0);
}
function moveDupCleanDuplicates() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.moveToDeleteFolder || !dupClean || !dupClean.plan) return;
  var ids = [];
  dupClean.plan.groups.forEach(function (g) {
    g.duplicates.forEach(function (img) { ids.push(img.id); });
  });
  if (!ids.length) return;
  dupClean.phase = 'moving';
  renderDupCleaner();
  /* One plugin call with every duplicate id. Natively, All-files
     access on means direct file moves with no dialog; off means
     silent moves for Ksri-owned photos plus exactly one Android
     approval dialog for the rest of the batch. */
  plugin.moveToDeleteFolder({ ids: ids }).then(function (res) {
    if (!dupClean) return;
    dupClean.result = res || { moved: [], failed: [], cancelled: false };
    if (dupClean.result.mode === 'automatic') {
      dupClean.allFilesAccess = true;
      dupClean.allFilesSupported = true;
    } else if (dupClean.result.mode === 'approval' && dupClean.allFilesAccess === true) {
      // Access was turned off between the last check and the move,
      // so the approval flow ran; say so on the done screen.
      dupClean.allFilesAccess = false;
    }
    dupClean.phase = 'done';
    renderDupCleaner();
    var moved = (dupClean.result.moved || []).length;
    if (moved) toast(moved + ' duplicate' + (moved === 1 ? '' : 's') + ' moved to ' + DUP_DELETE_PATH);
  }).catch(function (err) {
    if (!dupClean) return;
    dupClean.phase = 'error';
    dupClean.error = (err && err.message) || 'The move failed.';
    renderDupCleaner();
  });
}
function dupThumbHtml(img, keep) {
  var thumb = dupClean.thumbs['image:' + img.id];
  var dims = (img.width && img.height) ? img.width + '×' + img.height + ' · ' : '';
  return '<div class="dup-thumb">' +
    (thumb ? '<img src="' + thumb + '" alt="">' : '<div class="dup-thumb-empty">' + ic('image') + '</div>') +
    '<span class="dup-chip ' + (keep ? 'keep' : 'move') + '">' + (keep ? 'Keep' : 'Move') + '</span>' +
    '<div class="dup-thumb-meta">' + esc(dims + formatFileSize(img.size || 0)) + '</div>' +
    '<div class="dup-thumb-meta muted">' + esc(img.path || '') + '</div>' +
    '</div>';
}
/* Partial-access warning + upgrade actions. Shown wherever the
   user might otherwise wonder why duplicates are missing: intro,
   results (empty or not) and done. */
function dupPartialBannerHtml() {
  if (!dupClean || dupClean.access !== 'partial') return '';
  return '<div class="dup-banner"><div class="t">Ksri can only see some of your photos</div>' +
    '<div class="m">You allowed access to selected photos only, so duplicates among the rest of your gallery cannot be found. Allow all photos so Ksri can compare everything.</div>' +
    '<button class="btn-primary" onclick="allowAllDupPhotos()">Allow all photos</button>' +
    '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button></div>';
}
/* Current move mode, stated plainly wherever the user is about to
   rely on it. Automatic only when All-files access is actually on;
   otherwise the one-dialog approval flow, with the optional
   one-time Settings grant offered — never promised before it is
   granted, and never mentioned as needed once it is on. */
function dupMoveModeHtml() {
  if (!dupClean || dupClean.allFilesAccess === null) {
    return '<div class="dup-move-mode"><div class="t">Moves: checking…</div>' +
      '<div class="m">Checking whether automatic moves are on.</div></div>';
  }
  if (dupClean.allFilesAccess) {
    return '<div class="dup-move-mode automatic"><div class="t">Moves: automatic — All files access is on</div>' +
      '<div class="m">Duplicates move straight into <b>' + esc(DUP_DELETE_PATH) + '</b> with no approval dialog. ' +
      'You can turn All files access off anytime in Android Settings; moves then ask your approval once instead.</div></div>';
  }
  if (dupClean.allFilesSupported === false) {
    return '<div class="dup-move-mode"><div class="t">Moves: Android will ask your approval once</div>' +
      '<div class="m">Automatic moves need Android 11 or later. On this phone, Android asks your approval in one dialog before duplicates move.</div></div>';
  }
  return '<div class="dup-move-mode"><div class="t">Moves: Android will ask your approval once</div>' +
    '<div class="m">Enable automatic moves to skip the dialog. Android Settings will ask you to allow Ksri full file access once; ' +
    'you can turn it off anytime. The cleaner works without it — moves then ask your approval in one dialog.</div>' +
    '<button class="btn-primary" onclick="enableAutomaticDupMoves()">Enable automatic moves</button></div>';
}
function dupMoveApprovalText() {
  if (dupClean && dupClean.allFilesAccess) {
    return 'Duplicates move automatically — no approval dialog.';
  }
  if (dupClean && dupClean.allFilesAccess === false) {
    return 'Android will ask your approval in one dialog before anything moves.';
  }
  return 'Android may ask your approval before anything moves.';
}
function dupSensitivityHtml() {
  var cur = dupClean.sensitivity;
  return '<div class="dup-sensitivity"><span class="muted small">Similarity</span>' +
    DUP_SENSITIVITY_ORDER.map(function (level) {
      return '<button class="chip' + (level === cur ? ' active' : '') +
        '" onclick="setDupSensitivity(\'' + level + '\')">' + DUP_SENSITIVITY_LABELS[level] + '</button>';
    }).join('') + '</div>' +
    '<div class="m">' + esc(DUP_SENSITIVITY_HINTS[cur]) + ' Changing this regroups instantly — no rescan needed.</div>';
}
function dupScanSummaryHtml() {
  return 'Compared ' + dupClean.scanned + ' photos' +
    (dupClean.cached ? ' (' + dupClean.cached + ' recognised from the last scan)' : '') +
    (dupClean.skipped ? '. ' + dupClean.skipped + ' photo' + (dupClean.skipped === 1 ? '' : 's') +
      ' could not be read and ' + (dupClean.skipped === 1 ? 'was' : 'were') + ' skipped — not compared' : '') + '.';
}

/* ---------- CLEAN UP PHOTOS HUB + TOOLS ----------
   Settings → Clean up photos opens a hub of cleanup tools:
   Duplicate images (the original flow above), KsriDelete
   review (the ONLY permanent-delete path), Blurry photos,
   Screenshots, Biggest files and Video duplicates. Every tool
   is review-first: items are shown with thumbnails and nothing
   moves or deletes without a tap. Except KsriDelete-empty,
   tools only MOVE items into Pictures/KsriDelete through the
   same two modes as duplicates (automatic with All-files
   access on, one approval dialog with it off). */
var CLEANUP_TOOLS = [
  { id: 'dashboard', group: 'Overview', icon: 'database', title: 'Storage dashboard',
    desc: 'See where photo and video space goes, and what can be reclaimed' },
  { id: 'delete', group: 'Overview', icon: 'trash', title: 'KsriDelete review',
    desc: 'Review the Delete folder, restore items, or permanently delete them' },
  { id: 'duplicates', group: 'Find duplicates', icon: 'image', title: 'Duplicate images',
    desc: 'Find similar photos, keep the best copy, move the rest to the Delete folder' },
  { id: 'videos', group: 'Find duplicates', icon: 'video', title: 'Video duplicates',
    desc: 'Find duplicate videos, keep the best copy, move the rest to the Delete folder' },
  { id: 'burst', group: 'Find duplicates', icon: 'image', title: 'Best of burst',
    desc: 'Near-identical shots taken seconds apart — keep the sharpest' },
  { id: 'chat', group: 'Clear clutter', icon: 'chat', title: 'Chat-app media',
    desc: 'WhatsApp, Telegram and other chat folders, oldest first to clear' },
  { id: 'screenshots', group: 'Clear clutter', icon: 'screen', title: 'Screenshots',
    desc: 'Clear out old screenshots in bulk' },
  { id: 'blur', group: 'Clear clutter', icon: 'eye', title: 'Blurry photos',
    desc: 'Find out-of-focus shots and move them to the Delete folder' },
  { id: 'dark', group: 'Clear clutter', icon: 'eye', title: 'Dark & overexposed',
    desc: 'Near-black pocket shots and blown-out photos' },
  { id: 'biggest', group: 'Clear clutter', icon: 'database', title: 'Biggest files',
    desc: 'Your largest photos and videos first — fastest way to free space' },
  /* compressor + downloads tools */
  { id: 'compressor', group: 'Clear clutter', icon: 'video', title: 'Video compressor',
    desc: 'Shrink your largest videos — originals move only after you review the copy' },
  { id: 'downloads', group: 'Clear clutter', icon: 'download', title: 'Downloads cleanup',
    desc: 'Old APKs, PDFs, ZIPs and other files in your Download folder' }
];
var CLEANUP_TOOL_GROUPS = ['Overview', 'Find duplicates', 'Clear clutter'];
/* Blur thresholds on the native Laplacian-variance score (256px
   grayscale decode): sharp detailed photos score in the
   hundreds or more, so even the loosest level stays well below
   a normal photo. Default is the middle, conservative level. */
var BLUR_LEVELS = { very: 25, blurry: 60, soft: 120 };
var BLUR_ORDER = ['very', 'blurry', 'soft'];
var BLUR_LABELS = { very: 'Very blurry', blurry: 'Blurry', soft: 'Slightly soft' };
var SCREENSHOT_AGES = [
  { id: '30', days: 30, label: 'Older than 30 days' },
  { id: '90', days: 90, label: 'Older than 90 days' },
  { id: 'all', days: 0, label: 'All screenshots' }
];
/* ===== VIDEO COMPRESSOR + DOWNLOADS CLEANUP: pure helpers =====
   Presets cap the SHORT side (720p = 720x1280 portrait) and set
   the video bitrate; audio is kept and estimated at 128 kbps.
   Estimates are duration-based and labelled approximate in the
   UI — the real size is only known after compression, and the
   original moves only after the copy is verified natively. */
var COMPRESS_PRESETS = [
  { id: 'high', label: 'High', detail: 'up to 1080p', maxShortSide: 1080, videoBitrate: 8000000 },
  { id: 'balanced', label: 'Balanced', detail: 'up to 720p', maxShortSide: 720, videoBitrate: 4000000 },
  { id: 'small', label: 'Small', detail: 'up to 480p', maxShortSide: 480, videoBitrate: 1500000 }
];
var COMPRESS_AUDIO_BPS = 128000;
function compressPresetById(id) {
  for (var i = 0; i < COMPRESS_PRESETS.length; i++) {
    if (COMPRESS_PRESETS[i].id === id) return COMPRESS_PRESETS[i];
  }
  return COMPRESS_PRESETS[1];
}
/* Estimated compressed size in bytes, or null when the duration
   is unknown (no honest estimate possible). */
function estimateCompressedBytes(item, preset) {
  if (!item || !item.duration || item.duration <= 0 || !preset) return null;
  return Math.round((preset.videoBitrate + COMPRESS_AUDIO_BPS) * item.duration / 8000);
}
/* Totals over compression results ({ originalSize, size, smaller,
   movedOriginal }): what the copies weigh vs the originals, and
   how much space emptying KsriDelete would actually free once
   the moved originals are permanently deleted from there. */
function compressedTotals(results) {
  var totals = { count: 0, originalBytes: 0, compressedBytes: 0,
    savedBytes: 0, movedCount: 0, movedSavedBytes: 0 };
  Object.keys(results || {}).forEach(function (key) {
    var r = results[key];
    if (!r || r.status !== 'done') return;
    totals.count++;
    totals.originalBytes += r.originalSize || 0;
    totals.compressedBytes += r.size || 0;
    if (r.smaller) totals.savedBytes += (r.originalSize || 0) - (r.size || 0);
    if (r.movedOriginal) {
      totals.movedCount++;
      if (r.smaller) totals.movedSavedBytes += (r.originalSize || 0) - (r.size || 0);
    }
  });
  return totals;
}
/* Downloads cleanup file types, by extension (the native list
   carries ext; name is the fallback). */
var DOWNLOAD_TYPES = [
  { id: 'all', label: 'All files', icon: 'file' },
  { id: 'apk', label: 'Apps (APK)', icon: 'download' },
  { id: 'pdf', label: 'PDFs', icon: 'file-text' },
  { id: 'archive', label: 'Archives', icon: 'archive' },
  { id: 'doc', label: 'Documents', icon: 'file-text' },
  { id: 'image', label: 'Images', icon: 'image' },
  { id: 'video', label: 'Videos', icon: 'video' },
  { id: 'audio', label: 'Audio', icon: 'music' },
  { id: 'other', label: 'Other', icon: 'file' }
];
function downloadFileType(item) {
  var ext = String((item && item.ext) || '').toLowerCase();
  if (!ext && item && item.name) {
    var dot = String(item.name).lastIndexOf('.');
    if (dot > 0) ext = String(item.name).slice(dot + 1).toLowerCase();
  }
  if (ext === 'apk' || ext === 'xapk' || ext === 'apks') return 'apk';
  if (ext === 'pdf') return 'pdf';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'].indexOf(ext) !== -1) return 'archive';
  if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'odt', 'ods', 'odp', 'rtf', 'md'].indexOf(ext) !== -1) return 'doc';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif', 'svg'].indexOf(ext) !== -1) return 'image';
  if (['mp4', 'mov', 'webm', 'mkv', 'avi', '3gp', 'm4v'].indexOf(ext) !== -1) return 'video';
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'].indexOf(ext) !== -1) return 'audio';
  return 'other';
}
function downloadTypeLabel(typeId) {
  for (var i = 0; i < DOWNLOAD_TYPES.length; i++) {
    if (DOWNLOAD_TYPES[i].id === typeId) return DOWNLOAD_TYPES[i].label;
  }
  return 'Other';
}
/* Age + type filter for the Download list, largest first (the
   fastest way to reclaim space). Age uses the file's modified
   time, which native returns as dateAdded. */
function filterDownloads(items, ageDays, typeId, now) {
  var cutoff = ageDays > 0 ? (now || Date.now()) - ageDays * 86400000 : Infinity;
  return (items || []).filter(function (item) {
    if (!item) return false;
    if (cleanupItemTime(item) > cutoff) return false;
    if (typeId && typeId !== 'all' && downloadFileType(item) !== typeId) return false;
    return true;
  }).slice().sort(function (a, b) { return (b.size || 0) - (a.size || 0); });
}
/* Per-type count + bytes over a list, biggest pile first, for
   the Downloads header summary. */
function downloadTypeTotals(items) {
  var byType = {};
  (items || []).forEach(function (item) {
    var type = downloadFileType(item);
    if (!byType[type]) byType[type] = { type: type, count: 0, bytes: 0 };
    byType[type].count++;
    byType[type].bytes += item.size || 0;
  });
  return Object.keys(byType).map(function (type) { return byType[type]; })
    .sort(function (a, b) { return b.bytes - a.bytes; });
}
/* ===== end compressor/downloads pure helpers ===== */
function cleanupKey(item) { return (item.kind || 'image') + ':' + item.id; }
function cleanupItemTime(item) { return item.dateTaken || item.dateAdded || 0; }
/* Screenshot detection, mirrored natively (isScreenshot in the
   plugin — keep in sync; native pre-filters, this re-checks).
   Folder names cover common OEM layouts; file names cover
   Screenshot_2024…, Screen_Shot… and friends. */
function isScreenshotItem(item) {
  if (!item || (item.kind && item.kind !== 'image')) return false;
  var segments = String(item.path || '').replace(/\\/g, '/').toLowerCase().split('/')
    .map(function (seg) { return seg.replace(/[\s_-]/g, ''); });
  var name = String(item.name || '').toLowerCase();
  for (var i = 0; i < segments.length; i++) {
    var seg = segments[i];
    if (seg === 'screenshots' || seg === 'screenshot' ||
        seg === 'screencapture' || seg === 'screencaptures') return true;
    if (seg === 'screenrecordings' && /\.png$/.test(name)) return true;
  }
  return name.indexOf('screenshot') === 0 || name.indexOf('screen_shot') === 0 ||
    name.indexOf('screen-shot') === 0 || name.indexOf('screen shot') === 0 ||
    name.indexOf('screencapture') === 0 || name.indexOf('screen_capture') === 0;
}
function filterScreenshots(items, ageDays, now) {
  var cutoff = ageDays > 0 ? (now || Date.now()) - ageDays * 86400000 : Infinity;
  return (items || []).filter(function (item) {
    return isScreenshotItem(item) && !isDupDeleteFolderPath(item.path) &&
      cleanupItemTime(item) <= cutoff;
  }).sort(function (a, b) { return cleanupItemTime(b) - cleanupItemTime(a); });
}
/* Blurry first: lowest score first, only below the threshold.
   Unscored items (could not be read) never appear. */
function blurryPhotos(items, threshold) {
  var limit = threshold === undefined ? BLUR_LEVELS.blurry : threshold;
  return (items || []).filter(function (item) {
    return item && typeof item.blur === 'number' && item.blur < limit &&
      !isDupDeleteFolderPath(item.path);
  }).sort(function (a, b) { return a.blur - b.blur; });
}
function biggestFiles(items, limit) {
  return (items || []).filter(function (item) {
    return item && !isDupDeleteFolderPath(item.path);
  }).slice().sort(function (a, b) { return (b.size || 0) - (a.size || 0); })
    .slice(0, limit || 100);
}
/* Video duplicates: duration within ~1s AND aspect ratio
   matching AND frame hashes within the Balanced threshold must
   ALL agree — duration alone never groups different videos.
   Aspect ratio (not exact dimensions) so a lower-resolution
   copy still groups and the best copy can be kept. */
function videosMatch(a, b) {
  if (!a || !b || !a.hash || !b.hash) return false;
  if (Math.abs((a.duration || 0) - (b.duration || 0)) > 1000) return false;
  if (a.width && a.height && b.width && b.height) {
    var ra = a.width / a.height, rb = b.width / b.height;
    if (Math.abs(ra - rb) / Math.max(ra, rb) > 0.02) return false;
  }
  return dupHashDistance(a.hash, b.hash, DUP_SENSITIVITY_LEVELS.balanced) <=
    DUP_SENSITIVITY_LEVELS.balanced;
}
function groupDuplicateVideos(items) {
  var usable = (items || []).filter(function (v) {
    return v && v.hash && !isDupDeleteFolderPath(v.path);
  }).slice().sort(function (a, b) { return (a.duration || 0) - (b.duration || 0); });
  var parent = usable.map(function (_, i) { return i; });
  function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
  function union(a, b) { a = find(a); b = find(b); if (a !== b) parent[b] = a; }
  for (var i = 0; i < usable.length; i++) {
    for (var j = i + 1; j < usable.length; j++) {
      if ((usable[j].duration || 0) - (usable[i].duration || 0) > 1000) break;
      if (videosMatch(usable[i], usable[j])) union(i, j);
    }
  }
  var byRoot = {};
  usable.forEach(function (v, i) {
    var r = find(i);
    if (!byRoot[r]) byRoot[r] = [];
    byRoot[r].push(v);
  });
  return Object.keys(byRoot).map(function (r) { return byRoot[r]; })
    .filter(function (g) { return g.length > 1; });
}
function videoCleanPlan(items) {
  var groups = groupDuplicateVideos(items).map(function (group) {
    var keeper = pickBestImage(group);
    var duplicates = group.filter(function (v) { return v !== keeper; });
    var bytes = duplicates.reduce(function (s, v) { return s + (v.size || 0); }, 0);
    return { keeper: keeper, duplicates: duplicates, bytes: bytes };
  }).sort(function (a, b) { return b.bytes - a.bytes; });
  return {
    groups: groups,
    duplicateCount: groups.reduce(function (s, g) { return s + g.duplicates.length; }, 0),
    duplicateBytes: groups.reduce(function (s, g) { return s + g.bytes; }, 0)
  };
}

/* Chat-app media detection, mirrored natively (chatAppFor in
   the plugin — keep in sync; native pre-filters, this
   re-checks and groups). Exact folder-segment sequences only,
   so lookalikes ("WhatsApp Images Old", "MyWhatsApp") never
   match. Covered: WhatsApp + WhatsApp Business, Telegram,
   Signal, Messenger, Instagram, Snapchat, Discord. */
function chatAppForItem(item) {
  if (!item || isDupDeleteFolderPath(item.path)) return null;
  var seg = String(item.path || '').replace(/\\/g, '/').toLowerCase().split('/')
    .map(function (x) { return x.trim(); }).filter(function (x) { return x; });
  function hasSeq() {
    var seq = Array.prototype.slice.call(arguments);
    for (var start = 0; start + seq.length <= seg.length; start++) {
      var ok = true;
      for (var i = 0; i < seq.length; i++) {
        if (seg[start + i] !== seq[i]) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }
  if (hasSeq('android', 'media', 'com.whatsapp.w4b') ||
      hasSeq('whatsapp business', 'media')) return 'WhatsApp Business';
  if (hasSeq('android', 'media', 'com.whatsapp', 'whatsapp', 'media') ||
      hasSeq('whatsapp', 'media', 'whatsapp images') ||
      hasSeq('whatsapp', 'media', 'whatsapp video') ||
      hasSeq('whatsapp', 'media', 'whatsapp animated gifs') ||
      hasSeq('pictures', 'whatsapp') || hasSeq('movies', 'whatsapp')) return 'WhatsApp';
  if (hasSeq('android', 'media', 'org.telegram.messenger') ||
      hasSeq('android', 'media', 'org.thunderdog.challegram') ||
      hasSeq('pictures', 'telegram') || hasSeq('movies', 'telegram') ||
      hasSeq('telegram', 'telegram images') ||
      hasSeq('telegram', 'telegram video')) return 'Telegram';
  if (hasSeq('android', 'media', 'org.thoughtcrime.securesms') ||
      hasSeq('pictures', 'signal') || hasSeq('movies', 'signal')) return 'Signal';
  if (hasSeq('android', 'media', 'com.facebook.orca') ||
      hasSeq('pictures', 'messenger') || hasSeq('movies', 'messenger')) return 'Messenger';
  if (hasSeq('android', 'media', 'com.instagram.android') ||
      hasSeq('pictures', 'instagram') || hasSeq('movies', 'instagram') ||
      hasSeq('dcim', 'instagram')) return 'Instagram';
  if (hasSeq('pictures', 'snapchat') || hasSeq('movies', 'snapchat')) return 'Snapchat';
  if (hasSeq('pictures', 'discord') || hasSeq('movies', 'discord')) return 'Discord';
  return null;
}
function filterChatMedia(items, ageDays, now) {
  var cutoff = ageDays > 0 ? (now || Date.now()) - ageDays * 86400000 : Infinity;
  return (items || []).filter(function (item) {
    return !!chatAppForItem(item) && cleanupItemTime(item) <= cutoff;
  }).sort(function (a, b) { return cleanupItemTime(a) - cleanupItemTime(b); });
}
/* Per-app, per-type totals for the chat tool header, biggest
   pile first. Items may carry chatApp from native; it is
   re-derived here so a stale label cannot misgroup. */
function chatMediaGroups(items) {
  var byKey = {};
  (items || []).forEach(function (item) {
    var app = chatAppForItem(item);
    if (!app) return;
    var key = app + '|' + (item.kind || 'image');
    if (!byKey[key]) byKey[key] = { app: app, kind: item.kind || 'image', count: 0, bytes: 0 };
    byKey[key].count++;
    byKey[key].bytes += item.size || 0;
  });
  return Object.keys(byKey).map(function (k) { return byKey[k]; })
    .sort(function (a, b) { return b.bytes - a.bytes; });
}
/* Dark & overexposed: native exposure is
   "meanLuminance,darkFraction,brightFraction" over a 128px
   decode. Mean alone misses a mostly-black frame with one
   bright window, so either signal can classify: too dark =
   mean < 35 or >=65% near-black pixels; overexposed =
   mean > 215 or >=55% near-white pixels. A photo can be both
   (harsh backlight) — it then appears in both sections.
   Genuine night photos will appear as dark; review-first. */
function parseExposure(item) {
  if (!item || typeof item.exposure !== 'string') return null;
  var parts = item.exposure.split(',').map(Number);
  if (parts.length !== 3 || parts.some(function (n) { return !isFinite(n); })) return null;
  return { mean: parts[0], dark: parts[1], bright: parts[2] };
}
function exposureKind(item) {
  var e = parseExposure(item);
  if (!e) return null;
  var dark = e.mean < 35 || e.dark >= 0.65;
  var over = e.mean > 215 || e.bright >= 0.55;
  if (dark && over) return 'both';
  if (dark) return 'dark';
  if (over) return 'over';
  return null;
}
function exposurePhotos(items, section) {
  return (items || []).filter(function (item) {
    if (!item || isDupDeleteFolderPath(item.path)) return false;
    var kind = exposureKind(item);
    if (!kind) return false;
    if (section === 'dark') return kind === 'dark' || kind === 'both';
    if (section === 'over') return kind === 'over' || kind === 'both';
    return true;
  }).sort(function (a, b) {
    var ea = parseExposure(a), eb = parseExposure(b);
    if (section === 'over') return eb.mean - ea.mean;
    if (section === 'dark') return ea.mean - eb.mean;
    /* All: most extreme first, whichever end it is. */
    return Math.max(Math.abs(eb.mean - 128), 0) - Math.max(Math.abs(ea.mean - 128), 0);
  });
}
/* Best of burst: shots chained by BOTH closeness in time
   (adjacent gap <= 5 seconds — a burst or rapid series, not
   photos from the same afternoon) AND hash similarity
   (<= Loose 12 bits — same scene, small movements allowed).
   Either alone never groups. A chain may span at most 60
   seconds so a long gradually-changing series does not swallow
   a whole event. Keeper = sharpest (highest blur score), then
   resolution, then largest file, then oldest. */
var BURST_MAX_GAP_MS = 5000;
var BURST_MAX_SPAN_MS = 60000;
var BURST_MAX_DISTANCE = 12;
function burstItemParts(item) {
  if (!item) return null;
  if (item.hash && typeof item.blur === 'number') {
    return { hash: item.hash, blur: item.blur };
  }
  if (typeof item.burst !== 'string') return null;
  var at = item.burst.lastIndexOf(':');
  if (at < 0) return null;
  var blur = Number(item.burst.slice(at + 1));
  if (!isFinite(blur)) return null;
  return { hash: item.burst.slice(0, at), blur: blur };
}
function pickBestBurstShot(group) {
  var best = null;
  group.forEach(function (img) {
    if (!best) { best = img; return; }
    var a = burstItemParts(img), b = burstItemParts(best);
    if (a.blur !== b.blur) { if (a.blur > b.blur) best = img; return; }
    var pa = (img.width || 0) * (img.height || 0);
    var pb = (best.width || 0) * (best.height || 0);
    if (pa !== pb) { if (pa > pb) best = img; return; }
    if ((img.size || 0) !== (best.size || 0)) {
      if ((img.size || 0) > (best.size || 0)) best = img;
      return;
    }
    if (cleanupItemTime(img) < cleanupItemTime(best)) best = img;
  });
  return best;
}
function burstCleanPlan(items) {
  var usable = (items || []).filter(function (img) {
    return img && burstItemParts(img) && cleanupItemTime(img) > 0 &&
      !isDupDeleteFolderPath(img.path);
  }).slice().sort(function (a, b) { return cleanupItemTime(a) - cleanupItemTime(b); });
  var chains = [];
  var current = [];
  usable.forEach(function (img) {
    if (!current.length) { current = [img]; return; }
    var prev = current[current.length - 1];
    var gap = cleanupItemTime(img) - cleanupItemTime(prev);
    var span = cleanupItemTime(img) - cleanupItemTime(current[0]);
    var similar = dupHashDistance(
      burstItemParts(prev).hash, burstItemParts(img).hash, BURST_MAX_DISTANCE
    ) <= BURST_MAX_DISTANCE;
    if (gap <= BURST_MAX_GAP_MS && span <= BURST_MAX_SPAN_MS && similar) {
      current.push(img);
    } else {
      if (current.length > 1) chains.push(current);
      current = [img];
    }
  });
  if (current.length > 1) chains.push(current);
  var groups = chains.map(function (group) {
    var keeper = pickBestBurstShot(group);
    var duplicates = group.filter(function (img) { return img !== keeper; });
    var bytes = duplicates.reduce(function (s, img) { return s + (img.size || 0); }, 0);
    return { keeper: keeper, duplicates: duplicates, bytes: bytes };
  }).sort(function (a, b) { return b.bytes - a.bytes; });
  return {
    groups: groups,
    duplicateCount: groups.reduce(function (s, g) { return s + g.duplicates.length; }, 0),
    duplicateBytes: groups.reduce(function (s, g) { return s + g.bytes; }, 0)
  };
}
/* Dashboard presentation math: native aggregates metadata
   (no decoding, small payload); here each pile becomes a row
   with its share of the library and the tool that clears it. */
function dashboardRows(summary) {
  if (!summary) return [];
  var total = summary.totalBytes || 0;
  function pct(bytes) { return total ? Math.round((bytes || 0) / total * 100) : 0; }
  var rows = [
    { id: 'photos', label: 'Photos', tool: 'duplicates',
      count: summary.imageCount || 0, bytes: summary.imageBytes || 0 },
    { id: 'videos', label: 'Videos', tool: 'videos',
      count: summary.videoCount || 0, bytes: summary.videoBytes || 0 },
    { id: 'chat', label: 'Chat-app media', tool: 'chat',
      count: summary.chatCount || 0, bytes: summary.chatBytes || 0 },
    { id: 'screenshots', label: 'Screenshots', tool: 'screenshots',
      count: summary.screenshotCount || 0, bytes: summary.screenshotBytes || 0 },
    { id: 'delete', label: 'In KsriDelete (not yet freed)', tool: 'delete',
      count: summary.deleteCount || 0, bytes: summary.deleteBytes || 0 }
  ];
  rows.forEach(function (row) { row.percent = pct(row.bytes); });
  return rows;
}
function dashboardAggregateRows(list, totalBytes) {
  return (list || []).map(function (entry) {
    return {
      name: entry.name || '', count: entry.count || 0, bytes: entry.bytes || 0,
      percent: totalBytes ? Math.round((entry.bytes || 0) / totalBytes * 100) : 0
    };
  }).sort(function (a, b) { return b.bytes - a.bytes; });
}
/* Only items actually inside KsriDelete may be listed, restored
   or permanently deleted — re-checked here whatever native
   returned, and re-verified natively before any delete. */
function deleteFolderItems(items) {
  return (items || []).filter(function (item) {
    return item && isDupDeleteFolderPath(item.path);
  });
}
function cleanupSelectedItems(toolState, shownItems) {
  var selected = (toolState && toolState.selected) || {};
  return (shownItems || []).filter(function (item) { return selected[cleanupKey(item)]; });
}
function cleanupSelectedBytes(toolState, shownItems) {
  return cleanupSelectedItems(toolState, shownItems)
    .reduce(function (s, item) { return s + (item.size || 0); }, 0);
}
function formatDuration(ms) {
  var sec = Math.round((ms || 0) / 1000);
  var m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + ('0' + s).slice(-2);
}
function freshCleanupToolState() {
  return {
    phase: 'idle', items: [], shown: [], selected: {}, result: null,
    error: '', scanned: 0, total: 0, skipped: 0, cached: 0,
    plan: null, filter: null, showLimit: 300
  };
}
function openPhotoCleanup() {
  dupClean = {
    tool: 'hub', phase: 'intro', access: null, videoAccess: null,
    allFilesAccess: null, allFilesSupported: null,
    sensitivity: dupStoredSensitivity(),
    items: [], scanned: 0, total: 0, skipped: 0, cached: 0,
    plan: null, thumbs: {}, cthumbs: {}, result: null, error: '',
    summary: null,
    dashboard: null, reminderOn: cleanupReminderStored(), reminderError: '',
    tools: {
      'delete': freshCleanupToolState(),
      blur: freshCleanupToolState(),
      screenshots: freshCleanupToolState(),
      biggest: freshCleanupToolState(),
      videos: freshCleanupToolState(),
      chat: freshCleanupToolState(),
      burst: freshCleanupToolState(),
      dark: freshCleanupToolState(),
      /* compressor + downloads tools */
      compressor: freshCleanupToolState(),
      downloads: freshCleanupToolState()
    }
  };
  dupClean.tools.blur.filter = 'blurry';
  dupClean.tools.screenshots.filter = '90';
  dupClean.tools.chat.filter = '90';
  dupClean.tools.dark.filter = 'all';
  /* compressor + downloads defaults */
  dupClean.tools.compressor.preset = 'balanced';
  dupClean.tools.compressor.results = {};
  dupClean.tools.downloads.filter = '90';
  dupClean.tools.downloads.typeFilter = 'all';
  var el = $('dupclean-screen'); if (!el) return;
  el.classList.remove('hidden');
  renderDupCleaner();
  if (document.addEventListener && !dupVisibilityHandler) {
    dupVisibilityHandler = function () {
      if (!document.hidden) refreshDupAccess();
    };
    document.addEventListener('visibilitychange', dupVisibilityHandler);
  }
  refreshDupAccess();
  loadCleanupSummary();
  registerNotifTapListener();
}
/* Kept name: the duplicate tool's original entry point. */
function openDupCleaner() { openPhotoCleanup(); }
function backToCleanupHub() {
  if (!dupClean) return;
  /* compressor: leaving stops any running compression */
  if (dupClean.tools && dupClean.tools.compressor &&
      dupClean.tools.compressor.compressing) cancelCompression();
  var plugin = getMediaCleanerPlugin();
  var toolState = dupClean.tools[dupClean.tool];
  if ((dupClean.phase === 'scanning' ||
       (toolState && toolState.phase === 'scanning')) &&
      plugin && plugin.cancelScan) {
    try { plugin.cancelScan(); } catch (e) { /* ignore */ }
  }
  removeDupScanListener();
  dupClean.tool = 'hub';
  renderDupCleaner();
  loadCleanupSummary();
}
function openCleanupTool(tool) {
  if (!dupClean) return;
  dupClean.tool = tool;
  renderDupCleaner();
  if (tool === 'delete') loadDeleteFolder();
  else if (tool === 'screenshots') loadScreenshots();
  else if (tool === 'biggest') loadBiggest();
  else if (tool === 'chat') loadChatMedia();
  else if (tool === 'dashboard') loadStorageDashboard();
  /* compressor + downloads tools */
  else if (tool === 'compressor') loadCompressor();
  else if (tool === 'downloads') loadDownloads();
}
function loadCleanupSummary() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.cleanupSummary || !dupClean) return;
  var session = dupClean;
  plugin.cleanupSummary().then(function (res) {
    if (!dupClean || dupClean !== session || !res) return;
    dupClean.summary = res;
    if (dupClean.tool === 'hub') renderDupCleaner();
  }).catch(function () { /* counts are a nicety, never a blocker */ });
}
function cleanupHubCountHtml(toolId) {
  var sum = dupClean && dupClean.summary;
  if (!sum) return '';
  if (toolId === 'delete') {
    return sum.deleteCount
      ? sum.deleteCount + ' item' + (sum.deleteCount === 1 ? '' : 's') +
        ' · ' + formatFileSize(sum.deleteBytes || 0) + ' waiting'
      : 'Delete folder is empty';
  }
  if (toolId === 'screenshots') {
    return sum.screenshotCount
      ? sum.screenshotCount + ' screenshot' + (sum.screenshotCount === 1 ? '' : 's') +
        ' · ' + formatFileSize(sum.screenshotBytes || 0)
      : 'No screenshots found';
  }
  if (toolId === 'biggest' && sum.biggestBytes) {
    return 'Largest file: ' + formatFileSize(sum.biggestBytes);
  }
  /* compressor + downloads hub counts */
  if (toolId === 'compressor') {
    if (sum.biggestVideoBytes === undefined) return '';
    return sum.biggestVideoBytes
      ? 'Largest video: ' + formatFileSize(sum.biggestVideoBytes)
      : 'No videos found';
  }
  if (toolId === 'downloads') {
    if (sum.downloadsAvailable === undefined) return '';
    if (!sum.downloadsAvailable) return 'Needs All-files access';
    return sum.downloadsCount
      ? sum.downloadsCount + ' file' + (sum.downloadsCount === 1 ? '' : 's') +
        ' · ' + formatFileSize(sum.downloadsBytes || 0)
      : 'Download folder is empty';
  }
  if (toolId === 'chat') {
    return sum.chatCount
      ? sum.chatCount + ' item' + (sum.chatCount === 1 ? '' : 's') +
        ' · ' + formatFileSize(sum.chatBytes || 0)
      : 'No chat-app media found';
  }
  return '';
}
function renderCleanupHub() {
  var plugin = getMediaCleanerPlugin();
  var head = '<header class="learn-head"><button class="icon-btn" onclick="closeDupCleaner()">' + ic('back') + '</button>' +
    '<div class="learn-head-info"><b>Clean up photos</b><span class="muted small">Review first — nothing moves or deletes without your tap</span></div></header>';
  var body;
  if (!plugin || !plugin.scanImages) {
    body = '<div class="learn-entry"><div class="t">Only in the installed Android app</div>' +
      '<div class="m">Cleaning up photos scans the media on your phone, so it needs the Ksri Android app — it cannot run in a browser.</div></div>' +
      '<button class="btn-outline" style="width:100%" onclick="closeDupCleaner()\">Close</button>';
  } else {
    body = dupPartialBannerHtml() + dupMoveModeHtml() +
      CLEANUP_TOOL_GROUPS.map(function (group) {
        return '<div class="cleanup-group-head">' + esc(group) + '</div>' +
          CLEANUP_TOOLS.filter(function (tool) { return tool.group === group; })
            .map(function (tool) {
              var count = cleanupHubCountHtml(tool.id);
              return '<button class="cleanup-card" onclick="openCleanupTool(\'' + tool.id + '\')">' +
                '<span class="cleanup-card-icon">' + ic(tool.icon) + '</span>' +
                '<span class="cleanup-card-text"><span class="t">' + esc(tool.title) + '</span>' +
                '<span class="m">' + esc(tool.desc) + '</span>' +
                (count ? '<span class="cleanup-card-count">' + esc(count) + '</span>' : '') +
                '</span></button>';
            }).join('');
      }).join('') +
      cleanupReminderHtml() +
      '<div class="learn-entry"><div class="m">Every tool except KsriDelete review only <b>moves</b> items into the <b>' +
      esc(DUP_DELETE_PATH) + '</b> folder for your review. Permanent delete happens only inside KsriDelete review, ' +
      'after you confirm.</div></div>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}
function cleanupToolHead(title, subtitle) {
  return '<header class="learn-head"><button class="icon-btn" onclick="backToCleanupHub()">' + ic('back') + '</button>' +
    '<div class="learn-head-info"><b>' + esc(title) + '</b><span class="muted small">' + esc(subtitle) + '</span></div></header>';
}
function cleanupVideoAccessNoteHtml() {
  if (!dupClean || dupClean.videoAccess === 'granted' || dupClean.videoAccess === 'partial') return '';
  return '<div class="dup-banner"><div class="t">Videos may be missing</div>' +
    '<div class="m">Ksri does not have video access, so videos cannot be shown here yet.</div>' +
    '<button class="btn-primary" onclick="allowCleanupVideos()">Allow video access</button></div>';
}
function allowCleanupVideos() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.requestVideoAccess) { openDupAppSettings(); return; }
  plugin.requestVideoAccess().then(function (res) {
    if (!dupClean) return;
    dupClean.videoAccess = res && res.state;
    renderDupCleaner();
    if (dupClean.tool === 'delete') loadDeleteFolder();
    else if (dupClean.tool === 'biggest') loadBiggest();
    else if (dupClean.tool === 'chat') loadChatMedia();
    else if (dupClean.tool === 'dashboard') loadStorageDashboard();
    else if (dupClean.tool === 'compressor') loadCompressor();
  }).catch(function () { if (dupClean) renderDupCleaner(); });
}
/* Ensure photo access before a scan/list that needs it, mirroring
   startDupScan: granted/partial proceed, otherwise ask once. */
function ensureCleanupPhotoAccess(proceed, denied) {
  var plugin = getMediaCleanerPlugin();
  if (!plugin) { denied(); return; }
  if (dupClean.access === 'granted' || dupClean.access === 'partial') { proceed(); return; }
  if (!plugin.requestPhotoAccess) { proceed(); return; }
  plugin.requestPhotoAccess().then(function (res) {
    if (!dupClean) return;
    dupClean.access = res && res.state;
    if (dupClean.access === 'granted' || dupClean.access === 'partial') proceed();
    else denied();
  }).catch(function () { if (dupClean) denied(); });
}
function ensureCleanupVideoAccess(proceed, denied) {
  var plugin = getMediaCleanerPlugin();
  if (!plugin) { denied(); return; }
  if (dupClean.videoAccess === 'granted' || dupClean.videoAccess === 'partial') { proceed(); return; }
  if (!plugin.requestVideoAccess) { denied(); return; }
  plugin.requestVideoAccess().then(function (res) {
    if (!dupClean) return;
    dupClean.videoAccess = res && res.state;
    if (dupClean.videoAccess === 'granted' || dupClean.videoAccess === 'partial') proceed();
    else denied();
  }).catch(function () { if (dupClean) denied(); });
}
function fetchCleanupThumbnails(items) {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.getThumbnails || !dupClean) return;
  var refs = [];
  var seen = {};
  (items || []).forEach(function (item) {
    var key = cleanupKey(item);
    if (!dupClean.cthumbs[key] && !seen[key]) {
      seen[key] = true;
      refs.push({ id: item.id, kind: item.kind || 'image' });
    }
  });
  var session = dupClean;
  var next = function (i) {
    if (!dupClean || dupClean !== session || i >= refs.length) return;
    plugin.getThumbnails({ items: refs.slice(i, i + 48) }).then(function (res) {
      if (!dupClean || dupClean !== session) return;
      var thumbs = (res && res.thumbnails) || {};
      Object.keys(thumbs).forEach(function (key) {
        if (typeof thumbs[key] === 'string' &&
            thumbs[key].indexOf('data:image/jpeg;base64,') === 0) {
          dupClean.cthumbs[key] = thumbs[key];
        }
      });
      renderDupCleaner();
      next(i + 48);
    }).catch(function () { next(i + 48); });
  };
  next(0);
}
function cleanupItemRowHtml(tool, item, extraMeta) {
  var key = cleanupKey(item);
  var state = dupClean.tools[tool];
  var selected = !!(state && state.selected[key]);
  var thumb = dupClean.cthumbs[key];
  var dims = (item.width && item.height) ? item.width + '×' + item.height + ' · ' : '';
  var dur = item.kind === 'video' && item.duration ? formatDuration(item.duration) + ' · ' : '';
  return '<div class="cleanup-row' + (selected ? ' selected' : '') + '">' +
    '<button class="cleanup-check" aria-label="Select" onclick="toggleCleanupSelect(\'' + tool +
    '\',\'' + (item.kind || 'image') + '\',' + item.id + ')">' +
    (selected ? ic('check') : '') + '</button>' +
    (thumb ? '<img class="cleanup-thumb" src="' + thumb + '" alt="">'
           : '<div class="cleanup-thumb empty">' + ic(item.kind === 'video' ? 'video' : 'image') + '</div>') +
    '<div class="cleanup-row-text"><div class="t">' + esc(item.name || (item.kind === 'video' ? 'Video' : 'Photo')) + '</div>' +
    '<div class="m">' + esc(dur + dims + formatFileSize(item.size || 0) +
      (extraMeta ? ' · ' + extraMeta : '')) + '</div>' +
    '<div class="m muted">' + esc(item.path || '') + '</div></div></div>';
}
function cleanupSelectBarHtml(tool, shown) {
  var state = dupClean.tools[tool];
  var selected = cleanupSelectedItems(state, shown);
  return '<div class="dup-sensitivity"><span class="muted small">' +
    selected.length + ' selected · ' + formatFileSize(cleanupSelectedBytes(state, shown)) + '</span>' +
    '<button class="chip" onclick="selectAllCleanup(\'' + tool + '\')">Select all shown</button>' +
    '<button class="chip" onclick="clearCleanupSelection(\'' + tool + '\')">Clear</button></div>';
}
function cleanupShownItems(tool) {
  var state = dupClean.tools[tool];
  if (!state) return [];
  if (tool === 'blur') return blurryPhotos(state.items, BLUR_LEVELS[state.filter] || BLUR_LEVELS.blurry);
  if (tool === 'screenshots') {
    var age = SCREENSHOT_AGES.filter(function (a) { return a.id === state.filter; })[0];
    return filterScreenshots(state.items, age ? age.days : 90);
  }
  if (tool === 'delete') return deleteFolderItems(state.items);
  if (tool === 'biggest') return biggestFiles(state.items, 100);
  if (tool === 'chat') {
    var chatAge = SCREENSHOT_AGES.filter(function (a) { return a.id === state.filter; })[0];
    return filterChatMedia(state.items, chatAge ? chatAge.days : 90);
  }
  if (tool === 'dark') return exposurePhotos(state.items, state.filter || 'all');
  /* compressor + downloads shown items */
  if (tool === 'compressor') return biggestFiles(state.items, 100);
  if (tool === 'downloads') {
    var dlAge = SCREENSHOT_AGES.filter(function (a) { return a.id === state.filter; })[0];
    return filterDownloads(state.items, dlAge ? dlAge.days : 90, state.typeFilter || 'all');
  }
  return state.items || [];
}
function toggleCleanupSelect(tool, kind, id) {
  var state = dupClean && dupClean.tools[tool];
  if (!state) return;
  var key = kind + ':' + id;
  if (state.selected[key]) delete state.selected[key];
  else state.selected[key] = true;
  renderDupCleaner();
}
function selectAllCleanup(tool) {
  var state = dupClean && dupClean.tools[tool];
  if (!state) return;
  cleanupShownItems(tool).slice(0, state.showLimit).forEach(function (item) {
    state.selected[cleanupKey(item)] = true;
  });
  renderDupCleaner();
}
function clearCleanupSelection(tool) {
  var state = dupClean && dupClean.tools[tool];
  if (!state) return;
  state.selected = {};
  renderDupCleaner();
}
function showMoreCleanup(tool) {
  var state = dupClean && dupClean.tools[tool];
  if (!state) return;
  state.showLimit += 300;
  renderDupCleaner();
  fetchCleanupThumbnails(cleanupShownItems(tool).slice(0, state.showLimit));
}
/* Move the selected items of a tool into KsriDelete — the same
   native call (and modes) as duplicate moves, with exactly the
   selected items and nothing else. */
function moveCleanupSelected(tool) {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean && dupClean.tools[tool];
  if (!plugin || !plugin.moveToDeleteFolder || !state) return;
  var selected = cleanupSelectedItems(state, cleanupShownItems(tool));
  if (!selected.length) return;
  var refs = selected.map(function (item) {
    return { id: item.id, kind: item.kind || 'image' };
  });
  state.phase = 'working';
  renderDupCleaner();
  plugin.moveToDeleteFolder({ items: refs }).then(function (res) {
    if (!dupClean) return;
    state.result = res || { moved: [], failed: [], cancelled: false };
    if (state.result.mode === 'automatic') {
      dupClean.allFilesAccess = true;
      dupClean.allFilesSupported = true;
    } else if (state.result.mode === 'approval' && dupClean.allFilesAccess === true) {
      dupClean.allFilesAccess = false;
    }
    var movedKeys = {};
    (state.result.movedItems || []).forEach(function (m) { movedKeys[m.kind + ':' + m.id] = true; });
    if (!Object.keys(movedKeys).length) {
      (state.result.moved || []).forEach(function (id) { movedKeys['image:' + id] = true; });
    }
    state.items = state.items.filter(function (item) { return !movedKeys[cleanupKey(item)]; });
    Object.keys(movedKeys).forEach(function (key) { delete state.selected[key]; });
    state.phase = 'done';
    renderDupCleaner();
    loadCleanupSummary();
    var moved = (state.result.moved || []).length;
    if (moved) toast(moved + ' item' + (moved === 1 ? '' : 's') + ' moved to ' + DUP_DELETE_PATH);
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'The move failed.';
    renderDupCleaner();
  });
}
function cleanupDoneHtml(tool, noun) {
  var state = dupClean.tools[tool];
  var res = state.result || { moved: [], failed: [], cancelled: false };
  var movedCount = (res.moved || []).length;
  var failed = res.failed || [];
  var reasons = [];
  failed.forEach(function (f) { if (f.reason && reasons.indexOf(f.reason) === -1) reasons.push(f.reason); });
  return '<div class="learn-entry"><div class="t">' +
    (res.cancelled && !movedCount ? 'Nothing was moved.'
      : movedCount + ' ' + noun + (movedCount === 1 ? '' : 's') + ' moved to ' + esc(DUP_DELETE_PATH) + '.') +
    '</div>' +
    (movedCount && res.mode === 'automatic' ? '<div class="m">Moved automatically — no approval dialog was needed.</div>' : '') +
    (res.cancelled ? '<div class="m">You declined the Android approval dialog, so the remaining items stayed where they were.</div>' : '') +
    (failed.length ? '<div class="m">' + failed.length + ' could not be moved' +
      (reasons.length ? ' — ' + esc(reasons.join(' ')) : '') + '</div>' : '') +
    (movedCount ? '<div class="m">Review them anytime in <b>KsriDelete review</b> — restore or permanently delete from there.</div>' : '') +
    '</div>';
}
function cleanupListHtml(tool, shown, extraMetaFor) {
  var state = dupClean.tools[tool];
  var visible = shown.slice(0, state.showLimit);
  return visible.map(function (item) {
    return cleanupItemRowHtml(tool, item, extraMetaFor ? extraMetaFor(item) : '');
  }).join('') +
    (shown.length > visible.length
      ? '<button class="btn-outline" style="width:100%" onclick="showMoreCleanup(\'' + tool +
        '\')">Show more (' + (shown.length - visible.length) + ' more)</button>'
      : '');
}
function cleanupMoveFooterHtml(tool, shown, noun) {
  var state = dupClean.tools[tool];
  var selected = cleanupSelectedItems(state, shown);
  if (!selected.length) return '';
  return '<div class="dup-footer"><button class="btn-primary" onclick="moveCleanupSelected(\'' + tool + '\')">' +
    ic('trash') + ' Move ' + selected.length + ' ' + noun + (selected.length === 1 ? '' : 's') +
    ' (' + formatFileSize(cleanupSelectedBytes(state, shown)) + ') to Delete folder</button></div>';
}

/* ----- KsriDelete review ----- */
function loadDeleteFolder() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools['delete'];
  if (!plugin || !plugin.listDeleteFolder) { state.phase = 'error'; state.error = 'Not available in this build.'; renderDupCleaner(); return; }
  state.phase = 'loading';
  renderDupCleaner();
  plugin.listDeleteFolder().then(function (res) {
    if (!dupClean) return;
    state.items = deleteFolderItems((res && res.items) || []);
    state.selected = {};
    state.phase = 'ready';
    renderDupCleaner();
    fetchCleanupThumbnails(cleanupShownItems('delete').slice(0, state.showLimit));
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'Could not list the Delete folder.';
    renderDupCleaner();
  });
}
function restoreCleanupSelected() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools['delete'];
  if (!plugin || !plugin.restoreFromDeleteFolder || !state) return;
  var selected = cleanupSelectedItems(state, cleanupShownItems('delete'));
  if (!selected.length) return;
  var refs = selected.map(function (item) { return { id: item.id, kind: item.kind || 'image' }; });
  state.phase = 'working';
  renderDupCleaner();
  plugin.restoreFromDeleteFolder({ items: refs }).then(function (res) {
    if (!dupClean) return;
    state.result = res || { moved: [], failed: [], cancelled: false };
    var movedKeys = {};
    (state.result.movedItems || []).forEach(function (m) { movedKeys[m.kind + ':' + m.id] = true; });
    state.items = state.items.filter(function (item) { return !movedKeys[cleanupKey(item)]; });
    Object.keys(movedKeys).forEach(function (key) { delete state.selected[key]; });
    state.phase = 'restored';
    renderDupCleaner();
    loadCleanupSummary();
    var moved = (state.result.moved || []).length;
    if (moved) toast(moved + ' item' + (moved === 1 ? '' : 's') + ' restored to Pictures/Movies');
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'The restore failed.';
    renderDupCleaner();
  });
}
/* Permanent delete is fenced twice: this explicit confirmation
   (with count + size), then native re-verification that every
   item really is inside KsriDelete before deleting. */
function askDeleteKsriDelete() {
  var state = dupClean.tools['delete'];
  var selected = cleanupSelectedItems(state, cleanupShownItems('delete'));
  if (!selected.length) return;
  var bytes = cleanupSelectedBytes(state, cleanupShownItems('delete'));
  openModal('<h3>' + ic('trash') + ' Permanently delete?</h3>' +
    '<p class="muted small">Permanently delete ' + selected.length + ' item' +
    (selected.length === 1 ? '' : 's') + ' (' + formatFileSize(bytes) +
    ') from ' + esc(DUP_DELETE_PATH) + '? This cannot be undone.' +
    (dupClean.allFilesAccess
      ? ' All-files access is on, so no further dialog will appear.'
      : ' Android will then ask your approval in one dialog.') + '</p>' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="confirmDeleteKsriDelete()">Permanently delete</button></div>');
}
function confirmDeleteKsriDelete() {
  closeModal();
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools['delete'];
  if (!plugin || !plugin.deleteFromDeleteFolder || !state) return;
  var selected = cleanupSelectedItems(state, cleanupShownItems('delete'));
  if (!selected.length) return;
  var refs = selected.map(function (item) { return { id: item.id, kind: item.kind || 'image' }; });
  state.phase = 'working';
  renderDupCleaner();
  plugin.deleteFromDeleteFolder({ items: refs }).then(function (res) {
    if (!dupClean) return;
    state.result = res || { deleted: [], failed: [], cancelled: false };
    var goneKeys = {};
    (state.result.deletedItems || []).forEach(function (m) { goneKeys[m.kind + ':' + m.id] = true; });
    if (!Object.keys(goneKeys).length) {
      (state.result.deleted || []).forEach(function (id) { goneKeys['image:' + id] = true; });
    }
    state.items = state.items.filter(function (item) { return !goneKeys[cleanupKey(item)]; });
    Object.keys(goneKeys).forEach(function (key) { delete state.selected[key]; });
    state.phase = 'deleted';
    renderDupCleaner();
    loadCleanupSummary();
    var gone = (state.result.deleted || []).length;
    if (gone) toast(gone + ' item' + (gone === 1 ? '' : 's') + ' permanently deleted');
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'The delete failed.';
    renderDupCleaner();
  });
}
function renderDeleteTool() {
  var state = dupClean.tools['delete'];
  var head = cleanupToolHead('KsriDelete review', 'Restore or permanently delete what cleanup moved here');
  var body = dupPartialBannerHtml() + cleanupVideoAccessNoteHtml();
  if (state.phase === 'loading' || state.phase === 'idle') {
    body += '<div class="learn-entry"><div class="t">Loading the Delete folder…</div></div>';
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Working…</div>' +
      '<div class="m">' + (dupClean.allFilesAccess
        ? 'All-files access is on, so no approval dialog will appear.'
        : 'Android may ask your approval in a system dialog.') + '</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="loadDeleteFolder()">Try again</button>';
  } else {
    var shown = cleanupShownItems('delete');
    var totalBytes = shown.reduce(function (s, item) { return s + (item.size || 0); }, 0);
    if (state.phase === 'deleted' || state.phase === 'restored') {
      var res = state.result || {};
      var doneCount = state.phase === 'deleted'
        ? (res.deleted || []).length : (res.moved || []).length;
      var failed = res.failed || [];
      var reasons = [];
      failed.forEach(function (f) { if (f.reason && reasons.indexOf(f.reason) === -1) reasons.push(f.reason); });
      body += '<div class="learn-entry"><div class="t">' +
        (res.cancelled && !doneCount
          ? (state.phase === 'deleted' ? 'Nothing was deleted.' : 'Nothing was restored.')
          : doneCount + ' item' + (doneCount === 1 ? '' : 's') +
            (state.phase === 'deleted' ? ' permanently deleted.' : ' restored to Pictures/Movies.')) +
        '</div>' +
        (failed.length ? '<div class="m">' + failed.length + ' could not be ' +
          (state.phase === 'deleted' ? 'deleted' : 'restored') +
          (reasons.length ? ' — ' + esc(reasons.join(' ')) : '') + '</div>' : '') +
        '</div>';
    }
    if (!shown.length) {
      body += '<div class="learn-entry"><div class="t">The Delete folder is empty.</div>' +
        '<div class="m">Items other cleanup tools move into ' + esc(DUP_DELETE_PATH) +
        ' will wait here for your review.</div></div>' +
        '<button class="btn-outline" style="width:100%" onclick="backToCleanupHub()">Back to Clean up photos</button>';
    } else {
      var selected = cleanupSelectedItems(state, shown);
      body += '<div class="learn-entry"><div class="t">' + shown.length + ' item' +
        (shown.length === 1 ? '' : 's') + ' · ' + formatFileSize(totalBytes) + ' in ' + esc(DUP_DELETE_PATH) + '</div>' +
        '<div class="m">Select items to restore them to Pictures (photos) or Movies (videos) — ' +
        'the original folder is not tracked, so restore cannot put them back exactly where they came from — ' +
        'or permanently delete them. Permanent delete only ever applies to items in this folder.</div>' +
        cleanupSelectBarHtml('delete', shown) + '</div>' +
        cleanupListHtml('delete', shown) +
        '<div class="dup-footer">' +
        '<button class="btn-outline" style="width:100%" onclick="restoreCleanupSelected()"' +
        (selected.length ? '' : ' disabled') + '>Restore ' + selected.length + ' selected</button>' +
        '<button class="btn-danger-outline" onclick="askDeleteKsriDelete()"' +
        (selected.length ? '' : ' disabled') + '>' + ic('trash') +
        ' Permanently delete ' + selected.length + ' selected (' +
        formatFileSize(cleanupSelectedBytes(state, shown)) + ')</button></div>';
    }
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Blurry photos + Video duplicates (streaming scans) ----- */
function startCleanupScan(tool) {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools[tool];
  var method = { blur: 'scanBlur', videos: 'scanVideos',
    burst: 'scanBurst', dark: 'scanExposure' }[tool];
  if (!plugin || !plugin[method] || !state) return;
  var begin = function () {
    state.phase = 'scanning';
    state.items = []; state.selected = {}; state.scanned = 0; state.total = 0;
    state.skipped = 0; state.cached = 0; state.plan = null; state.result = null; state.error = '';
    renderDupCleaner();
    removeDupScanListener();
    if (plugin.addListener) {
      dupScanListener = plugin.addListener('cleanupBatch', function (ev) {
        if (!dupClean || dupClean.tool !== tool || state.phase !== 'scanning') return;
        if (ev.tool && ev.tool !== tool) return;
        (ev.items || []).forEach(function (item) { state.items.push(item); });
        state.scanned = ev.scanned || state.items.length;
        state.total = ev.total || state.total;
        updateCleanupScanProgress(tool);
      });
    }
    plugin[method]().then(function (res) {
      removeDupScanListener();
      if (!dupClean) return;
      state.total = (res && res.total) || state.total;
      state.scanned = (res && res.scanned) || state.items.length;
      state.skipped = (res && res.skipped) || 0;
      state.cached = (res && res.cached) || 0;
      if (res && res.cancelled) { state.phase = 'idle'; renderDupCleaner(); return; }
      if (tool === 'videos') state.plan = videoCleanPlan(state.items);
      if (tool === 'burst') state.plan = burstCleanPlan(state.items);
      state.phase = 'ready';
      renderDupCleaner();
      if (tool === 'videos' || tool === 'burst') {
        var groupItems = [];
        state.plan.groups.forEach(function (g) {
          groupItems.push(g.keeper);
          g.duplicates.forEach(function (v) { groupItems.push(v); });
        });
        fetchCleanupThumbnails(groupItems);
      } else {
        fetchCleanupThumbnails(cleanupShownItems(tool).slice(0, state.showLimit));
      }
    }).catch(function (err) {
      removeDupScanListener();
      if (!dupClean) return;
      state.phase = 'error';
      state.error = (err && err.message) || 'The scan failed.';
      renderDupCleaner();
    });
  };
  if (tool === 'videos') {
    ensureCleanupVideoAccess(begin, function () {
      state.phase = 'denied';
      renderDupCleaner();
    });
  } else {
    ensureCleanupPhotoAccess(begin, function () {
      state.phase = 'denied';
      renderDupCleaner();
    });
  }
}
function updateCleanupScanProgress(tool) {
  var state = dupClean.tools[tool];
  var count = $('cleanup-scan-count');
  var fill = $('cleanup-scan-fill');
  if (!count || !fill || !state) { renderDupCleaner(); return; }
  var noun = tool === 'videos' ? 'videos' : 'photos';
  count.textContent = state.scanned + (state.total ? ' of ' + state.total : '') + ' ' + noun + ' checked';
  fill.style.width = (state.total ? Math.round(state.scanned / state.total * 100) : 0) + '%';
}
function cleanupScanHtml(tool, title) {
  var state = dupClean.tools[tool];
  var pct = state.total ? Math.round(state.scanned / state.total * 100) : 0;
  var noun = tool === 'videos' ? 'videos' : 'photos';
  return '<div class="learn-entry"><div class="t">' + esc(title) + '</div>' +
    '<div class="m" id="cleanup-scan-count">' + state.scanned +
    (state.total ? ' of ' + state.total : '') + ' ' + noun + ' checked</div>' +
    '<div class="learn-progress"><div class="learn-progress-fill" id="cleanup-scan-fill" style="width:' + pct + '%"></div></div></div>' +
    '<button class="btn-outline" style="width:100%" onclick="cancelDupScan()">Cancel scan</button>';
}
function setBlurLevel(level) {
  var state = dupClean.tools.blur;
  if (!state || BLUR_LEVELS[level] === undefined) return;
  state.filter = level;
  renderDupCleaner();
  fetchCleanupThumbnails(cleanupShownItems('blur').slice(0, state.showLimit));
}
function renderBlurTool() {
  var state = dupClean.tools.blur;
  var head = cleanupToolHead('Blurry photos', 'Out-of-focus shots, blurriest first');
  var body = dupPartialBannerHtml();
  if (state.phase === 'idle') {
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">How it works</div>' +
      '<div class="m">Ksri measures how sharp each photo is and lists the blurriest ones first. ' +
      'Dark, foggy or intentionally soft photos can appear too — review each one before moving it. ' +
      'Selected photos move to <b>' + esc(DUP_DELETE_PATH) + '</b>; nothing is permanently deleted. ' +
      dupMoveApprovalText() + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'blur\')">' + ic('search') + ' Scan for blurry photos</button>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos before it can check them. Nothing is uploaded — the scan happens on this phone.</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'blur\')">Allow photo access &amp; scan</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'scanning') {
    body += cleanupScanHtml('blur', 'Checking sharpness…');
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving photos…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'blur\')">Try again</button>';
  } else {
    var shown = cleanupShownItems('blur');
    if (state.phase === 'done') body += cleanupDoneHtml('blur', 'photo');
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">' + shown.length + ' blurry photo' +
      (shown.length === 1 ? '' : 's') + ' · ' +
      formatFileSize(shown.reduce(function (s, i) { return s + (i.size || 0); }, 0)) + '</div>' +
      '<div class="m">Checked ' + state.scanned + ' photos' +
      (state.cached ? ' (' + state.cached + ' recognised from the last scan)' : '') +
      (state.skipped ? '. ' + state.skipped + ' could not be read and were skipped' : '') +
      '. Lower score = blurrier. Dark or intentionally soft photos may appear — review before moving.</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Show</span>' +
      BLUR_ORDER.map(function (level) {
        return '<button class="chip' + (level === state.filter ? ' active' : '') +
          '" onclick="setBlurLevel(\'' + level + '\')">' + BLUR_LABELS[level] + '</button>';
      }).join('') + '</div>' +
      (shown.length ? cleanupSelectBarHtml('blur', shown) : '') + '</div>' +
      (shown.length
        ? cleanupListHtml('blur', shown, function (item) {
            return 'sharpness ' + Math.round(item.blur);
          }) + cleanupMoveFooterHtml('blur', shown, 'photo')
        : '<div class="learn-entry"><div class="t">No blurry photos at this level.</div>' +
          '<div class="m">Try “Slightly soft” to include more, or your photos are sharp.</div></div>') +
      '<button class="btn-outline" style="width:100%" onclick="startCleanupScan(\'blur\')">Scan again</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}
function moveVideoDuplicates() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools.videos;
  if (!plugin || !plugin.moveToDeleteFolder || !state || !state.plan) return;
  var refs = [];
  state.plan.groups.forEach(function (g) {
    g.duplicates.forEach(function (v) { refs.push({ id: v.id, kind: 'video' }); });
  });
  if (!refs.length) return;
  state.phase = 'working';
  renderDupCleaner();
  plugin.moveToDeleteFolder({ items: refs }).then(function (res) {
    if (!dupClean) return;
    state.result = res || { moved: [], failed: [], cancelled: false };
    var movedKeys = {};
    (state.result.movedItems || []).forEach(function (m) { movedKeys[m.kind + ':' + m.id] = true; });
    state.items = state.items.filter(function (v) { return !movedKeys[cleanupKey(v)]; });
    state.plan = videoCleanPlan(state.items);
    state.phase = 'done';
    renderDupCleaner();
    loadCleanupSummary();
    var moved = (state.result.moved || []).length;
    if (moved) toast(moved + ' duplicate video' + (moved === 1 ? '' : 's') + ' moved to ' + DUP_DELETE_PATH);
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'The move failed.';
    renderDupCleaner();
  });
}
function cleanupGroupThumbHtml(item, keep) {
  var thumb = dupClean.cthumbs[cleanupKey(item)];
  var dims = (item.width && item.height) ? item.width + '×' + item.height + ' · ' : '';
  var dur = item.duration ? formatDuration(item.duration) + ' · ' : '';
  return '<div class="dup-thumb">' +
    (thumb ? '<img src="' + thumb + '" alt="">' : '<div class="dup-thumb-empty">' + ic(item.kind === 'video' ? 'video' : 'image') + '</div>') +
    '<span class="dup-chip ' + (keep ? 'keep' : 'move') + '">' + (keep ? 'Keep' : 'Move') + '</span>' +
    '<div class="dup-thumb-meta">' + esc(dur + dims + formatFileSize(item.size || 0)) + '</div>' +
    '<div class="dup-thumb-meta muted">' + esc(item.path || '') + '</div></div>';
}
function renderVideosTool() {
  var state = dupClean.tools.videos;
  var head = cleanupToolHead('Video duplicates', 'Keep the best copy, move the rest to the Delete folder');
  var body = dupPartialBannerHtml();
  if (state.phase === 'idle') {
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">How it works</div>' +
      '<div class="m">Ksri compares your videos by length, shape and a frame from each video. ' +
      'Only videos that agree on all three are grouped as duplicates — same length alone never groups different videos. ' +
      'The best copy (highest resolution, then largest file) stays where it is; the rest move to <b>' +
      esc(DUP_DELETE_PATH) + '</b>. Nothing is permanently deleted. ' + dupMoveApprovalText() + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'videos\')">' + ic('search') + ' Scan my videos</button>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Video access needed</div>' +
      '<div class="m">Ksri needs permission to see your videos before it can compare them. Nothing is uploaded — the scan happens on this phone.</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'videos\')">Allow video access &amp; scan</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'scanning') {
    body += cleanupScanHtml('videos', 'Scanning your videos…');
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving duplicate videos…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'videos\')">Try again</button>';
  } else {
    var plan = state.plan || { groups: [], duplicateCount: 0, duplicateBytes: 0 };
    if (state.phase === 'done') body += cleanupDoneHtml('videos', 'video');
    body += dupMoveModeHtml();
    if (!plan.groups.length) {
      body += '<div class="learn-entry"><div class="t">No duplicate videos found.</div>' +
        '<div class="m">Checked ' + state.scanned + ' videos' +
        (state.skipped ? '. ' + state.skipped + ' could not be read and were skipped' : '') + '.</div></div>';
    } else {
      body += '<div class="learn-entry"><div class="t">' + plan.groups.length + ' duplicate group' +
        (plan.groups.length === 1 ? '' : 's') + ' · ' + plan.duplicateCount + ' duplicate video' +
        (plan.duplicateCount === 1 ? '' : 's') + ' · about ' + formatFileSize(plan.duplicateBytes) + '</div>' +
        '<div class="m">Checked ' + state.scanned + ' videos. The best copy is marked <b>Keep</b>; ' +
        'copies marked <b>Move</b> go to <b>' + esc(DUP_DELETE_PATH) + '</b> for your review. ' +
        dupMoveApprovalText() + '</div></div>' +
        plan.groups.map(function (g, gi) {
          return '<div class="dup-group"><div class="dup-group-head">Group ' + (gi + 1) + ' — ' +
            (g.duplicates.length + 1) + ' copies · ' + formatFileSize(g.bytes) + ' of duplicates</div>' +
            '<div class="dup-thumbs">' + cleanupGroupThumbHtml(g.keeper, true) +
            g.duplicates.map(function (v) { return cleanupGroupThumbHtml(v, false); }).join('') +
            '</div></div>';
        }).join('') +
        '<div class="dup-footer"><button class="btn-primary" onclick="moveVideoDuplicates()">' + ic('trash') +
        ' Move ' + plan.duplicateCount + ' duplicate video' + (plan.duplicateCount === 1 ? '' : 's') +
        ' to Delete folder</button></div>';
    }
    body += '<button class="btn-outline" style="width:100%" onclick="startCleanupScan(\'videos\')">Scan again</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Screenshots ----- */
function loadScreenshots() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools.screenshots;
  if (!plugin || !plugin.listScreenshots) { state.phase = 'error'; state.error = 'Not available in this build.'; renderDupCleaner(); return; }
  var begin = function () {
    state.phase = 'loading';
    renderDupCleaner();
    plugin.listScreenshots().then(function (res) {
      if (!dupClean) return;
      state.items = ((res && res.items) || []).filter(isScreenshotItem);
      state.selected = {};
      state.phase = 'ready';
      renderDupCleaner();
      fetchCleanupThumbnails(cleanupShownItems('screenshots').slice(0, state.showLimit));
    }).catch(function (err) {
      if (!dupClean) return;
      state.phase = 'error';
      state.error = (err && err.message) || 'Could not list screenshots.';
      renderDupCleaner();
    });
  };
  ensureCleanupPhotoAccess(begin, function () {
    state.phase = 'denied';
    renderDupCleaner();
  });
}
function setScreenshotAge(ageId) {
  var state = dupClean.tools.screenshots;
  if (!state) return;
  state.filter = ageId;
  renderDupCleaner();
  fetchCleanupThumbnails(cleanupShownItems('screenshots').slice(0, state.showLimit));
}
function renderScreenshotsTool() {
  var state = dupClean.tools.screenshots;
  var head = cleanupToolHead('Screenshots', 'Clear out old screenshots in bulk');
  var body = dupPartialBannerHtml();
  if (state.phase === 'loading' || state.phase === 'idle') {
    body += '<div class="learn-entry"><div class="t">Finding screenshots…</div></div>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos before it can find screenshots.</div></div>' +
      '<button class="btn-primary" onclick="loadScreenshots()">Allow photo access</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving screenshots…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="loadScreenshots()">Try again</button>';
  } else {
    var shown = cleanupShownItems('screenshots');
    if (state.phase === 'done') body += cleanupDoneHtml('screenshots', 'screenshot');
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">' + shown.length + ' screenshot' +
      (shown.length === 1 ? '' : 's') + ' · ' +
      formatFileSize(shown.reduce(function (s, i) { return s + (i.size || 0); }, 0)) + '</div>' +
      '<div class="m">Selected screenshots move to <b>' + esc(DUP_DELETE_PATH) +
      '</b> for your review — nothing is permanently deleted. ' + dupMoveApprovalText() + '</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Age</span>' +
      SCREENSHOT_AGES.map(function (age) {
        return '<button class="chip' + (age.id === state.filter ? ' active' : '') +
          '" onclick="setScreenshotAge(\'' + age.id + '\')">' + age.label + '</button>';
      }).join('') + '</div>' +
      (shown.length ? cleanupSelectBarHtml('screenshots', shown) : '') + '</div>' +
      (shown.length
        ? cleanupListHtml('screenshots', shown, function (item) {
            var t = cleanupItemTime(item);
            return t ? new Date(t).toLocaleDateString() : '';
          }) + cleanupMoveFooterHtml('screenshots', shown, 'screenshot')
        : '<div class="learn-entry"><div class="t">No screenshots in this age range.</div></div>');
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Biggest files ----- */
function loadBiggest() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools.biggest;
  if (!plugin || !plugin.listBiggest) { state.phase = 'error'; state.error = 'Not available in this build.'; renderDupCleaner(); return; }
  var begin = function () {
    state.phase = 'loading';
    renderDupCleaner();
    plugin.listBiggest({ limit: 100 }).then(function (res) {
      if (!dupClean) return;
      state.items = biggestFiles((res && res.items) || [], 100);
      state.selected = {};
      state.phase = 'ready';
      renderDupCleaner();
      fetchCleanupThumbnails(cleanupShownItems('biggest').slice(0, state.showLimit));
    }).catch(function (err) {
      if (!dupClean) return;
      state.phase = 'error';
      state.error = (err && err.message) || 'Could not list your biggest files.';
      renderDupCleaner();
    });
  };
  /* Photos need photo access; videos are included when video
     access is already there, and the screen offers to allow it
     otherwise instead of blocking the whole tool. */
  ensureCleanupPhotoAccess(begin, function () {
    state.phase = 'denied';
    renderDupCleaner();
  });
}
function renderBiggestTool() {
  var state = dupClean.tools.biggest;
  var head = cleanupToolHead('Biggest files', 'Largest photos and videos first');
  var body = dupPartialBannerHtml() + cleanupVideoAccessNoteHtml();
  if (state.phase === 'loading' || state.phase === 'idle') {
    body += '<div class="learn-entry"><div class="t">Finding your biggest files…</div></div>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos and videos before it can rank them by size.</div></div>' +
      '<button class="btn-primary" onclick="loadBiggest()">Allow photo access</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving files…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="loadBiggest()">Try again</button>';
  } else {
    var shown = cleanupShownItems('biggest');
    if (state.phase === 'done') body += cleanupDoneHtml('biggest', 'file');
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">Top ' + shown.length + ' biggest · ' +
      formatFileSize(shown.reduce(function (s, i) { return s + (i.size || 0); }, 0)) + ' total</div>' +
      '<div class="m">Select files to move them to <b>' + esc(DUP_DELETE_PATH) +
      '</b> for your review — nothing is permanently deleted. The selected total updates as you tap. ' +
      dupMoveApprovalText() + '</div>' +
      (shown.length ? cleanupSelectBarHtml('biggest', shown) : '') + '</div>' +
      (shown.length
        ? cleanupListHtml('biggest', shown) + cleanupMoveFooterHtml('biggest', shown, 'file')
        : '<div class="learn-entry"><div class="t">No photos or videos found.</div></div>') +
      '<button class="btn-outline" style="width:100%" onclick="loadBiggest()">Refresh list</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}


/* ----- Chat-app media ----- */
function loadChatMedia() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools.chat;
  if (!plugin || !plugin.listChatMedia) { state.phase = 'error'; state.error = 'Not available in this build.'; renderDupCleaner(); return; }
  var begin = function () {
    state.phase = 'loading';
    renderDupCleaner();
    plugin.listChatMedia().then(function (res) {
      if (!dupClean) return;
      state.items = ((res && res.items) || []).filter(function (item) {
        return !!chatAppForItem(item);
      });
      state.selected = {};
      state.phase = 'ready';
      renderDupCleaner();
      fetchCleanupThumbnails(cleanupShownItems('chat').slice(0, state.showLimit));
    }).catch(function (err) {
      if (!dupClean) return;
      state.phase = 'error';
      state.error = (err && err.message) || 'Could not list chat-app media.';
      renderDupCleaner();
    });
  };
  ensureCleanupPhotoAccess(begin, function () {
    state.phase = 'denied';
    renderDupCleaner();
  });
}
function setChatAge(ageId) {
  var state = dupClean.tools.chat;
  if (!state) return;
  state.filter = ageId;
  renderDupCleaner();
  fetchCleanupThumbnails(cleanupShownItems('chat').slice(0, state.showLimit));
}
function renderChatTool() {
  var state = dupClean.tools.chat;
  var head = cleanupToolHead('Chat-app media', 'WhatsApp, Telegram and other chat folders');
  var body = dupPartialBannerHtml() + cleanupVideoAccessNoteHtml();
  if (state.phase === 'loading' || state.phase === 'idle') {
    body += '<div class="learn-entry"><div class="t">Finding chat-app media…</div></div>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos and videos before it can find chat-app media.</div></div>' +
      '<button class="btn-primary" onclick="loadChatMedia()">Allow photo access</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving chat-app media…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="loadChatMedia()">Try again</button>';
  } else {
    var shown = cleanupShownItems('chat');
    var groups = chatMediaGroups(shown);
    if (state.phase === 'done') body += cleanupDoneHtml('chat', 'item');
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">' + shown.length + ' item' +
      (shown.length === 1 ? '' : 's') + ' · ' +
      formatFileSize(shown.reduce(function (sum, i) { return sum + (i.size || 0); }, 0)) + '</div>' +
      (groups.length ? '<div class="m">' + groups.map(function (g) {
        return esc(g.app) + ' ' + (g.kind === 'video' ? 'videos' : 'photos') + ': ' +
          g.count + ' · ' + formatFileSize(g.bytes);
      }).join('<br>') + '</div>' : '') +
      '<div class="m">Oldest first. Covered folders: WhatsApp, WhatsApp Business, Telegram, ' +
      'Signal, Messenger, Instagram, Snapchat and Discord media folders. Selected items move to <b>' +
      esc(DUP_DELETE_PATH) + '</b> for your review — nothing is permanently deleted, and the ' +
      'chats themselves are not changed. ' + dupMoveApprovalText() + '</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Age</span>' +
      SCREENSHOT_AGES.map(function (age) {
        return '<button class="chip' + (age.id === state.filter ? ' active' : '') +
          '" onclick="setChatAge(\'' + age.id + '\')">' +
          age.label.replace('screenshots', 'media') + '</button>';
      }).join('') + '</div>' +
      (shown.length ? cleanupSelectBarHtml('chat', shown) : '') + '</div>' +
      (shown.length
        ? cleanupListHtml('chat', shown, function (item) {
            var t = cleanupItemTime(item);
            return chatAppForItem(item) + (t ? ' · ' + new Date(t).toLocaleDateString() : '');
          }) + cleanupMoveFooterHtml('chat', shown, 'item')
        : '<div class="learn-entry"><div class="t">No chat-app media in this age range.</div></div>');
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Storage dashboard ----- */
function loadStorageDashboard() {
  var plugin = getMediaCleanerPlugin();
  if (!plugin || !plugin.storageDashboard) {
    dupClean.dashboard = { error: 'Not available in this build.' };
    renderDupCleaner();
    return;
  }
  dupClean.dashboard = null;
  renderDupCleaner();
  var session = dupClean;
  plugin.storageDashboard().then(function (res) {
    if (!dupClean || dupClean !== session) return;
    dupClean.dashboard = res || {};
    if (dupClean.tool === 'dashboard') renderDupCleaner();
  }).catch(function (err) {
    if (!dupClean || dupClean !== session) return;
    dupClean.dashboard = { error: (err && err.message) || 'Could not summarise storage.' };
    if (dupClean.tool === 'dashboard') renderDupCleaner();
  });
}
function dashboardBarHtml(row, totalBytes) {
  var width = totalBytes ? Math.min(100, Math.round((row.bytes || 0) / totalBytes * 100)) : 0;
  return '<div class="learn-progress"><div class="learn-progress-fill" style="width:' + width + '%"></div></div>';
}
function renderDashboardTool() {
  var head = cleanupToolHead('Storage dashboard', 'Where photo and video space goes');
  var body = dupPartialBannerHtml() + cleanupVideoAccessNoteHtml();
  var dash = dupClean.dashboard;
  if (!dash) {
    body += '<div class="learn-entry"><div class="t">Adding up your library…</div>' +
      '<div class="m">Metadata only — no photos are decoded for this screen.</div></div>';
  } else if (dash.error) {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(dash.error) + '</div></div>' +
      '<button class="btn-primary" onclick="loadStorageDashboard()">Try again</button>';
  } else {
    var total = dash.totalBytes || 0;
    body += '<div class="learn-entry"><div class="t">' + (dash.totalCount || 0) +
      ' photos &amp; videos · ' + formatFileSize(total) + '</div>' +
      '<div class="m">Tap a row to open the tool that clears that pile. ' +
      'KsriDelete is included in the total — it still occupies space until emptied.</div></div>' +
      dashboardRows(dash).map(function (row) {
        return '<button class="cleanup-card" onclick="openCleanupTool(\'' + row.tool + '\')">' +
          '<span class="cleanup-card-text"><span class="t">' + esc(row.label) + '</span>' +
          '<span class="m">' + row.count + ' item' + (row.count === 1 ? '' : 's') + ' · ' +
          formatFileSize(row.bytes) + ' · ' + row.percent + '% of library</span>' +
          dashboardBarHtml(row, total) + '</span></button>';
      }).join('') +
      '<div class="cleanup-group-head">Top folders</div>' +
      dashboardAggregateRows(dash.folders, total).map(function (row) {
        return '<div class="learn-entry"><div class="t">' + esc(row.name) + '</div>' +
          '<div class="m">' + row.count + ' items · ' + formatFileSize(row.bytes) +
          ' · ' + row.percent + '%</div>' + dashboardBarHtml(row, total) + '</div>';
      }).join('') +
      '<div class="cleanup-group-head">By year</div>' +
      dashboardAggregateRows(dash.years, total).map(function (row) {
        return '<div class="learn-entry"><div class="t">' + esc(row.name) + '</div>' +
          '<div class="m">' + row.count + ' items · ' + formatFileSize(row.bytes) +
          ' · ' + row.percent + '%</div>' + dashboardBarHtml(row, total) + '</div>';
      }).join('') +
      '<button class="btn-outline" style="width:100%" onclick="loadStorageDashboard()">Refresh</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Best of burst ----- */
function moveBurstDuplicates() {
  var plugin = getMediaCleanerPlugin();
  var state = dupClean.tools.burst;
  if (!plugin || !plugin.moveToDeleteFolder || !state || !state.plan) return;
  var refs = [];
  state.plan.groups.forEach(function (g) {
    g.duplicates.forEach(function (img) { refs.push({ id: img.id, kind: 'image' }); });
  });
  if (!refs.length) return;
  state.phase = 'working';
  renderDupCleaner();
  plugin.moveToDeleteFolder({ items: refs }).then(function (res) {
    if (!dupClean) return;
    state.result = res || { moved: [], failed: [], cancelled: false };
    var movedKeys = {};
    (state.result.movedItems || []).forEach(function (m) { movedKeys[m.kind + ':' + m.id] = true; });
    state.items = state.items.filter(function (img) { return !movedKeys[cleanupKey(img)]; });
    state.plan = burstCleanPlan(state.items);
    state.phase = 'done';
    renderDupCleaner();
    loadCleanupSummary();
    var moved = (state.result.moved || []).length;
    if (moved) toast(moved + ' burst photo' + (moved === 1 ? '' : 's') + ' moved to ' + DUP_DELETE_PATH);
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'The move failed.';
    renderDupCleaner();
  });
}
function renderBurstTool() {
  var state = dupClean.tools.burst;
  var head = cleanupToolHead('Best of burst', 'Keep the sharpest of each rapid series');
  var body = dupPartialBannerHtml();
  if (state.phase === 'idle') {
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">How it works</div>' +
      '<div class="m">Ksri groups photos taken seconds apart that show the same scene, ' +
      'then keeps the sharpest shot of each series. The rest move to <b>' + esc(DUP_DELETE_PATH) +
      '</b> for your review — nothing is permanently deleted. Exact copies may also appear in ' +
      '<b>Duplicate images</b>; either tool is safe to use. ' + dupMoveApprovalText() + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'burst\')">' + ic('search') + ' Scan for bursts</button>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos before it can find bursts.</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'burst\')">Allow photo access &amp; scan</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'scanning') {
    body += cleanupScanHtml('burst', 'Looking for burst series…');
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving burst photos…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'burst\')">Try again</button>';
  } else {
    var plan = state.plan || { groups: [], duplicateCount: 0, duplicateBytes: 0 };
    if (state.phase === 'done') body += cleanupDoneHtml('burst', 'photo');
    body += dupMoveModeHtml();
    if (!plan.groups.length) {
      body += '<div class="learn-entry"><div class="t">No burst series found.</div>' +
        '<div class="m">Checked ' + state.scanned + ' photos' +
        (state.skipped ? '. ' + state.skipped + ' could not be read and were skipped' : '') + '.</div></div>';
    } else {
      body += '<div class="learn-entry"><div class="t">' + plan.groups.length + ' burst series · ' +
        plan.duplicateCount + ' extra shot' + (plan.duplicateCount === 1 ? '' : 's') +
        ' · about ' + formatFileSize(plan.duplicateBytes) + '</div>' +
        '<div class="m">The sharpest shot of each series is marked <b>Keep</b>; the rest move to <b>' +
        esc(DUP_DELETE_PATH) + '</b>. Review each series — a slightly softer shot can still be the ' +
        'one with the better expression. ' + dupMoveApprovalText() + '</div></div>' +
        plan.groups.map(function (g, gi) {
          return '<div class="dup-group"><div class="dup-group-head">Series ' + (gi + 1) + ' — ' +
            (g.duplicates.length + 1) + ' shots · ' + formatFileSize(g.bytes) + ' of extras</div>' +
            '<div class="dup-thumbs">' + cleanupGroupThumbHtml(g.keeper, true) +
            g.duplicates.map(function (img) { return cleanupGroupThumbHtml(img, false); }).join('') +
            '</div></div>';
        }).join('') +
        '<div class="dup-footer"><button class="btn-primary" onclick="moveBurstDuplicates()">' + ic('trash') +
        ' Move ' + plan.duplicateCount + ' extra shot' + (plan.duplicateCount === 1 ? '' : 's') +
        ' to Delete folder</button></div>';
    }
    body += '<button class="btn-outline" style="width:100%" onclick="startCleanupScan(\'burst\')">Scan again</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Dark & overexposed ----- */
function setExposureSection(section) {
  var state = dupClean.tools.dark;
  if (!state || ['all', 'dark', 'over'].indexOf(section) === -1) return;
  state.filter = section;
  renderDupCleaner();
  fetchCleanupThumbnails(cleanupShownItems('dark').slice(0, state.showLimit));
}
function renderDarkTool() {
  var state = dupClean.tools.dark;
  var head = cleanupToolHead('Dark & overexposed', 'Near-black and blown-out photos');
  var body = dupPartialBannerHtml();
  if (state.phase === 'idle') {
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">How it works</div>' +
      '<div class="m">Ksri measures each photo\'s brightness and lists the near-black and ' +
      'blown-out ones. Genuine night photos will appear too — review each one before moving it. ' +
      'Selected photos move to <b>' + esc(DUP_DELETE_PATH) + '</b>; nothing is permanently deleted. ' +
      dupMoveApprovalText() + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'dark\')">' + ic('search') + ' Scan brightness</button>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos before it can check brightness.</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'dark\')">Allow photo access &amp; scan</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'scanning') {
    body += cleanupScanHtml('dark', 'Checking brightness…');
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving photos…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="startCleanupScan(\'dark\')">Try again</button>';
  } else {
    var shown = cleanupShownItems('dark');
    if (state.phase === 'done') body += cleanupDoneHtml('dark', 'photo');
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">' + shown.length + ' photo' +
      (shown.length === 1 ? '' : 's') + ' · ' +
      formatFileSize(shown.reduce(function (sum, i) { return sum + (i.size || 0); }, 0)) + '</div>' +
      '<div class="m">Checked ' + state.scanned + ' photos' +
      (state.cached ? ' (' + state.cached + ' recognised from the last scan)' : '') +
      (state.skipped ? '. ' + state.skipped + ' could not be read and were skipped' : '') +
      '. Genuine night photos may appear — review before moving.</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Show</span>' +
      [['all', 'All'], ['dark', 'Too dark'], ['over', 'Overexposed']].map(function (pair) {
        return '<button class="chip' + (pair[0] === state.filter ? ' active' : '') +
          '" onclick="setExposureSection(\'' + pair[0] + '\')">' + pair[1] + '</button>';
      }).join('') + '</div>' +
      (shown.length ? cleanupSelectBarHtml('dark', shown) : '') + '</div>' +
      (shown.length
        ? cleanupListHtml('dark', shown, function (item) {
            var e = parseExposure(item);
            var kind = exposureKind(item);
            return (kind === 'over' ? 'overexposed' : kind === 'both' ? 'dark + bright' : 'too dark') +
              ' · brightness ' + Math.round(e.mean);
          }) + cleanupMoveFooterHtml('dark', shown, 'photo')
        : '<div class="learn-entry"><div class="t">No dark or overexposed photos here.</div></div>') +
      '<button class="btn-outline" style="width:100%" onclick="startCleanupScan(\'dark\')">Scan again</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ===== VIDEO COMPRESSOR + DOWNLOADS CLEANUP tools =====
   Compressor: largest videos (media-cleaner listBiggestVideos),
   quality preset, sequential compression via ksri-video-export's
   compress() (Media3 Transformer, resolution cap + bitrate).
   Native verifies the copy (exists, decodes, duration matches)
   and publishes it next to the original as
   "name (compressed).mp4" when Android allows, else
   Movies/KsriCompressed, reporting the exact location. The
   original is untouched until the user's separate explicit tap
   moves it to Pictures/KsriDelete through the existing move
   modes. Nothing is ever permanently deleted here.
   Downloads: Download-folder files of all types. Listing and
   moving non-media files needs All-files access (Android's
   approval dialog only covers media), so without the grant the
   tool explains and offers the enable flow — never an empty
   list. Moves go to Pictures/KsriDelete; non-media files there
   are reviewed in the Files app (KsriDelete review lists
   photos/videos only), which the UI states plainly. */
function getVideoExportPlugin() { return getCapacitorPlugin('KsriVideoExport'); }
function compressorToolState() {
  var state = dupClean.tools.compressor;
  if (!state.preset) state.preset = 'balanced';
  if (!state.results) state.results = {};
  return state;
}
function loadCompressor() {
  var plugin = getMediaCleanerPlugin();
  var state = compressorToolState();
  if (!plugin || !plugin.listBiggestVideos) {
    state.phase = 'error'; state.error = 'Not available in this build.';
    renderDupCleaner(); return;
  }
  var begin = function () {
    state.phase = 'loading';
    renderDupCleaner();
    plugin.listBiggestVideos({ limit: 100 }).then(function (res) {
      if (!dupClean) return;
      state.items = biggestFiles(((res && res.items) || []).filter(function (item) {
        return item && item.kind === 'video' && (item.size || 0) > 0;
      }), 100);
      state.selected = {};
      state.phase = 'ready';
      renderDupCleaner();
      fetchCleanupThumbnails(cleanupShownItems('compressor').slice(0, state.showLimit));
    }).catch(function (err) {
      if (!dupClean) return;
      state.phase = 'error';
      state.error = (err && err.message) || 'Could not list your biggest videos.';
      renderDupCleaner();
    });
  };
  ensureCleanupVideoAccess(begin, function () {
    state.phase = 'denied';
    renderDupCleaner();
  });
}
function setCompressPreset(presetId) {
  var state = compressorToolState();
  if (state.compressing) return;
  state.preset = compressPresetById(presetId).id;
  renderDupCleaner();
}
function compressEstimateText(item, preset) {
  var est = estimateCompressedBytes(item, preset);
  if (est === null) return 'length unknown — size known after compressing';
  if (est >= (item.size || 0)) {
    return '→ about ' + formatFileSize(est) + ' — may not save space';
  }
  return '→ about ' + formatFileSize(est) + ' · save about ' +
    formatFileSize((item.size || 0) - est);
}
function startCompression() {
  var plugin = getVideoExportPlugin();
  var state = compressorToolState();
  if (state.compressing) return;
  if (!plugin || !plugin.compress) {
    toast('Video compression is not available in this build.');
    return;
  }
  var preset = compressPresetById(state.preset);
  var queue = cleanupSelectedItems(state, cleanupShownItems('compressor'))
    .filter(function (item) {
      var r = state.results[item.id];
      return !(r && r.status === 'done');
    });
  if (!queue.length) {
    toast('Select at least one video that is not already compressed.');
    return;
  }
  var session = dupClean;
  state.compressing = true;
  state.cancelRequested = false;
  state.queueTotal = queue.length;
  state.queueDone = 0;
  state.currentId = null;
  state.progress = 0;
  state.moveError = '';
  renderDupCleaner();
  var next = function (index) {
    if (!dupClean || dupClean !== session) return;
    if (index >= queue.length || state.cancelRequested) {
      state.compressing = false;
      state.currentId = null;
      renderDupCleaner();
      loadCleanupSummary();
      var totals = compressedTotals(state.results);
      if (totals.count) {
        toast(totals.count + ' compressed copy' + (totals.count === 1 ? '' : 'ies') +
          ' ready — review below, then move the originals');
      }
      return;
    }
    var item = queue[index];
    state.currentId = item.id;
    state.progress = 0;
    renderDupCleaner();
    var poll = null;
    if (plugin.compressProgress) {
      poll = setInterval(function () {
        if (!dupClean || dupClean !== session || !state.compressing) return;
        plugin.compressProgress().then(function (res) {
          if (!dupClean || dupClean !== session || !res) return;
          state.progress = res.progress || 0;
          var fill = $('compress-progress-fill');
          var count = $('compress-progress-count');
          if (fill) fill.style.width = Math.round(state.progress * 100) + '%';
          if (count) {
            count.textContent = 'Video ' + (state.queueDone + 1) + ' of ' +
              state.queueTotal + ' · ' + Math.round(state.progress * 100) + '%';
          }
        }).catch(function () { /* progress is best-effort */ });
      }, 500);
    }
    plugin.compress({
      id: item.id,
      maxShortSide: preset.maxShortSide,
      videoBitrate: preset.videoBitrate
    }).then(function (res) {
      if (poll) clearInterval(poll);
      if (!dupClean || dupClean !== session) return;
      state.results[item.id] = {
        status: 'done', id: item.id, name: item.name || 'Video',
        compressedId: (res && res.compressedId) || 0,
        compressedName: (res && res.name) || '',
        path: (res && res.path) || '',
        size: (res && res.size) || 0,
        originalSize: (res && res.originalSize) || item.size || 0,
        smaller: !!(res && res.smaller),
        movedOriginal: false, copyMoved: false
      };
      delete state.selected[cleanupKey(item)];
      state.queueDone++;
      next(index + 1);
    }).catch(function (err) {
      if (poll) clearInterval(poll);
      if (!dupClean || dupClean !== session) return;
      state.results[item.id] = {
        status: state.cancelRequested ? 'cancelled' : 'failed',
        id: item.id, name: item.name || 'Video',
        originalSize: item.size || 0, size: 0, smaller: false,
        error: (err && err.message) || 'Compression failed. The original was not touched.'
      };
      state.queueDone++;
      next(index + 1);
    });
  };
  next(0);
}
function cancelCompression() {
  var state = dupClean && dupClean.tools.compressor;
  if (!state || !state.compressing || state.cancelRequested) return;
  state.cancelRequested = true;
  var plugin = getVideoExportPlugin();
  if (plugin && plugin.cancelCompress) {
    try { plugin.cancelCompress(); } catch (e) { /* queue settles on reject */ }
  }
  renderDupCleaner();
}
/* The explicit second tap: only verified, smaller copies have
   their originals moved, through the existing move modes
   (automatic with All-files access, one approval dialog without).
   Space actually frees when KsriDelete is emptied in review. */
function moveCompressedOriginals() {
  var plugin = getMediaCleanerPlugin();
  var state = compressorToolState();
  if (!plugin || !plugin.moveToDeleteFolder || state.compressing ||
      state.movingOriginals) return;
  var candidates = Object.keys(state.results).map(function (key) {
    return state.results[key];
  }).filter(function (r) {
    return r.status === 'done' && r.smaller && !r.movedOriginal;
  });
  if (!candidates.length) return;
  state.movingOriginals = true;
  state.moveError = '';
  renderDupCleaner();
  plugin.moveToDeleteFolder({
    items: candidates.map(function (r) { return { id: r.id, kind: 'video' }; })
  }).then(function (res) {
    if (!dupClean) return;
    state.movingOriginals = false;
    var movedKeys = {};
    ((res && res.movedItems) || []).forEach(function (m) {
      movedKeys[m.kind + ':' + m.id] = true;
    });
    var movedCount = 0;
    candidates.forEach(function (r) {
      if (movedKeys['video:' + r.id]) { r.movedOriginal = true; movedCount++; }
    });
    state.items = state.items.filter(function (item) {
      return !movedKeys[cleanupKey(item)];
    });
    var failed = (res && res.failed) || [];
    if (failed.length) {
      var reasons = [];
      failed.forEach(function (f) {
        if (f.reason && reasons.indexOf(f.reason) === -1) reasons.push(f.reason);
      });
      state.moveError = failed.length + ' original' +
        (failed.length === 1 ? '' : 's') + ' could not be moved' +
        (reasons.length ? ' — ' + reasons.join(' ') : '') +
        ' The compressed copies are safe either way.';
    } else if (res && res.cancelled && !movedCount) {
      state.moveError = 'Nothing was moved — you declined the Android approval dialog. ' +
        'The compressed copies are safe; tap again when ready.';
    }
    renderDupCleaner();
    loadCleanupSummary();
    if (movedCount) {
      toast(movedCount + ' original' + (movedCount === 1 ? '' : 's') +
        ' moved to ' + DUP_DELETE_PATH);
    }
  }).catch(function (err) {
    if (!dupClean) return;
    state.movingOriginals = false;
    state.moveError = (err && err.message) || 'The move failed. The compressed copies are safe.';
    renderDupCleaner();
  });
}
/* A copy that did not save space: offer to move the COPY (never
   the original) to the Delete folder for review. */
function moveCompressedCopyToDelete(id) {
  var plugin = getMediaCleanerPlugin();
  var state = compressorToolState();
  var result = state.results[id];
  if (!plugin || !plugin.moveToDeleteFolder || !result ||
      !result.compressedId || result.copyMoved) return;
  plugin.moveToDeleteFolder({
    items: [{ id: result.compressedId, kind: 'video' }]
  }).then(function (res) {
    if (!dupClean) return;
    if (res && (res.moved || []).length) {
      result.copyMoved = true;
      toast('Compressed copy moved to ' + DUP_DELETE_PATH);
    } else {
      toast('The compressed copy was not moved.');
    }
    renderDupCleaner();
    loadCleanupSummary();
  }).catch(function () {
    toast('The compressed copy could not be moved.');
  });
}
function compressResultsHtml(state) {
  var results = Object.keys(state.results).map(function (key) {
    return state.results[key];
  });
  if (!results.length) return '';
  var totals = compressedTotals(state.results);
  var candidates = results.filter(function (r) {
    return r.status === 'done' && r.smaller && !r.movedOriginal;
  });
  var html = '<div class="cleanup-group-head">Compressed — review</div>';
  if (totals.count) {
    html += '<div class="learn-entry"><div class="t">' + totals.count +
      ' compressed · ' + formatFileSize(totals.originalBytes) + ' → ' +
      formatFileSize(totals.compressedBytes) + '</div>' +
      '<div class="m">' +
      (totals.savedBytes > 0
        ? 'About <b>' + formatFileSize(totals.savedBytes) + '</b> saved once the ' +
          'originals are moved to ' + esc(DUP_DELETE_PATH) + ' and permanently ' +
          'deleted from <b>KsriDelete review</b>. Until then both copies exist ' +
          'and no space is freed.'
        : 'No space saved yet — the copies were not smaller than the originals.') +
      (totals.movedCount
        ? '<br>' + totals.movedCount + ' original' + (totals.movedCount === 1 ? '' : 's') +
          ' already in ' + esc(DUP_DELETE_PATH) + ' (about ' +
          formatFileSize(totals.movedSavedBytes) + ' to free there).'
        : '') +
      '</div></div>';
  }
  html += results.map(function (r) {
    if (r.status !== 'done') {
      return '<div class="learn-entry"><div class="t">' + esc(r.name) + '</div>' +
        '<div class="m">' + esc(r.error || 'Compression did not finish.') + '</div></div>';
    }
    var where = (r.path ? r.path + '/' : '') + (r.compressedName || '');
    return '<div class="learn-entry"><div class="t">' + esc(r.name) + '</div>' +
      '<div class="m">' + formatFileSize(r.originalSize) + ' → <b>' +
      formatFileSize(r.size) + '</b>' +
      (r.smaller
        ? ' · save about ' + formatFileSize(r.originalSize - r.size)
        : ' · <b>not smaller</b> — keeping the original is recommended') +
      '<br>Compressed copy: ' + esc(where) +
      (r.movedOriginal
        ? '<br>Original moved to ' + esc(DUP_DELETE_PATH) + ' — empty it in KsriDelete review to free the space.'
        : r.copyMoved
          ? '<br>Compressed copy moved to ' + esc(DUP_DELETE_PATH) + '; the original stayed where it was.'
          : '') +
      '</div>' +
      (!r.smaller && !r.copyMoved && r.compressedId
        ? '<button class="btn-outline" style="width:100%" onclick="moveCompressedCopyToDelete(' +
          r.id + ')">Move compressed copy to Delete folder</button>'
        : '') +
      '</div>';
  }).join('');
  if (state.moveError) {
    html += '<div class="dup-banner"><div class="t">Move problem</div>' +
      '<div class="m">' + esc(state.moveError) + '</div></div>';
  }
  if (candidates.length) {
    html += '<div class="dup-footer"><button class="btn-primary" ' +
      (state.movingOriginals || state.compressing ? 'disabled ' : '') +
      'onclick="moveCompressedOriginals()">' + ic('trash') +
      (state.movingOriginals ? ' Moving originals…'
        : ' Move ' + candidates.length + ' original' +
          (candidates.length === 1 ? '' : 's') + ' to Delete folder') +
      '</button></div>';
  }
  return html;
}
function renderCompressorTool() {
  var state = compressorToolState();
  var head = cleanupToolHead('Video compressor', 'Shrink your largest videos, keep the originals safe');
  var body = '';
  if (dupClean.videoAccess === 'partial') {
    body += '<div class="dup-banner"><div class="t">Ksri can only see some of your videos</div>' +
      '<div class="m">You allowed access to selected photos and videos only, so other ' +
      'large videos cannot be shown here. Allow all videos in Android Settings to see everything.</div>' +
      '<button class="btn-primary" onclick="allowCleanupVideos()">Allow all videos</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button></div>';
  }
  if (state.phase === 'loading' || state.phase === 'idle') {
    body += '<div class="learn-entry"><div class="t">Finding your biggest videos…</div></div>';
  } else if (state.phase === 'denied') {
    body += '<div class="learn-entry"><div class="t">Video access needed</div>' +
      '<div class="m">Ksri needs permission to see your videos before it can list the largest ones.</div></div>' +
      '<button class="btn-primary" onclick="loadCompressor()">Allow video access</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="loadCompressor()">Try again</button>';
  } else {
    var shown = cleanupShownItems('compressor');
    var preset = compressPresetById(state.preset);
    var selected = cleanupSelectedItems(state, shown);
    var estimatePool = selected.length ? selected : shown;
    var estTotal = 0, origTotal = 0, estKnown = 0;
    estimatePool.forEach(function (item) {
      var est = estimateCompressedBytes(item, preset);
      if (est !== null) { estTotal += est; origTotal += item.size || 0; estKnown++; }
    });
    body += dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">Top ' + shown.length +
      ' biggest videos · ' +
      formatFileSize(shown.reduce(function (s, i) { return s + (i.size || 0); }, 0)) +
      ' total</div>' +
      '<div class="m">Pick videos and a quality, then compress. The compressed copy ' +
      'is saved next to the original as <b>“name (compressed).mp4”</b> when Android ' +
      'allows it, otherwise in <b>Movies/KsriCompressed</b> — the exact location is ' +
      'shown after. Ksri checks the copy\'s length matches the original before ' +
      'offering anything else. <b>The original stays exactly where it is</b> until ' +
      'you tap “Move originals to Delete folder”; space frees only when you then ' +
      'empty <b>KsriDelete review</b>. Estimates are approximate. ' +
      dupMoveApprovalText() + '</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Quality</span>' +
      COMPRESS_PRESETS.map(function (p) {
        return '<button class="chip' + (p.id === state.preset ? ' active' : '') +
          '" onclick="setCompressPreset(\'' + p.id + '\')">' +
          p.label + ' · ' + p.detail + '</button>';
      }).join('') + '</div>' +
      (estKnown
        ? '<div class="m">' + (selected.length ? 'Selected' : 'Shown') + ' at ' +
          preset.label + ': about ' + formatFileSize(origTotal) + ' → about ' +
          formatFileSize(estTotal) +
          (estTotal < origTotal
            ? ' (save about ' + formatFileSize(origTotal - estTotal) + ')'
            : ' (may not save space at this quality)') +
          (estKnown < estimatePool.length
            ? ' · ' + (estimatePool.length - estKnown) + ' with unknown length not estimated'
            : '') + '.</div>'
        : '') +
      (shown.length && !state.compressing ? cleanupSelectBarHtml('compressor', shown) : '') +
      '</div>';
    if (state.compressing) {
      var current = shown.filter(function (item) { return item.id === state.currentId; })[0];
      body += '<div class="learn-entry"><div class="t">Compressing' +
        (current ? ' ' + esc(current.name || 'video') : '') + '…</div>' +
        '<div class="m" id="compress-progress-count">Video ' +
        (state.queueDone + 1) + ' of ' + state.queueTotal + ' · ' +
        Math.round((state.progress || 0) * 100) + '%</div>' +
        '<div class="learn-progress"><div class="learn-progress-fill" ' +
        'id="compress-progress-fill" style="width:' +
        Math.round((state.progress || 0) * 100) + '%"></div></div>' +
        '<div class="m">Keep Ksri open while this runs. Cancelling leaves every ' +
        'original untouched; copies already finished stay listed below.</div></div>' +
        '<button class="btn-outline" style="width:100%" ' +
        (state.cancelRequested ? 'disabled ' : '') +
        'onclick="cancelCompression()">' +
        (state.cancelRequested ? 'Cancelling…' : 'Cancel compression') + '</button>';
    }
    body += compressResultsHtml(state);
    body += shown.length
      ? cleanupListHtml('compressor', shown, function (item) {
          var r = state.results[item.id];
          if (r && r.status === 'done') {
            return 'compressed → ' + formatFileSize(r.size) +
              (r.movedOriginal ? ' · original in Delete folder' : '');
          }
          if (state.compressing && item.id === state.currentId) return 'compressing…';
          return compressEstimateText(item, preset);
        })
      : '<div class="learn-entry"><div class="t">No videos found.</div></div>';
    if (!state.compressing && selected.length) {
      body += '<div class="dup-footer"><button class="btn-primary" ' +
        'onclick="startCompression()">' + ic('video') + ' Compress ' +
        selected.length + ' selected at ' + preset.label + '</button></div>';
    }
    if (!state.compressing) {
      body += '<button class="btn-outline" style="width:100%" ' +
        'onclick="loadCompressor()">Refresh list</button>';
    }
  }
  return head + '<div class="learn-body">' + body + '</div>';
}

/* ----- Downloads cleanup ----- */
function downloadsToolState() {
  var state = dupClean.tools.downloads;
  if (!state.filter) state.filter = '90';
  if (!state.typeFilter) state.typeFilter = 'all';
  return state;
}
function loadDownloads() {
  var plugin = getMediaCleanerPlugin();
  var state = downloadsToolState();
  if (!plugin || !plugin.listDownloads) {
    state.phase = 'error'; state.error = 'Not available in this build.';
    renderDupCleaner(); return;
  }
  state.phase = 'loading';
  renderDupCleaner();
  plugin.listDownloads().then(function (res) {
    if (!dupClean) return;
    state.folder = (res && res.folder) || 'Download';
    state.supported = !res || res.supported !== false;
    if (!res || !res.available) {
      state.phase = 'needsAccess';
      state.items = [];
      if (state.supported) dupClean.allFilesAccess = false;
      renderDupCleaner();
      return;
    }
    dupClean.allFilesAccess = true;
    dupClean.allFilesSupported = true;
    state.items = ((res && res.items) || []).filter(function (item) {
      return item && item.name;
    });
    state.totalCount = res.totalCount || state.items.length;
    state.totalBytes = res.totalBytes || 0;
    state.truncated = !!res.truncated;
    state.skippedDirectories = res.skippedDirectories || 0;
    state.selected = {};
    state.result = null;
    state.moveError = '';
    state.phase = 'ready';
    renderDupCleaner();
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'error';
    state.error = (err && err.message) || 'Could not list your Download folder.';
    renderDupCleaner();
  });
}
function setDownloadAge(ageId) {
  var state = downloadsToolState();
  state.filter = ageId;
  renderDupCleaner();
}
function setDownloadType(typeId) {
  var state = downloadsToolState();
  state.typeFilter = typeId;
  renderDupCleaner();
}
function showMoreDownloads() {
  var state = downloadsToolState();
  state.showLimit += 300;
  renderDupCleaner();
}
function moveDownloadsSelected() {
  var plugin = getMediaCleanerPlugin();
  var state = downloadsToolState();
  if (!plugin || !plugin.moveDownloadsToDeleteFolder ||
      state.phase === 'working') return;
  var selected = cleanupSelectedItems(state, cleanupShownItems('downloads'));
  if (!selected.length) return;
  var names = selected.map(function (item) { return item.name; });
  state.phase = 'working';
  state.moveError = '';
  renderDupCleaner();
  plugin.moveDownloadsToDeleteFolder({ names: names }).then(function (res) {
    if (!dupClean) return;
    state.result = res || { movedNames: [], failed: [], cancelled: false };
    var movedNames = {};
    (state.result.movedNames || []).forEach(function (name) {
      movedNames[name] = true;
    });
    state.items = state.items.filter(function (item) {
      return !movedNames[item.name];
    });
    selected.forEach(function (item) {
      if (movedNames[item.name]) delete state.selected[cleanupKey(item)];
    });
    state.totalCount = Math.max(0, (state.totalCount || 0) -
      (state.result.movedNames || []).length);
    state.phase = 'done';
    renderDupCleaner();
    loadCleanupSummary();
    var moved = (state.result.movedNames || []).length;
    if (moved) {
      toast(moved + ' file' + (moved === 1 ? '' : 's') + ' moved to ' + DUP_DELETE_PATH);
    }
  }).catch(function (err) {
    if (!dupClean) return;
    state.phase = 'ready';
    state.moveError = (err && err.message) || 'The move failed. Nothing was permanently deleted.';
    renderDupCleaner();
  });
}
function downloadRowHtml(item) {
  var state = downloadsToolState();
  var key = cleanupKey(item);
  var selected = !!state.selected[key];
  var type = downloadFileType(item);
  var typeInfo = DOWNLOAD_TYPES.filter(function (t) { return t.id === type; })[0];
  var when = cleanupItemTime(item);
  return '<div class="cleanup-row' + (selected ? ' selected' : '') + '">' +
    '<button class="cleanup-check" aria-label="Select" ' +
    'onclick="toggleCleanupSelect(\'downloads\',\'download\',' + item.id + ')">' +
    (selected ? ic('check') : '') + '</button>' +
    '<div class="cleanup-thumb empty">' + ic(typeInfo ? typeInfo.icon : 'file') + '</div>' +
    '<div class="cleanup-row-text"><div class="t">' + esc(item.name || 'File') + '</div>' +
    '<div class="m">' + esc(formatFileSize(item.size || 0) + ' · ' +
      downloadTypeLabel(type) +
      (when ? ' · ' + new Date(when).toLocaleDateString() : '')) + '</div>' +
    '<div class="m muted">' + esc(item.path || state.folder || 'Download') + '</div>' +
    '</div></div>';
}
function renderDownloadsTool() {
  var state = downloadsToolState();
  var head = cleanupToolHead('Downloads cleanup', 'Clear old files from your Download folder');
  var body = '';
  if (state.phase === 'loading' || state.phase === 'idle') {
    body += '<div class="learn-entry"><div class="t">Listing your Download folder…</div></div>';
  } else if (state.phase === 'needsAccess') {
    body += '<div class="dup-banner"><div class="t">All-files access needed for this tool</div>' +
      '<div class="m">The Download folder holds APKs, PDFs, ZIPs and other files that ' +
      'are not photos or videos. Android\'s one-dialog approval only covers photos ' +
      'and videos, so Ksri cannot list or move these files reliably without ' +
      '<b>All-files access</b>. That is why no list is shown — an empty list would ' +
      'be misleading.' +
      (state.supported === false
        ? '<br>All-files access needs Android 11 or later, so this tool cannot run on this phone.'
        : '<br>Turn it on once in Android Settings; you can turn it off anytime. ' +
          'Ksri only ever looks inside the Download folder with this tool.') +
      '</div>' +
      (state.supported === false ? ''
        : '<button class="btn-primary" onclick="enableAutomaticDupMoves()">' +
          'Enable All-files access</button>') +
      '<button class="btn-outline" style="width:100%" onclick="loadDownloads()">' +
      'Check again</button></div>';
  } else if (state.phase === 'working') {
    body += '<div class="learn-entry"><div class="t">Moving files to ' +
      esc(DUP_DELETE_PATH) + '…</div></div>';
  } else if (state.phase === 'error') {
    body += '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(state.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="loadDownloads()">Try again</button>';
  } else {
    var shown = cleanupShownItems('downloads');
    var age = SCREENSHOT_AGES.filter(function (a) { return a.id === state.filter; })[0];
    var ageFiltered = filterDownloads(state.items, age ? age.days : 90, 'all');
    var typeTotals = downloadTypeTotals(ageFiltered);
    var selected = cleanupSelectedItems(state, shown);
    if (state.phase === 'done' && state.result) {
      var movedCount = (state.result.movedNames || []).length;
      var failed = state.result.failed || [];
      var reasons = [];
      failed.forEach(function (f) {
        if (f.reason && reasons.indexOf(f.reason) === -1) reasons.push(f.reason);
      });
      body += '<div class="learn-entry"><div class="t">' +
        (movedCount
          ? movedCount + ' file' + (movedCount === 1 ? '' : 's') +
            ' moved to ' + esc(DUP_DELETE_PATH) + '.'
          : 'Nothing was moved.') + '</div>' +
        (failed.length
          ? '<div class="m">' + failed.length + ' could not be moved' +
            (reasons.length ? ' — ' + esc(reasons.join(' ')) : '') + '</div>'
          : '') +
        '<div class="m">Photos and videos moved there appear in <b>KsriDelete ' +
        'review</b>. Other files (APKs, PDFs, ZIPs…) are in the <b>' +
        esc(DUP_DELETE_PATH) + '</b> folder in your Files app — review or ' +
        'permanently delete them from there. Nothing was permanently deleted.</div></div>';
    }
    if (state.moveError) {
      body += '<div class="dup-banner"><div class="t">Move problem</div>' +
        '<div class="m">' + esc(state.moveError) + '</div></div>';
    }
    body += '<div class="dup-move-mode automatic"><div class="t">' +
      'All-files access is on</div><div class="m">Selected files move straight ' +
      'into <b>' + esc(DUP_DELETE_PATH) + '</b> with no approval dialog. Only ' +
      'files directly inside the ' + esc(state.folder || 'Download') +
      ' folder are listed — subfolders are skipped, never entered.</div></div>' +
      '<div class="learn-entry"><div class="t">' + shown.length + ' file' +
      (shown.length === 1 ? '' : 's') + ' · ' +
      formatFileSize(shown.reduce(function (s, i) { return s + (i.size || 0); }, 0)) +
      '</div>' +
      '<div class="m">Download folder total: ' + (state.totalCount || 0) +
      ' files · ' + formatFileSize(state.totalBytes || 0) + ', largest first.' +
      (typeTotals.length
        ? '<br>' + typeTotals.map(function (t) {
            return esc(downloadTypeLabel(t.type)) + ': ' + t.count + ' · ' +
              formatFileSize(t.bytes);
          }).join(' · ')
        : '') +
      (state.skippedDirectories
        ? '<br>' + state.skippedDirectories + ' subfolder' +
          (state.skippedDirectories === 1 ? '' : 's') + ' skipped (not listed).'
        : '') +
      (state.truncated
        ? '<br>Only the largest files are listed; the totals above cover everything.'
        : '') +
      '<br>Selected files move to <b>' + esc(DUP_DELETE_PATH) + '</b> for review — ' +
      'nothing is permanently deleted. Photos/videos then show in KsriDelete ' +
      'review; other files are reviewed in the Files app at that folder.</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Age</span>' +
      SCREENSHOT_AGES.map(function (a) {
        return '<button class="chip' + (a.id === state.filter ? ' active' : '') +
          '" onclick="setDownloadAge(\'' + a.id + '\')">' +
          a.label.replace('screenshots', 'files') + '</button>';
      }).join('') + '</div>' +
      '<div class="dup-sensitivity"><span class="muted small">Type</span>' +
      '<button class="chip' + (state.typeFilter === 'all' ? ' active' : '') +
      '" onclick="setDownloadType(\'all\')">All files</button>' +
      typeTotals.map(function (t) {
        return '<button class="chip' + (state.typeFilter === t.type ? ' active' : '') +
          '" onclick="setDownloadType(\'' + t.type + '\')">' +
          esc(downloadTypeLabel(t.type)) + ' (' + t.count + ')</button>';
      }).join('') + '</div>' +
      (shown.length ? cleanupSelectBarHtml('downloads', shown) : '') +
      '</div>' +
      (shown.length
        ? shown.slice(0, state.showLimit).map(downloadRowHtml).join('') +
          (shown.length > state.showLimit
            ? '<button class="btn-outline" style="width:100%" ' +
              'onclick="showMoreDownloads()">Show more (' +
              (shown.length - state.showLimit) + ' more)</button>'
            : '')
        : '<div class="learn-entry"><div class="t">No files match this age and type.</div></div>');
    if (selected.length) {
      body += '<div class="dup-footer"><button class="btn-primary" ' +
        'onclick="moveDownloadsSelected()">' + ic('trash') + ' Move ' +
        selected.length + ' file' + (selected.length === 1 ? '' : 's') +
        ' (' + formatFileSize(cleanupSelectedBytes(state, shown)) +
        ') to Delete folder</button></div>';
    }
    body += '<button class="btn-outline" style="width:100%" ' +
      'onclick="loadDownloads()">Refresh list</button>';
  }
  return head + '<div class="learn-body">' + body + '</div>';
}
/* ===== end VIDEO COMPRESSOR + DOWNLOADS CLEANUP tools ===== */

/* ----- Monthly cleanup reminder -----
   Local notification only (no FCM, no server): the Capacitor
   local-notifications plugin repeats it about every 30 days.
   The body stays generic on purpose — a summary baked in at
   schedule time would be stale/wrong a month later, and a
   background hash scan is not worth the battery. Tapping opens
   the cleanup hub (extra.kind = 'cleanup'). */
var CLEANUP_REMINDER_ID = 730001;
function cleanupReminderStored() {
  try { return localStorage.getItem('ksri_cleanup_reminder') === '1'; }
  catch (e) { return false; }
}
function cleanupReminderHtml() {
  var plugin = notifPlugin();
  var on = !!(dupClean && dupClean.reminderOn);
  return '<div class="dup-move-mode' + (on ? ' automatic' : '') + '">' +
    '<div class="t">Monthly cleanup reminder: ' + (on ? 'on' : 'off') + '</div>' +
    '<div class="m">' + (plugin
      ? 'About once a month Ksri reminds you to review duplicates, screenshots and the Delete folder. ' +
        'It is a local notification on this phone only — nothing is scanned or sent anywhere, ' +
        'and battery optimisation may delay it a little.'
      : 'Reminders need the installed Android app.') +
    (dupClean && dupClean.reminderError
      ? '<br><b>' + esc(dupClean.reminderError) + '</b>' : '') + '</div>' +
    (plugin
      ? '<button class="btn-outline" onclick="toggleCleanupReminder()">' +
        (on ? 'Turn off monthly reminder' : 'Turn on monthly reminder') + '</button>'
      : '') + '</div>';
}
function toggleCleanupReminder() {
  var plugin = notifPlugin();
  if (!plugin || !dupClean) return;
  if (dupClean.reminderOn) {
    var cancel = plugin.cancel
      ? plugin.cancel({ notifications: [{ id: CLEANUP_REMINDER_ID }] })
      : Promise.resolve();
    Promise.resolve(cancel).then(function () {
      try { localStorage.removeItem('ksri_cleanup_reminder'); } catch (e) { /* ignore */ }
      if (dupClean) {
        dupClean.reminderOn = false;
        dupClean.reminderError = '';
        renderDupCleaner();
      }
      toast('Monthly cleanup reminder off');
    }).catch(function () {
      if (!dupClean) return;
      dupClean.reminderError = 'Could not cancel the reminder — please try again.';
      renderDupCleaner();
    });
    return;
  }
  registerNotifTapListener();
  var check = plugin.checkPermissions
    ? plugin.checkPermissions() : Promise.resolve({ display: 'prompt' });
  Promise.resolve(check).then(function (res) {
    if (res && res.display === 'granted') return res;
    return plugin.requestPermissions();
  }).then(function (res) {
    if (!res || res.display !== 'granted') {
      if (dupClean) {
        dupClean.reminderOn = false;
        dupClean.reminderError = 'Notification permission was not granted, so no reminder was set. ' +
          'Allow notifications for Ksri in Android Settings, then turn this on again.';
        renderDupCleaner();
      }
      return null;
    }
    return plugin.schedule({ notifications: [{
      id: CLEANUP_REMINDER_ID,
      title: 'Time for a photo cleanup',
      body: 'Review duplicates, screenshots and your KsriDelete folder in Ksri.',
      schedule: { every: 'month' },
      isExactNotification: false,
      extra: { kind: 'cleanup' }
    }] });
  }).then(function (scheduled) {
    if (!scheduled) return;
    try { localStorage.setItem('ksri_cleanup_reminder', '1'); } catch (e) { /* ignore */ }
    if (dupClean) {
      dupClean.reminderOn = true;
      dupClean.reminderError = '';
      renderDupCleaner();
    }
    toast('Monthly cleanup reminder on');
  }).catch(function () {
    if (!dupClean) return;
    dupClean.reminderOn = false;
    dupClean.reminderError = 'Could not set the reminder — please try again.';
    renderDupCleaner();
  });
}

function renderDupCleaner() {
  var el = $('dupclean-screen'); if (!el || !dupClean) return;
  if (dupClean.tool === 'hub') { el.innerHTML = renderCleanupHub(); return; }
  if (dupClean.tool === 'delete') { el.innerHTML = renderDeleteTool(); return; }
  if (dupClean.tool === 'blur') { el.innerHTML = renderBlurTool(); return; }
  if (dupClean.tool === 'screenshots') { el.innerHTML = renderScreenshotsTool(); return; }
  if (dupClean.tool === 'biggest') { el.innerHTML = renderBiggestTool(); return; }
  if (dupClean.tool === 'videos') { el.innerHTML = renderVideosTool(); return; }
  if (dupClean.tool === 'chat') { el.innerHTML = renderChatTool(); return; }
  if (dupClean.tool === 'dashboard') { el.innerHTML = renderDashboardTool(); return; }
  if (dupClean.tool === 'burst') { el.innerHTML = renderBurstTool(); return; }
  if (dupClean.tool === 'dark') { el.innerHTML = renderDarkTool(); return; }
  /* compressor + downloads tools */
  if (dupClean.tool === 'compressor') { el.innerHTML = renderCompressorTool(); return; }
  if (dupClean.tool === 'downloads') { el.innerHTML = renderDownloadsTool(); return; }
  var plugin = getMediaCleanerPlugin();
  var head = '<header class="learn-head"><button class="icon-btn" onclick="backToCleanupHub()">' + ic('back') + '</button>' +
    '<div class="learn-head-info"><b>Duplicate images</b><span class="muted small">Keep the best copy, move the rest to a Delete folder</span></div></header>';
  var body = '';
  if (!plugin || !plugin.scanImages) {
    body = '<div class="learn-entry"><div class="t">Only in the installed Android app</div>' +
      '<div class="m">Cleaning duplicate images scans the photos on your phone, so it needs the Ksri Android app — it cannot run in a browser.</div></div>' +
      '<button class="btn-outline" style="width:100%" onclick="closeDupCleaner()">Close</button>';
  } else if (dupClean.phase === 'intro') {
    body = dupPartialBannerHtml() + dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">How it works</div>' +
      '<div class="m">Ksri compares every photo on your phone and groups the ones that are the same or very similar. For each group the best copy (highest resolution, then largest file) stays exactly where it is, and the other copies move to a <b>' + esc(DUP_DELETE_PATH) + '</b> folder.</div>' +
      '<div class="m">Nothing is permanently deleted — review the Delete folder in your gallery app and delete from there when you are happy. ' + dupMoveApprovalText() + '</div>' +
      '</div>' +
      '<button class="btn-primary" onclick="startDupScan()">' + ic('search') + ' Scan my photos</button>';
  } else if (dupClean.phase === 'denied') {
    body = dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">Photo access needed</div>' +
      '<div class="m">Ksri needs permission to see your photos before it can compare them. Nothing is uploaded — the scan happens on this phone.</div>' +
      '<div class="m">If Android no longer shows the permission dialog, allow it in Android Settings → Apps → Ksri → Permissions → Photos, then come back.</div></div>' +
      '<button class="btn-primary" onclick="startDupScan()">Allow photo access &amp; scan</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openDupAppSettings()">Open Android Settings</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeDupCleaner()">Close</button>';
  } else if (dupClean.phase === 'scanning') {
    var pct = dupClean.total ? Math.round(dupClean.scanned / dupClean.total * 100) : 0;
    body = '<div class="learn-entry"><div class="t">Scanning your photos…</div>' +
      '<div class="m" id="dup-scan-count">' + dupClean.scanned + (dupClean.total ? ' of ' + dupClean.total : '') + ' photos compared</div>' +
      '<div class="learn-progress"><div class="learn-progress-fill" id="dup-scan-fill" style="width:' + pct + '%"></div></div></div>' +
      '<button class="btn-outline" style="width:100%" onclick="cancelDupScan()">Cancel scan</button>';
  } else if (dupClean.phase === 'results') {
    var plan = dupClean.plan;
    if (!plan || !plan.groups.length) {
      body = dupPartialBannerHtml() + dupMoveModeHtml() +
        '<div class="learn-entry"><div class="t">No duplicate images found.</div>' +
        '<div class="m">' + dupScanSummaryHtml() + '</div>' +
        dupSensitivityHtml() + '</div>' +
        '<button class="btn-primary" onclick="startDupScan()">Scan again</button>' +
        '<button class="btn-outline" style="width:100%" onclick="closeDupCleaner()">Close</button>';
    } else {
      body = dupPartialBannerHtml() + dupMoveModeHtml() +
        '<div class="learn-entry"><div class="t">' + plan.groups.length + ' duplicate group' + (plan.groups.length === 1 ? '' : 's') +
        ' · ' + plan.duplicateCount + ' duplicate image' + (plan.duplicateCount === 1 ? '' : 's') +
        ' · about ' + formatFileSize(plan.duplicateBytes) + '</div>' +
        '<div class="m">' + dupScanSummaryHtml() +
        ' The best copy of each photo is marked <b>Keep</b> and stays where it is. Copies marked <b>Move</b> go to <b>' + esc(DUP_DELETE_PATH) + '</b> for your review — nothing is permanently deleted. ' + dupMoveApprovalText() + '</div>' +
        dupSensitivityHtml() + '</div>' +
        plan.groups.map(function (g, gi) {
          return '<div class="dup-group"><div class="dup-group-head">Group ' + (gi + 1) + ' — ' +
            (g.duplicates.length + 1) + ' copies · ' + formatFileSize(g.bytes) + ' of duplicates</div>' +
            '<div class="dup-thumbs">' + dupThumbHtml(g.keeper, true) +
            g.duplicates.map(function (img) { return dupThumbHtml(img, false); }).join('') +
            '</div></div>';
        }).join('') +
        '<div class="dup-footer"><button class="btn-primary" onclick="moveDupCleanDuplicates()">' + ic('trash') +
        ' Move ' + plan.duplicateCount + ' duplicate' + (plan.duplicateCount === 1 ? '' : 's') + ' to Delete folder</button></div>';
    }
  } else if (dupClean.phase === 'moving') {
    body = '<div class="learn-entry"><div class="t">Moving duplicates…</div>' +
      '<div class="m">' + (dupClean.allFilesAccess
        ? 'Moving duplicates automatically into ' + esc(DUP_DELETE_PATH) + ' — no approval dialog. Nothing is permanently deleted.'
        : 'Android may ask your approval in a system dialog — approve it to move the duplicates into ' + esc(DUP_DELETE_PATH) + '. Nothing is permanently deleted.') +
      '</div></div>';
  } else if (dupClean.phase === 'done') {
    var res = dupClean.result || { moved: [], failed: [], cancelled: false };
    var movedCount = (res.moved || []).length;
    var failed = res.failed || [];
    var reasons = [];
    failed.forEach(function (f) { if (f.reason && reasons.indexOf(f.reason) === -1) reasons.push(f.reason); });
    body = dupPartialBannerHtml() + dupMoveModeHtml() +
      '<div class="learn-entry"><div class="t">' +
      (res.cancelled && !movedCount ? 'Nothing was moved.' : movedCount + ' duplicate' + (movedCount === 1 ? '' : 's') + ' moved to ' + esc(DUP_DELETE_PATH) + '.') +
      '</div>' +
      (movedCount && res.mode === 'automatic' ? '<div class="m">Moved automatically — no approval dialog was needed.</div>' : '') +
      (res.cancelled ? '<div class="m">You declined the Android approval dialog, so the remaining duplicates stayed where they were.</div>' : '') +
      (failed.length ? '<div class="m">' + failed.length + ' could not be moved' +
        (reasons.length ? ' — ' + esc(reasons.join(' ')) : '') + '</div>' : '') +
      (movedCount ? '<div class="m">Review them in <b>KsriDelete review</b> here in Ksri, or in your gallery app under ' + esc(DUP_DELETE_PATH) + ', and permanently delete from there to free the space. The best copy of each photo is untouched.</div>' : '') +
      '</div>' +
      '<button class="btn-primary" onclick="startDupScan()">Scan again</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeDupCleaner()">Close</button>';
  } else { /* error */
    body = '<div class="learn-entry"><div class="t">Something went wrong</div>' +
      '<div class="m">' + esc(dupClean.error || 'Please try again.') + '</div></div>' +
      '<button class="btn-primary" onclick="startDupScan()">Try again</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeDupCleaner()">Close</button>';
  }
  el.innerHTML = head + '<div class="learn-body">' + body + '</div>';
}

/* ---------- CALENDAR + TODO LINKED TO CHATS ---------- */
function fmtDateStr(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function dateStrOff(off) { var d = new Date(); d.setDate(d.getDate() + off); return fmtDateStr(d); }
function eventDateTime(ev) { return new Date(ev.date + 'T' + (ev.time || '09:00') + ':00'); }
function todoDueDateTime(td) { return new Date((td.due || fmtDateStr(new Date())) + 'T09:00:00'); }
function chatOptionsHtml(selectedId) {
  return state.chats.map(function (c) {
    return '<option value="' + c.id + '"' + (c.id === selectedId ? ' selected' : '') + '>' + esc(c.name) + '</option>';
  }).join('');
}
function chatNameOf(id) { var c = getChat(id); return c ? c.name : 'No chat'; }
function updatePlannerBadges() {
  var today = fmtDateStr(new Date());
  var upcoming = state.events.filter(function (e) { return e.date >= today; }).length;
  var open = state.todos.filter(function (t) { return !t.done; }).length;
  var eb = $('nav-events'), tb = $('nav-tasks');
  if (eb) { eb.textContent = upcoming; eb.classList.toggle('hidden', upcoming === 0); }
  if (tb) { tb.textContent = open; tb.classList.toggle('hidden', open === 0); }
}

/* Reminders are always 1 day before the event / due date. One reminder
   entry per event/todo, kept in state.reminders alongside message reminders. */
function createReminderFor(kind, refId, chatId, at, text) {
  removeRemindersFor(kind, refId);
  state.reminders.push({ id: uid(), kind: kind, refId: refId, chatId: chatId, at: at, text: text, fired: false, dismissed: false });
}
function removeRemindersFor(kind, refId) {
  state.reminders = state.reminders.filter(function (r) { return !(r.kind === kind && r.refId === refId); });
}
function syncReminderForEvent(ev) {
  var at = eventDateTime(ev).getTime() - 24 * 3600000;
  createReminderFor('event', ev.id, ev.chatId, at, 'Tomorrow: ' + ev.title + ' with ' + chatNameOf(ev.chatId) + ' at ' + (ev.time || '09:00'));
}
function syncReminderForTodo(td) {
  if (!td.due) { removeRemindersFor('todo', td.id); return; }
  var at = todoDueDateTime(td).getTime() - 24 * 3600000;
  createReminderFor('todo', td.id, td.chatId, at, 'Due tomorrow: ' + td.title + ' (' + chatNameOf(td.chatId) + ')');
}
/* ----- Notes: target date → 1-day-before reminder (same system) ----- */
function noteDateTime(n) { return new Date((n.targetDate || fmtDateStr(new Date())) + 'T' + (n.targetTime || '09:00') + ':00'); }
function fmtTargetDate(n) {
  if (!n.targetDate) return '';
  var d = new Date(n.targetDate + 'T12:00:00');
  return 'Target: ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + (n.targetTime ? ' · ' + n.targetTime : '');
}
function isNoteOverdue(n) { return !n.done && !!n.targetDate && noteDateTime(n).getTime() < Date.now(); }
function syncReminderForNote(n) {
  if (!n.targetDate || n.done) { removeRemindersFor('note', n.id); return; }
  var at = noteDateTime(n).getTime() - 24 * 3600000;
  createReminderFor('note', n.id, 'c-notes', at, 'Tomorrow: ' + n.text);
}
function ensurePlannerReminders() {
  state.events.forEach(function (ev) {
    if (!state.reminders.some(function (r) { return r.kind === 'event' && r.refId === ev.id; })) syncReminderForEvent(ev);
  });
  state.todos.forEach(function (td) {
    if (!td.done && td.due && !state.reminders.some(function (r) { return r.kind === 'todo' && r.refId === td.id; })) syncReminderForTodo(td);
  });
  state.notes.forEach(function (n) {
    if (!n.done && n.targetDate && !state.reminders.some(function (r) { return r.kind === 'note' && r.refId === n.id; })) syncReminderForNote(n);
  });
}

/* ----- Calendar ----- */
function renderCalendar() {
  ensurePlannerReminders();
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  $('cal-month-label').textContent = months[calView.m] + ' ' + calView.y;
  var first = new Date(calView.y, calView.m, 1).getDay();
  var days = new Date(calView.y, calView.m + 1, 0).getDate();
  var today = fmtDateStr(new Date());
  var byDate = {};
  state.events.forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });
  state.notes.forEach(function (n) { if (n.targetDate && !n.done) (byDate[n.targetDate] = byDate[n.targetDate] || []).push({ title: 'Note: ' + n.text }); });
  var html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function (d) { return '<div class="cal-weekday">' + d + '</div>'; }).join('');
  for (var i = 0; i < first; i++) html += '<div class="cal-day empty"></div>';
  for (var d = 1; d <= days; d++) {
    var ds = calView.y + '-' + ('0' + (calView.m + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
    var evs = byDate[ds] || [];
    html += '<div class="cal-day' + (ds === today ? ' today' : '') + (calView.selected === ds ? ' selected' : '') + '" onclick="selectCalDay(\'' + ds + '\')">' +
      '<span>' + d + '</span>' + (evs.length ? '<i class="cal-dot" title="' + evs.length + ' event(s)"></i>' : '') + '</div>';
  }
  $('cal-grid').innerHTML = html;
  var sorted = state.events.slice().sort(function (a, b) { return eventDateTime(a) - eventDateTime(b); });
  var list = calView.selected ? sorted.filter(function (e) { return e.date === calView.selected; }) : sorted.filter(function (e) { return e.date >= today; });
  $('event-list').innerHTML = (calView.selected ? '<p class="muted small" style="padding:4px 14px">Showing events for <b>' + esc(calView.selected) + '</b> · <a href="#" onclick="clearCalDay();return false">Show all upcoming</a></p>' : '') +
    (list.length ? list.map(function (ev) {
      var c = getChat(ev.chatId);
      return '<div class="row"><div class="avatar">' + ic('calendar') + '</div>' +
        '<div class="body"><div class="top"><span class="name">' + esc(ev.title) + '</span><span class="time">' + esc(ev.date) + ' · ' + esc(ev.time || '') + '</span></div>' +
        '<div class="sub">' + ic('chat') + ' ' + esc(chatNameOf(ev.chatId)) + (ev.notes ? ' · ' + esc(ev.notes) : '') + '</div>' +
        '<div class="sub">' + ic('bell') + ' Reminds 1 day before · ' + new Date(eventDateTime(ev).getTime() - 24 * 3600000).toLocaleString() + '</div></div>' +
        '<div class="meta"><button class="btn-link" style="width:auto;margin:0" onclick="openChat(\'' + ev.chatId + '\')">Open chat</button>' +
        '<button class="btn-link" style="width:auto;margin:0" onclick="openEventCreator(\'' + ev.chatId + '\',null,\'' + ev.id + '\')">Edit</button>' +
        '<button class="btn-link" style="width:auto;margin:0;color:var(--danger)" onclick="deleteEvent(\'' + ev.id + '\')">Delete</button></div></div>';
    }).join('') : '<p class="muted center" style="padding:16px">' + (calView.selected ? 'No events on this day. Tap ＋ Add event to add one.' : 'No upcoming events yet. Tap ＋ Add event.') + '</p>');
  renderReminderList();
  updatePlannerBadges();
}
function changeCalMonth(delta) {
  calView.m += delta;
  if (calView.m < 0) { calView.m = 11; calView.y--; }
  if (calView.m > 11) { calView.m = 0; calView.y++; }
  renderCalendar();
}
function goToToday() { var n = new Date(); calView.y = n.getFullYear(); calView.m = n.getMonth(); calView.selected = fmtDateStr(n); renderCalendar(); }
function selectCalDay(ds) { calView.selected = ds; renderCalendar(); }
function clearCalDay() { calView.selected = null; renderCalendar(); }
function openEventCreator(chatId, presetDate, editId) {
  var ev = editId ? state.events.find(function (e) { return e.id === editId; }) : null;
  var selChat = ev ? ev.chatId : (chatId || (state.chats[0] ? state.chats[0].id : ''));
  var dateVal = ev ? ev.date : (presetDate || calView.selected || dateStrOff(1));
  var html = '<h3>' + ic('calendar') + ' ' + (ev ? 'Edit event' : 'Add calendar event') + '</h3>' +
    '<p class="muted small">Linked to a chat — the event shows on the calendar and in that chat\'s menu. <b>' + ic('bell') + ' Reminds 1 day before.</b></p>' +
    (ev ? '<input id="ev-id" type="hidden" value="' + ev.id + '">' : '') +
    '<label>Linked chat</label><select id="ev-chat">' + chatOptionsHtml(selChat) + '</select>' +
    '<label>Event title</label><input id="ev-title" type="text" placeholder="e.g. Sprint review" value="' + (ev ? esc(ev.title) : '') + '">' +
    '<label>Date</label><input id="ev-date" type="date" value="' + dateVal + '">' +
    '<label>Time</label><input id="ev-time" type="time" value="' + (ev ? ev.time : '15:00') + '">' +
    '<label>Notes (optional)</label><input id="ev-notes" type="text" placeholder="e.g. Bring the notes" value="' + (ev ? esc(ev.notes || '') : '') + '">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveEvent()">Save event</button></div>';
  openModal(html);
}
function saveEvent() {
  var title = $('ev-title').value.trim();
  var date = $('ev-date').value;
  var time = $('ev-time').value || '09:00';
  if (!title) { toast('Give the event a title'); return; }
  if (!date) { toast('Pick a date'); return; }
  var idEl = $('ev-id');
  var ev;
  if (idEl) {
    ev = state.events.find(function (e) { return e.id === idEl.value; });
    if (ev) { ev.title = title; ev.date = date; ev.time = time; ev.chatId = $('ev-chat').value; ev.notes = $('ev-notes').value.trim(); }
  } else {
    ev = { id: uid(), chatId: $('ev-chat').value, title: title, date: date, time: time, notes: $('ev-notes').value.trim(), createdAt: Date.now() };
    state.events.push(ev);
  }
  if (ev) syncReminderForEvent(ev);
  save(); closeModal(); renderCalendar();
  requestNotificationPermission();
  toast('📅 Event saved — reminder set for 1 day before');
}
function editEvent(id) { openEventCreator(null, null, id); }
function deleteEvent(id) {
  confirmModal('Delete this event and its 1-day-before reminder?', function () {
    state.events = state.events.filter(function (e) { return e.id !== id; });
    removeRemindersFor('event', id);
    save(); renderCalendar(); toast('Event deleted');
  });
}

/* ----- To-do list ----- */
function renderTodos() {
  ensurePlannerReminders();
  var sel = $('todo-chat-filter');
  var cur = sel.value || todoChatFilter;
  sel.innerHTML = '<option value="all">All chats</option>' + state.chats.map(function (c) {
    return '<option value="' + c.id + '"' + (cur === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
  }).join('');
  var today = fmtDateStr(new Date());
  var list = state.todos.slice().sort(function (a, b) { return (a.due || '9999') < (b.due || '9999') ? -1 : 1; });
  if (todoFilter === 'open') list = list.filter(function (t) { return !t.done; });
  if (todoFilter === 'done') list = list.filter(function (t) { return t.done; });
  if (todoFilter === 'today') list = list.filter(function (t) { return t.due === today && !t.done; });
  if (todoChatFilter !== 'all') list = list.filter(function (t) { return t.chatId === todoChatFilter; });
  $('todo-list').innerHTML = list.length ? list.map(function (td) {
    var overdue = !td.done && td.due && td.due < today;
    var priCls = td.priority === 'High' ? 'pri-high' : td.priority === 'Low' ? 'pri-low' : 'pri-med';
    return '<div class="row"><input type="checkbox" style="width:22px;height:22px;flex-shrink:0" ' + (td.done ? 'checked' : '') + ' onchange="toggleTodo(\'' + td.id + '\')">' +
      '<div class="body"><div class="top"><span class="name" style="' + (td.done ? 'text-decoration:line-through;opacity:.6' : '') + '">' + esc(td.title) + '</span>' +
      '<span class="pri ' + priCls + '">' + esc(td.priority) + '</span></div>' +
      '<div class="sub">' + ic('chat') + ' ' + esc(chatNameOf(td.chatId)) + (td.notes ? ' · ' + esc(td.notes) : '') + '</div>' +
      '<div class="sub">' + (td.due ? ic('calendar') + ' Due ' + esc(td.due) + (overdue ? ' · <b style="color:var(--danger)">Overdue</b>' : '') + ' · ' + ic('bell') + ' Reminds 1 day before' : 'No due date') + '</div></div>' +
      '<div class="meta"><button class="btn-link" style="width:auto;margin:0" onclick="openChat(\'' + td.chatId + '\')">Open chat</button>' +
      '<button class="btn-link" style="width:auto;margin:0" onclick="openTodoCreator(\'' + td.chatId + '\',\'' + td.id + '\')">Edit</button>' +
      '<button class="btn-link" style="width:auto;margin:0;color:var(--danger)" onclick="deleteTodo(\'' + td.id + '\')">Delete</button></div></div>';
  }).join('') : '<p class="muted center" style="padding:20px">No tasks here yet.<br>Tap + Add a task to create one.</p>';
  updatePlannerBadges();
}
function setTodoFilter(f) {
  todoFilter = f;
  document.querySelectorAll('#todo-chips .chip').forEach(function (c) { c.classList.toggle('active', c.dataset.todoFilter === f); });
  renderTodos();
}
function setTodoChatFilter(chatId) { todoChatFilter = chatId; renderTodos(); }
function openTodoCreator(chatId, editId) {
  var td = editId ? state.todos.find(function (t) { return t.id === editId; }) : null;
  var selChat = td ? td.chatId : (chatId || (state.chats[0] ? state.chats[0].id : ''));
  var html = '<h3>' + ic('check-square') + ' ' + (td ? 'Edit task' : 'Add a task') + '</h3>' +
    '<p class="muted small">Linked to a chat — tick it off when done. <b>' + ic('bell') + ' Reminds 1 day before the due date.</b></p>' +
    (td ? '<input id="td-id" type="hidden" value="' + td.id + '">' : '') +
    '<label>Linked chat</label><select id="td-chat">' + chatOptionsHtml(selChat) + '</select>' +
    '<label>Task</label><input id="td-title" type="text" placeholder="e.g. Send the slides" value="' + (td ? esc(td.title) : '') + '">' +
    '<label>Priority</label><select id="td-priority">' + ['High', 'Medium', 'Low'].map(function (p) {
      return '<option' + ((td ? td.priority : 'Medium') === p ? ' selected' : '') + '>' + p + '</option>';
    }).join('') + '</select>' +
    '<label>Due date</label><input id="td-due" type="date" value="' + (td ? td.due : dateStrOff(1)) + '">' +
    '<label>Notes (optional)</label><input id="td-notes" type="text" placeholder="e.g. PDF only" value="' + (td ? esc(td.notes || '') : '') + '">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="saveTodo()">Save task</button></div>';
  openModal(html);
}
function saveTodo() {
  var title = $('td-title').value.trim();
  if (!title) { toast('Write the task first'); return; }
  var idEl = $('td-id');
  var td;
  if (idEl) {
    td = state.todos.find(function (t) { return t.id === idEl.value; });
    if (td) { td.title = title; td.chatId = $('td-chat').value; td.priority = $('td-priority').value; td.due = $('td-due').value; td.notes = $('td-notes').value.trim(); }
  } else {
    td = { id: uid(), chatId: $('td-chat').value, title: title, priority: $('td-priority').value, due: $('td-due').value, notes: $('td-notes').value.trim(), done: false, createdAt: Date.now() };
    state.todos.push(td);
  }
  if (td) syncReminderForTodo(td);
  save(); closeModal(); renderTodos();
  requestNotificationPermission();
  toast('✅ Task saved — reminder set for 1 day before due');
}
function editTodo(id) { openTodoCreator(null, id); }
function toggleTodo(id) {
  var td = state.todos.find(function (t) { return t.id === id; }); if (!td) return;
  td.done = !td.done;
  if (td.done) removeRemindersFor('todo', id); else syncReminderForTodo(td);
  save(); renderTodos();
  toast(td.done ? 'Task done ✅' : 'Task reopened');
}
function deleteTodo(id) {
  confirmModal('Delete this task and its reminder?', function () {
    state.todos = state.todos.filter(function (t) { return t.id !== id; });
    removeRemindersFor('todo', id);
    save(); renderTodos(); toast('Task deleted');
  });
}

/* ----- Reminders: 1 day before, in-app banner + Notification API ----- */
function renderReminderList() {
  var el = $('reminder-list'); if (!el) return;
  var now = Date.now();
  var list = state.reminders.filter(function (r) { return (r.kind === 'event' || r.kind === 'todo' || r.kind === 'note') && !r.dismissed; })
    .slice().sort(function (a, b) { return a.at - b.at; });
  el.innerHTML = list.length ? list.map(function (r) {
    var due = r.at <= now;
    var when = due ? (r.fired ? ic('bell') + ' Due — reminder shown' : ic('bell') + ' Due now') : 'in ' + Math.max(1, Math.round((r.at - now) / 3600000)) + 'h';
    return '<div class="settings-row"><div><div class="lbl">' + ic('bell') + ' ' + esc(r.text) + '</div>' +
      '<div class="val">Reminds 1 day before · fires ' + new Date(r.at).toLocaleString() + ' · ' + when + '</div></div>' +
      '<div style="display:flex;gap:4px"><button class="btn-link" style="width:auto;margin:0" onclick="snoozeReminder(\'' + r.id + '\',60)">Snooze 1h</button>' +
      '<button class="btn-link" style="width:auto;margin:0" onclick="dismissReminder(\'' + r.id + '\')">Dismiss</button></div></div>';
  }).join('') : '<p class="muted small" style="padding:4px 14px">No reminders yet — add an event, a task, or a note with a target date and its reminder appears here, 1 day before.</p>';
}
function requestNotificationPermission() {
  if (!('Notification' in window)) { toast('This browser has no system notifications — Ksri will remind you in-app instead 🔔'); return; }
  if (Notification.permission === 'granted') { toast('Notifications on 🔔 — you\'ll be reminded 1 day before'); return; }
  if (Notification.permission === 'denied') { toast('Notifications are blocked in browser settings — Ksri will remind you in-app instead 🔔'); return; }
  Notification.requestPermission().then(function (p) {
    toast(p === 'granted' ? 'Notifications on 🔔 — you\'ll be reminded 1 day before' : 'No problem — Ksri will remind you in-app instead 🔔');
  });
}
function notifyReminder(r) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Ksri reminder — 1 day before', { body: r.text, tag: r.id });
      return true;
    }
  } catch (e) { /* fall through to in-app banner */ }
  return false;
}
function showReminderBanner(r) {
  activeReminderId = r.id;
  $('reminder-banner-text').textContent = r.text + ' — 1 day before';
  $('reminder-banner').classList.remove('hidden');
}
function hideReminderBanner() { activeReminderId = null; $('reminder-banner').classList.add('hidden'); }
function snoozeReminder(id, mins) {
  var r = state.reminders.find(function (x) { return x.id === id; }); if (!r) { hideReminderBanner(); return; }
  r.at = Date.now() + mins * 60000; r.fired = false; r.dismissed = false;
  save(); hideReminderBanner(); renderReminderList();
  toast('⏰ Snoozed for ' + mins + ' min');
}
function dismissReminder(id) {
  var r = state.reminders.find(function (x) { return x.id === id; }); if (!r) { hideReminderBanner(); return; }
  r.dismissed = true; r.fired = true;
  save(); hideReminderBanner(); renderReminderList();
  toast('Reminder dismissed');
}

/* ---------- REMINDERS + SCHEDULED CHECK ---------- */
function checkReminders() {
  ensurePlannerReminders();
  var now = Date.now(), shown = false;
  state.reminders.forEach(function (r) {
    if (!r.fired && !r.dismissed && r.at <= now) {
      r.fired = true;
      notifyReminder(r);
      toast('⏰ Reminder: ' + r.text.slice(0, 60));
      if (!shown) { showReminderBanner(r); shown = true; }
    }
  });
  save();
  renderReminderList();
}
setInterval(function () { checkScheduled(); checkReminders(); }, 20000);

/* ================= REAL MODE (Firebase) =================
   Everything in this section only runs when firebaseReady is true. */
function myUid() { return (window.KsriFirebase && window.KsriFirebase.user) ? window.KsriFirebase.user.uid : null; }
function realAvatarColor(uid) { var h = 0; for (var i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) % 997; return AVATAR_COLORS[h % AVATAR_COLORS.length]; }

/* Firebase init finished (async, from www/firebase.js). Registered at
   load time; firebase.js may already have settled before this file
   ran (placeholder config settles synchronously), so boot also checks
   window.__ksriFirebaseSettled. */
window.addEventListener('ksri-firebase-ready', function (e) {
  firebaseReady = !!(e.detail && e.detail.ready);
  /* Firebase became ready LATE, after the connection-error screen
     already showed: hide the error and decide — a restored session
     re-enters the app, a signed-out user sees sign-in. Guarded to
     the visible error screen (and the app still hidden) so this
     never interferes with the normal boot flow. */
  if (firebaseReady) {
    var be = $('boot-error');
    var app = $('app-screen');
    if (be && !be.classList.contains('hidden') && app && app.classList.contains('hidden') && !realMode) {
      hideBootError();
      if (window.KsriFirebase && window.KsriFirebase.user) afterFirebaseAuth();
      else { $('auth-screen').classList.remove('hidden'); showStep('step-method'); }
    }
  }
});

/* A restored session can arrive AFTER boot decided (Auth restores
   async, and the connection-error screen can show first): if a user
   appears while we are still on the sign-in screen, enter the app
   instead of leaving a signed-in user staring at sign-in. Guarded to
   the auth screen so a token refresh can never re-enter the app after
   logout, and afterFirebaseAuth() dedupes rapid calls. */
window.addEventListener('ksri-firebase-auth', function (e) {
  if (!e || !e.detail || !e.detail.uid) return;
  firebaseReady = true;
  var app = $('app-screen');
  if (app && app.classList.contains('hidden') && !realMode) afterFirebaseAuth();
});

/* Double-entry guard: the auth event and the sign-in flow can both
   try to enter within milliseconds of each other (restored session +
   profile lookup racing). The second attempt is dropped while the
   first is still awaiting the profile — the flag clears as soon as
   the first enter completes, so a later legitimate sign-in is never
   blocked. */
var authEnterInFlight = false;

function isFileApp() {
  /* The installed Android/Windows app loads from a file:// URL; the web
     preview and browsers use https:. Used by the screen-share support
     check (Android WebView has no getDisplayMedia). Use
     location.protocol when present, fall back to the href (some test
     stubs only set href). */
  if (window.location.protocol) return window.location.protocol === 'file:';
  return (window.location.href || '').indexOf('file:') === 0;
}
function openModeInfo() {
  var html = '<h3>' + ic('wifi') + ' Connection</h3>' +
    '<p>You are connected to Ksri: messages are stored in Cloud Firestore and reach other signed-in phones live.</p>' +
    '<p class="muted small">Signed in as <b>' + esc(state.user ? state.user.value : '') + '</b> · ' +
    'Chats sync live · Works offline and syncs later · Only chat participants can read a chat (see firestore.rules).</p>' +
    '<p class="muted small">Messages are secured in transit and stored in Firebase — they are not end-to-end encrypted. Keyword replies and dictionary translation run on this device. Voice and video calls are real (WebRTC).</p>';
  html += '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
  openModal(html);
}

/* ---------- Sign in with Google (Gmail), no password ----------
   Two paths, one result (a Firebase user → enterAfterSignIn):
   - WEB / PREVIEW: Firebase popup with the Google account picker.
   - INSTALLED APP (file://): popups cannot complete, so the native
     Google account picker (@capacitor-firebase/authentication) runs
     instead and its ID token is bridged into the JS SDK with
     signInWithCredential — the same onAuthStateChanged flow then
     applies. New Google users go through profile setup (name
     prefilled from the Google account); returning users go straight
     into chats. Google sign-in needs Firebase + internet: if Firebase
     has not initialised, the button says so instead of failing silently. */
function signInWithGoogleFlow() {
  var err = $('id-error');
  if (err) err.classList.add('hidden');
  /* No Firebase, no Google sign-in: say so plainly in the error
     line instead of failing silently. */
  if (!firebaseReady || !window.KsriFirebase) {
    var m0 = 'Couldn\'t reach Ksri — check your connection and try again.';
    if (err) { err.textContent = m0; err.classList.remove('hidden'); }
    toastError(m0);
    return;
  }
  pendingMethod = 'google';
  if (isNativeApp()) {
    /* Native Google sign-in via the Capacitor plugin. The plugin is
       only in builds made after it was added to package.json — an
       older APK has no such plugin, so say so instead of crashing. */
    var plugin = getCapacitorPlugin('FirebaseAuthentication');
    if (!plugin || !plugin.signInWithGoogle) {
      var msg = 'Google sign-in is not set up in this build yet — install the newest APK from GitHub and try again.';
      if (err) { err.textContent = msg; err.classList.remove('hidden'); }
      toastError(msg);
      return;
    }
    try {
      plugin.signInWithGoogle().then(function (result) {
        var idToken = result && result.credential && result.credential.idToken;
        if (!idToken) {
          var m = 'Google sign-in did not return an ID token. Try again.';
          if (err) { err.textContent = m; err.classList.remove('hidden'); }
          toastError(m);
          return;
        }
        return window.KsriFirebase.signInWithGoogleCredential(idToken);
      }).then(function (user) {
        if (!user) return; /* error branch above already reported */
        if (user.email) pendingValue = user.email;
        enterAfterSignIn();
      }).catch(function (e) {
        /* The native picker reports a user cancel as an error — say
           "cancelled" instead of a scary failure. */
        var raw = String((e && e.message) || '') + ' ' + String((e && e.code) || '');
        var text = /cancel/i.test(raw) ? 'Google sign-in was cancelled.' : window.KsriFirebase.friendlyAuthError(e);
        if (err) { err.textContent = text; err.classList.remove('hidden'); }
        toastError(text);
      });
    } catch (e) {
      var t2 = window.KsriFirebase.friendlyAuthError(e);
      if (err) { err.textContent = t2; err.classList.remove('hidden'); }
      toastError(t2);
    }
    return;
  }
  /* Web: popup with the Google account picker. */
  try {
    window.KsriFirebase.signInWithGoogle().then(function (user) {
      if (user && user.email) pendingValue = user.email;
      enterAfterSignIn();
    }).catch(function (e) {
      var text = window.KsriFirebase.friendlyAuthError(e);
      if (err) { err.textContent = text; err.classList.remove('hidden'); }
      toastError(text);
    });
  } catch (e) {
    var t3 = window.KsriFirebase.friendlyAuthError(e);
    if (err) { err.textContent = t3; err.classList.remove('hidden'); }
    toastError(t3);
  }
}


/* ---------- SHARE TO KSRI (Android share target) ---------- */
var pendingShare = null; /* {id,text,subject,files:[{name,type,size,path,dataUrl}]} */
var pendingSharedFiles = []; /* staged in composer for current chat */
var shareListenerWired = false;
var handledShareIds = {}; /* share id -> true, dedupes event + pending poll */
function getShareTargetPlugin() { return getCapacitorPlugin('KsriShareTarget'); }
function setupShareTarget() {
  var p = getShareTargetPlugin(); if (!p) return;
  if (!shareListenerWired && p.addListener) {
    shareListenerWired = true;
    try {
      var r = p.addListener('shareReceived', function (ev) {
        var share = ev && (ev.share || ev);
        if (share) handleIncomingShare(share);
        else checkPendingShare();
      });
      if (r && r.catch) r.catch(function () { shareListenerWired = false; });
    } catch (e) { shareListenerWired = false; }
  }
  checkPendingShare();
}
function checkPendingShare() {
  var p = getShareTargetPlugin(); if (!p || !p.getPendingShare) return Promise.resolve(null);
  return Promise.resolve(p.getPendingShare()).then(function (res) {
    var share = res && (res.share || res);
    if (share && (share.text || share.subject || (share.files && share.files.length))) handleIncomingShare(share);
    return share || null;
  }).catch(function () { return null; });
}
function handleIncomingShare(share) {
  if (!share) return;
  if (share.id && handledShareIds[share.id]) return;
  if (share.id) handledShareIds[share.id] = true;
  pendingShare = {
    id: share.id || null,
    text: share.text || '',
    subject: share.subject || '',
    files: Array.isArray(share.files) ? share.files : []
  };
  if (!state.user) return; /* picker opens from enterApp after session restore */
  openSharePicker();
}
function shareCaptionDefault() {
  if (!pendingShare) return '';
  return [pendingShare.subject, pendingShare.text].filter(Boolean).join('\n');
}
function openSharePicker() {
  if (!pendingShare || !state.user) return;
  var chats = state.chats.filter(function (c) {
    return !c.restored && (!realMode || c.real || c.isNotes);
  });
  var fileLine = pendingShare.files.length
    ? '<p class="muted small">' + pendingShare.files.length + ' file(s): ' + esc(pendingShare.files.map(function (f) { return f.name || 'file'; }).join(', ')) + '</p>' : '';
  openModal('<h3>' + ic('forward') + ' Share to Ksri</h3>' + fileLine +
    '<label>Caption / message</label><input id="share-caption" type="text" value="' + esc(shareCaptionDefault()) + '" placeholder="Add a caption (optional)">' +
    '<div class="micro-label">Send to</div>' +
    (chats.length ? chats.map(function (c) {
      return '<button class="menu-item" onclick="chooseShareChat(\'' + c.id + '\')">' + esc(c.name) + (c.isGroup ? ' · Group' : '') + '</button>';
    }).join('') : '<p class="muted small">No chats yet — start a chat first, then share again.</p>') +
    '<button class="btn-outline" style="width:100%" onclick="cancelPendingShare()">Cancel</button>');
}
function cancelPendingShare() {
  var id = pendingShare && pendingShare.id;
  pendingShare = null; pendingSharedFiles = [];
  closeModal(); renderSharedFilesBar();
  var p = getShareTargetPlugin();
  if (p && p.clearShare && id) { try { var r = p.clearShare({ id: id }); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
  toast('Share cancelled');
}
function chooseShareChat(chatId) {
  var chat = getChat(chatId); if (!chat || !pendingShare) return;
  var caption = ($('share-caption') && $('share-caption').value) || '';
  pendingSharedFiles = pendingShare.files.slice();
  var shareId = pendingShare.id;
  pendingShare = null;
  closeModal();
  openChat(chatId);
  var input = $('msg-input');
  if (input) { input.value = caption; chat.draft = caption; onTypingInput(); input.focus(); }
  renderSharedFilesBar();
  if (!pendingSharedFiles.length) {
    clearNativeShare(shareId);
    toast('Shared text is in the composer — tap Send');
  } else {
    pendingSharedFiles._shareId = shareId;
    toast('Shared file(s) ready — check the caption, then tap Send shared');
  }
}
function clearNativeShare(id) {
  var p = getShareTargetPlugin();
  if (p && p.clearShare && id) { try { var r = p.clearShare({ id: id }); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
}
function renderSharedFilesBar() {
  var bar = $('shared-files-bar'); if (!bar) return;
  if (!pendingSharedFiles.length) { bar.innerHTML = ''; bar.classList.add('hidden'); return; }
  bar.innerHTML = '<span>' + ic('attach') + ' ' + pendingSharedFiles.length + ' shared file(s): ' +
    esc(pendingSharedFiles.map(function (f) { return f.name || 'file'; }).join(', ')) + '</span>' +
    '<button class="btn-primary" style="width:auto;margin:0;padding:6px 12px" onclick="sendPendingSharedFiles()">Send shared</button>' +
    '<button onclick="cancelPendingShare()" title="Cancel share">✕</button>';
  bar.classList.remove('hidden');
}
function sharedFileToFile(f) {
  if (f && f.dataUrl) {
    return fetch(f.dataUrl).then(function (r) { return r.blob(); }).then(function (blob) {
      return new File([blob], f.name || 'shared-file', { type: f.type || blob.type || '' });
    });
  }
  var path = f && (f.path || f.uri || f.url);
  if (!path) return Promise.reject(new Error('Shared file is missing.'));
  var url = path;
  try {
    if (window.Capacitor && window.Capacitor.convertFileSrc && /^(file:|\/)/.test(path)) url = window.Capacitor.convertFileSrc(path);
  } catch (e) {}
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error('Could not read the shared file.');
    return r.blob();
  }).then(function (blob) {
    return new File([blob], f.name || 'shared-file', { type: f.type || blob.type || '' });
  });
}
function sendOneSharedFile(chat, file, caption) {
  var name = file.name || 'shared-file';
  var kind = fileKindFor(name, file.type);
  if (file.size > FILE_MAX_BYTES) { toastError(name + ' is over 500 MB — too large to send.'); return Promise.resolve(false); }
  var meta = { fileName: name, fileSize: file.size, fileType: file.type || '', fileKind: kind };
  if (kind === 'image') {
    return new Promise(function (resolve) {
      readFileAsDataURL(file, function (dataUrl) {
        if (!dataUrl) { toastError('Could not read ' + name); resolve(false); return; }
        compressImageDataUrl(dataUrl, function (small) {
          if (estimateDataUrlBytes(small) > PHOTO_MAX_BYTES) { toastError(name + ' is still too large after compression.'); resolve(false); return; }
          sendPhoto(chat, small, false, caption);
          resolve(true);
        });
      });
    });
  }
  if (fitsInline(file.size)) {
    return new Promise(function (resolve) {
      readFileAsDataURL(file, function (dataUrl) {
        if (!dataUrl || estimateDataUrlBytes(dataUrl) > PHOTO_MAX_BYTES) {
          if (caption) sendCaptionText(chat, caption);
          sendBigFile(chat, meta, file); resolve(true); return;
        }
        sendFileMessage(chat, meta, dataUrl, null, null, false, caption);
        resolve(true);
      });
    });
  }
  if (caption) sendCaptionText(chat, caption);
  sendBigFile(chat, meta, file);
  return Promise.resolve(true);
}
function sendCaptionText(chat, caption) {
  if (chat.real && firebaseReady && window.KsriFirebase) {
    window.KsriFirebase.sendChatMessage(chat.id, caption, {}).catch(function (e) { toastError('Could not send caption: ' + plainError(e)); });
  } else {
    pushMessage(chat, msg('me', caption, 0, { ticks: 1 }));
  }
}
function sendPendingSharedFiles() {
  var chat = getChat(currentChatId); if (!chat || !pendingSharedFiles.length) return Promise.resolve(false);
  if (restoredChatGuard(chat)) return Promise.resolve(false);
  var files = pendingSharedFiles.slice();
  var shareId = pendingSharedFiles._shareId;
  var caption = ($('msg-input') && $('msg-input').value.trim()) || '';
  pendingSharedFiles = []; renderSharedFilesBar();
  var input = $('msg-input'); if (input) input.value = '';
  clearChatDraft(chat); onTypingInput();
  var chain = Promise.resolve(true);
  files.forEach(function (f, i) {
    chain = chain.then(function () {
      return sharedFileToFile(f).then(function (file) {
        return sendOneSharedFile(chat, file, i === 0 ? caption : '');
      }).catch(function (e) {
        toastError('Could not send ' + (f.name || 'shared file') + ': ' + plainError(e));
        return false;
      });
    });
  });
  return chain.then(function () {
    clearNativeShare(shareId);
    save(); renderMessages(); renderChats();
    return true;
  });
}

/* ---------- REAL CHATS: Firestore -> local chat model ---------- */
function receiptMapMillis(map) {
  var out = {};
  if (!map || typeof map !== 'object') return out;
  Object.keys(map).forEach(function (uid) { out[uid] = presenceMillis(map[uid]) || map[uid] || 0; });
  return out;
}
function mapRealMessage(d) {
  var me = myUid();
  var t = (d.createdAt && d.createdAt.toMillis) ? d.createdAt.toMillis() : (d.createdAt || Date.now());
  var senderName = d.senderId === me ? 'me' : (realUserCache[d.senderId] ? (realUserCache[d.senderId].displayName || 'Ksri user') : '…');
  var m = {
    id: d._id, from: senderName, senderId: d.senderId,
    text: d.deleted ? '' : (d.text || ''), time: t, type: d.type || 'text',
    ticks: d.status === 'read' ? 2 : 1, status: d.status || 'sent',
    deliveredBy: receiptMapMillis(d.deliveredBy), readBy: receiptMapMillis(d.readBy),
    starred: false, reactions: {},
    edited: !!d.edited, deleted: !!d.deleted, replyTo: d.replyTo || null,
    dataUrl: d.dataUrl || null, poll: d.poll || null,
    fileName: d.fileName || null, fileSize: d.fileSize || 0,
    fileType: d.fileType || '', fileKind: d.fileKind || null,
    fileUrl: d.fileUrl || null, voiceSecs: d.voiceSecs || null,
    p2pTransferId: d.p2pTransferId || null, p2pStatus: d.p2pStatus || null,
    p2pGroupId: d.p2pGroupId || null,
    viewOnce: !!d.viewOnce, viewOnceState: d.viewOnceState || null,
    liveLocationUid: d.liveLocationUid || null, liveLocationUntil: d.liveLocationUntil || 0
  };
  if (d.reactions) Object.keys(d.reactions).forEach(function (k) { if (d.reactions[k]) m.reactions[k] = true; });
  if (d.deletedFor && d.deletedFor.indexOf(me) !== -1) m._hiddenForMe = true;
  return m;
}
/* ---------- LIVE PROFILE SYNC ----------
   Profile names must sync automatically: when someone renames
   themselves, every phone showing them must update without reopening
   the chat or restarting. The old code did one getUserProfile per uid
   and cached it in realUserCache forever, so a rename never arrived.
   One onSnapshot per uid fixes it — Firestore pushes the new profile
   the moment it changes. */
function subscribeToProfile(uid) {
  if (!uid || profileUnsubs[uid] || !window.KsriFirebase || !window.KsriFirebase.listenToUserProfile) return;
  profileUnsubs[uid] = window.KsriFirebase.listenToUserProfile(uid, function (p, err) {
    if (err) {
      /* A transient listener error used to kill that person's sync
         for the whole session: the dead unsubscriber stayed stored,
         so subscribeToProfile never re-subscribed and the one-time
         fallback was skipped too — the name stayed generic forever.
         Drop the dead subscription so the next render retries. */
      try { profileUnsubs[uid](); } catch (e) { /* ignore */ }
      delete profileUnsubs[uid];
      return;
    }
    profileSeen[uid] = true;
    if (!p) return; /* no profile doc yet — the listener fires again if one is created */
    applyProfileUpdate(uid, p);
  });
}
function applyProfileUpdate(uid, p) {
  realUserCache[uid] = p;
  var name = p.displayName || p.phone || p.email || 'Ksri user';
  state.chats.forEach(function (c) {
    if (!c.real) return;
    if (!c.isGroup && c.otherUid === uid) {
      c.name = name;
      c.color = p.avatarColor || c.color;
      /* The photo arrives through the same live listener as the name
         — privacy-checked, so a 'Nobody' photo never lands here. */
      c.photo = canSeePhoto(uid, p) ? p.avatarPhoto : null;
    }
    c.messages.forEach(function (m) { if (m.senderId === uid) m.from = name; });
  });
  /* A rename / colour change also renames that person's statuses,
     and a visibility change can hide them outright. */
  state.statuses.forEach(function (s) {
    if (s.real && s.userId === uid && !s.mine) {
      s.user = name;
      s.color = p.avatarColor || s.color;
    }
  });
  refreshRealStatuses();
  renderStatus();
  if (currentChatId) {
    var cc = getChat(currentChatId);
    if (cc && !cc.isGroup && cc.otherUid === uid) {
      var n0 = $('chat-name'); if (n0) n0.textContent = name;
      setAvatarEl($('chat-avatar'), cc.color, name, cc.photo);
      updateChatStatus(cc);
    }
    renderMessages();
  }
  renderChats();
  refreshOpenProfileView(uid);
}
/* If the Contact/Group info modal is open for a chat this profile
   belongs to, re-render it so a rename (or a profile that just
   loaded) shows live — no reopen needed. Guarded by the subscribe
   dedup: re-rendering never re-subscribes, so this cannot loop. */
var openInfoChatId = null; /* chat whose info modal is open, or null */
function refreshOpenProfileView(uid) {
  if (!openInfoChatId) return;
  var c = getChat(openInfoChatId); if (!c) return;
  if ((!c.isGroup && c.otherUid === uid) || (c.isGroup && (c.participants || []).indexOf(uid) !== -1)) openChatInfoFor(openInfoChatId);
}
function unsubscribeStaleProfiles() {
  var keep = {};
  state.chats.forEach(function (c) {
    if (c.real && !c.isGroup && c.otherUid) keep[c.otherUid] = true;
    if (c.real && c.isGroup) (c.participants || []).forEach(function (u) { keep[u] = true; });
  });
  Object.keys(profileUnsubs).forEach(function (uid) {
    if (!keep[uid]) { try { profileUnsubs[uid](); } catch (e) { /* ignore */ } delete profileUnsubs[uid]; }
  });
}
function upsertRealChat(doc) {
  var me = myUid(); if (!me) return null;
  var tomb = deletedChatTombstone(doc._id);
  if (tomb) {
    var updatedMs = presenceMillis(doc.updatedAt);
    var isNewer = !!(doc.lastMessageId && tomb.lastMessageId && doc.lastMessageId !== tomb.lastMessageId && doc.lastMessageBy && doc.lastMessageBy !== me && updatedMs > tomb.deletedAt);
    if (!isNewer) {
      state.chats = state.chats.filter(function (c) { return c.id !== doc._id; });
      return null;
    }
    state.deletedChats = state.deletedChats.filter(function (d) { return d.id !== doc._id; });
  }
  var others = (doc.participants || []).filter(function (u) { return u !== me; });
  var otherUid = others[0] || null;
  var chat = getChat(doc._id);
  if (!chat) {
    chat = {
      id: doc._id, name: doc.name || 'Ksri user', color: realAvatarColor(doc._id),
      folder: doc.type === 'group' ? 'groups' : 'personal',
      pinned: false, muted: false, archived: false, locked: false,
      online: false, typing: false, unread: 0, disappearing: 'off',
      wallpaper: 'default', members: null, admin: null, messages: [],
      real: true, participants: doc.participants || [], isGroup: doc.type === 'group'
    };
    state.chats.unshift(chat);
  }
  chat.real = true;
  chat.participants = doc.participants || [];
  chat.isGroup = doc.type === 'group';
  chat.admin = doc.admin || (doc.participants || [])[0] || null;
  chat.folder = chat.isGroup ? 'groups' : 'personal';
  if (chat.isGroup) chat.name = doc.name || 'Group';
  var typingMap = doc.typing || {};
  chat.typing = others.some(function (u) { return typingMap[u]; });
  if (doc.lastMessageId) chat.lastMessageId = doc.lastMessageId;
  /* Lightweight preview so the list shows the last message before the
     message listener for that chat has loaded. */
  if (doc.lastMessage && !chat.messages.length) {
    var t = (doc.updatedAt && doc.updatedAt.toMillis) ? doc.updatedAt.toMillis() : Date.now();
    chat.messages = [{ id: 'preview', from: 'other', text: doc.lastMessage, time: t, type: 'text', ticks: 2, starred: false, reactions: {} }];
  }
  /* Resolve the other person's name/avatar — live, not one-time.
     subscribeToProfile fires immediately with the current profile
     (so the name appears) and again on every change (so a rename
     syncs automatically). The getUserProfile fetch below is only a
     fallback for an adapter without the live listener. */
  if (!chat.isGroup && otherUid) {
    chat.otherUid = otherUid;
    var cached = realUserCache[otherUid];
    if (cached) {
      chat.name = cached.displayName || cached.phone || cached.email || 'Ksri user';
      chat.color = cached.avatarColor || chat.color;
      chat.photo = canSeePhoto(otherUid, cached) ? cached.avatarPhoto : null;
    }
    subscribeToProfile(otherUid);
    if (!profileUnsubs[otherUid] && !cached && window.KsriFirebase.getUserProfile) {
      window.KsriFirebase.getUserProfile(otherUid).then(function (p) {
        if (!p) return;
        realUserCache[otherUid] = p;
        chat.name = p.displayName || p.phone || p.email || 'Ksri user';
        chat.color = p.avatarColor || chat.color;
        chat.photo = canSeePhoto(otherUid, p) ? p.avatarPhoto : null;
        if (currentChatId === chat.id) {
          $('chat-name').textContent = chat.name;
          setAvatarEl($('chat-avatar'), chat.color, chat.name, chat.photo);
        }
        renderChats();
        refreshOpenProfileView(otherUid);
      }).catch(function () { /* name stays generic — best effort */ });
    }
  }
  /* Groups: subscribe to every member's profile too, so the member
     list in Group info and the sender name on a group notification
     show live profile names, never a raw uid. */
  if (chat.isGroup) others.forEach(function (u) { subscribeToProfile(u); });
  return chat;
}
/* ---------- NOTIFICATIONS: messages + incoming calls ----------
   Local notifications only — @capacitor/local-notifications on the
   installed app, the browser Notification API on the web. There is
   NO push when the app is fully closed: that needs a sender
   (Cloud Functions on the Blaze plan), which the user declined, so
   nothing here wakes a swiped-away app. While the app is alive
   (foreground or backgrounded) the Firestore listeners keep firing
   and these notifications fire with them.
   Permission is asked on FIRST USE only — never at boot, never
   again after a denial (then it is in-app toasts, and Settings says
   where to turn it back on). */
var notifiedCallIds = {}; /* callId -> true (a ringing call notifies once) */
function notifMessagesOn() {
  if (!state.settings) return true;
  if (typeof state.settings.notifMessages !== 'undefined') return state.settings.notifMessages !== false;
  return state.settings.notifications !== false; /* legacy master */
}
function notifCallsOn() {
  if (!state.settings) return true;
  if (typeof state.settings.notifCalls !== 'undefined') return state.settings.notifCalls !== false;
  return state.settings.notifications !== false; /* legacy master */
}
/* Any notifications on — the permission gate (asked on entering the
   app) uses this: the system permission is one switch, so it is
   asked when either kind is on. */
function notificationsOn() { return notifMessagesOn() || notifCallsOn(); }
function notifPlugin() { return getCapacitorPlugin('LocalNotifications'); }
function isAppHidden() { try { return !!(typeof document !== 'undefined' && document.hidden); } catch (e) { return false; } }
function markNotifDenied() {
  if (!state.settings) state.settings = {};
  state.settings.notifPermDenied = true;
  try { save(); } catch (e) { /* ignore */ }
}
/* Ask for the notification permission when the app OPENS (foreground),
   not on first delivery. The system dialog cannot appear while the
   app is backgrounded, so a first call/message arriving in the
   background used to fail the request and mark notifications denied
   forever — after that no call or message notification ever appeared
   on screen, even though the app was listening. Asking here means
   the permission is already decided by the time a background call
   arrives. Native plugin only: on the web the lazy prompt stays. */
function requestNotifPermissionOnEnter() {
  registerNotifTapListener();
  if (!notificationsOn() && !cleanupReminderStored()) return;
  if (!notifPlugin()) return;
  ensureNotifPermission(function () { /* granted or not — decided in the foreground */ });
}
/* cb(true) = system notifications may be shown; cb(false) = fall
   back to an in-app toast. Never re-asks after a denial — the flag
   is only cleared when the user flips the Notifications toggle back
   on in Settings. (The proactive prompt on entering the app lives in
   requestNotifPermissionOnEnter above; this function itself only
   runs when a notification is about to be delivered.) */
function ensureNotifPermission(cb) {
  if (!notificationsOn()) { cb(false); return; }
  if (state.settings && state.settings.notifPermDenied) { cb(false); return; }
  var plugin = notifPlugin();
  if (plugin) {
    var done = false;
    var finish = function (ok) { if (!done) { done = true; cb(ok); } };
    try {
      var check = plugin.checkPermissions ? plugin.checkPermissions() : Promise.resolve({ display: 'prompt' });
      Promise.resolve(check).then(function (res) {
        if (res && res.display === 'granted') { finish(true); return; }
        if (res && res.display === 'denied') { markNotifDenied(); finish(false); return; }
        Promise.resolve(plugin.requestPermissions()).then(function (r2) {
          if (r2 && r2.display === 'granted') finish(true);
          else { markNotifDenied(); finish(false); }
        }, function () { markNotifDenied(); finish(false); });
      }, function () { markNotifDenied(); finish(false); });
    } catch (e) { finish(false); }
    return;
  }
  if (typeof Notification !== 'undefined' && typeof window !== 'undefined' && 'Notification' in window) {
    try {
      if (Notification.permission === 'granted') { cb(true); return; }
      if (Notification.permission === 'denied') { markNotifDenied(); cb(false); return; }
      var p = Notification.requestPermission();
      if (p && p.then) p.then(function (res) { if (res === 'granted') cb(true); else { markNotifDenied(); cb(false); } }, function () { markNotifDenied(); cb(false); });
      else cb(Notification.permission === 'granted');
    } catch (e) { cb(false); }
    return;
  }
  cb(false); /* no system notifications here — in-app only */
}
/* Show one notification: native local notification when the plugin
   is there, browser Notification on the web, an in-app toast when
   neither is available or permission was denied. extra.chatId opens
   that chat on tap; a call notification just brings the app forward
   (the incoming prompt is already on screen if still ringing). */
function deliverNotification(title, body, tag, extra, onDelivered) {
  ensureNotifPermission(function (ok) {
    if (!ok) { toast('💬 ' + title + ': ' + String(body).slice(0, 80)); return; }
    var plugin = notifPlugin();
    if (plugin) {
      registerNotifTapListener();
      var id = nextNotifId++;
      try {
        var r = plugin.schedule({ notifications: [{ id: id, title: title, body: body, extra: extra || {} }] });
        if (r && r.catch) r.catch(function () { /* tray unavailable */ });
        if (onDelivered) onDelivered(id, null);
      } catch (e) { /* ignore */ }
      return;
    }
    try {
      var n = new Notification(title, { body: body, tag: tag });
      n.onclick = function () {
        try { if (window.focus) window.focus(); } catch (e) { /* ignore */ }
        try { n.close(); } catch (e2) { /* ignore */ }
        if (extra && extra.chatId && state.user) openChat(extra.chatId);
      };
      if (onDelivered) onDelivered(null, n);
    } catch (e) { toast('💬 ' + title + ': ' + String(body).slice(0, 80)); }
  });
}
function registerNotifTapListener() {
  if (notifTapListenerOn) return;
  var plugin = notifPlugin(); if (!plugin || !plugin.addListener) return;
  notifTapListenerOn = true;
  try {
    plugin.addListener('localNotificationActionPerformed', function (e) {
      var x = e && e.notification && e.notification.extra;
      if (x && x.kind === 'cleanup' && state.user) openPhotoCleanup();
      else if (x && x.chatId && state.user) openChat(x.chatId);
    });
  } catch (e) { notifTapListenerOn = false; }
}
/* A new message in a chat the user is NOT looking at. */
function notifyMessage(chat, senderName, snippet) {
  if (!chat || !notifMessagesOn()) return;
  var text = String(snippet || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!text) text = 'New message';
  var title, body;
  if (chat.isGroup) { title = chat.name || 'Group'; body = senderName + ': ' + text; }
  else { title = senderName || chat.name || 'Ksri'; body = text; }
  deliverNotification(title, body, 'msg-' + chat.id, { kind: 'message', chatId: chat.id });
}
/* An incoming call while the app is backgrounded — the foreground
   prompt + ringtone already cover the foreground case. Deduped per
   call: showIncomingRealCall re-renders when the caller's profile
   loads, and that must not notify twice. */
function notifyIncomingCall(callId, title, body) {
  if (!notifCallsOn()) return;
  if (callId) {
    if (notifiedCallIds[callId]) return;
    notifiedCallIds[callId] = true;
  }
  deliverNotification(title, body, 'call-' + (callId || Date.now()), { kind: 'call' }, function (id, webNotif) {
    if (callId) incomingCallNotifIds[callId] = { id: id, webNotif: webNotif };
  });
}
/* callId -> { id, webNotif } for the tray row notifyIncomingCall
   posted, so it can be withdrawn when the call stops ringing. */
var incomingCallNotifIds = {};
/* The call stopped ringing (caller hung up, timed out, declined,
   answered): withdraw its tray notification instead of leaving an
   "Incoming call" row sitting there like a live call — part of
   the phantom-notification report of 2026-12-16. */
function withdrawIncomingCallNotification(callId) {
  if (!callId) return;
  var rec = incomingCallNotifIds[callId];
  delete incomingCallNotifIds[callId];
  if (!rec) return;
  if (rec.webNotif) { try { rec.webNotif.close(); } catch (e) { /* ignore */ } }
  if (rec.id != null) {
    var plugin = notifPlugin();
    if (plugin && plugin.cancel) {
      try {
        var r = plugin.cancel({ notifications: [{ id: rec.id }] });
        if (r && r.catch) r.catch(function () { /* already gone */ });
      } catch (e) { /* ignore */ }
    }
  }
}
/* Called for every chat doc in the chat-list snapshot. A message
   from someone else, in a chat the user is not looking at, that
   this session has not seen before, gets a notification. The first
   snapshot after boot is the baseline — everything in it is old. */
function maybeNotifyChatMessage(doc) {
  if (!doc || !doc._id || !doc.lastMessageId) return;
  if (doc.lastMessageBy === myUid()) return;
  var prev = lastSeenChatMsg[doc._id];
  lastSeenChatMsg[doc._id] = doc.lastMessageId;
  if (!chatMsgBaselineDone) return;
  if (prev === doc.lastMessageId) return;
  if (currentChatId === doc._id) return;
  var chat = getChat(doc._id); if (!chat || deletedChatTombstone(doc._id) || isChatMuted(chat)) return;
  if (!notifMessagesOn()) return;
  /* Resolve the sender's name from the live profile cache; fall
     back to the chat name for a DM (that IS the peer's name). */
  var senderUid = doc.lastMessageBy;
  if (senderUid && !realUserCache[senderUid]) subscribeToProfile(senderUid);
  var senderName = (senderUid && realUserCache[senderUid] && realUserCache[senderUid].displayName) ||
    (chat.isGroup ? groupPeerName(senderUid) : (chat.name || 'Ksri'));
  notifyMessage(chat, senderName, doc.lastMessage || '');
}
function startRealChats() {
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.user) return;
  stopRealChats();
  realChatsUnsub = window.KsriFirebase.listenToMyChats(function (docs, err) {
    if (err) { toastError('Could not load real chats: ' + plainError(err)); return; }
    var ids = {};
    docs.forEach(function (d) { ids[d._id] = true; upsertRealChat(d); maybeNotifyChatMessage(d); });
    /* First snapshot is the baseline (see maybeNotifyChatMessage):
       everything in it arrived before this session. */
    chatMsgBaselineDone = true;
    /* Drop real chats that no longer exist remotely. The local
       Notes to Self space stays in state. */
    state.chats = state.chats.filter(function (c) { return !c.real || ids[c.id]; });
    unsubscribeStaleProfiles();
    save();
    renderChats();
    /* A new DM changes whose statuses we listen to. */
    startRealStatuses();
    if (currentChatId) { var cc = getChat(currentChatId); if (cc) renderMessages(); }
  });
}
function stopRealChats() {
  if (realChatsUnsub) { try { realChatsUnsub(); } catch (e) { /* ignore */ } realChatsUnsub = null; }
  /* Profile listeners stop too (logout calls this) — otherwise the
     stale unsubscribers would block re-subscribing after sign-in. */
  Object.keys(profileUnsubs).forEach(function (uid) { try { profileUnsubs[uid](); } catch (e) { /* ignore */ } });
  profileUnsubs = {};
}
/* ---------- REAL STATUSES (synced, 24h) ----------
   Status used to be local-only. In real mode a live listener on
   the `statuses` collection (my own + every real DM contact's)
   merges remote statuses into state.statuses, so a new status
   appears on the other phone without reopening. Local entries
   (offline mode) are untouched; real entries are rebuilt from each
   snapshot, so a deleted or expired status disappears. The uid set
   is re-derived whenever the chat list changes — a new DM starts
   syncing that person's statuses. */
function realStatusUids() {
  var uids = [];
  if (myUid()) uids.push(myUid());
  state.chats.forEach(function (c) {
    if (c.real && !c.isGroup && c.otherUid && uids.indexOf(c.otherUid) === -1) uids.push(c.otherUid);
  });
  return uids;
}
function startRealStatuses() {
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.user || !window.KsriFirebase.listenToStatuses) return;
  var uids = realStatusUids();
  var key = uids.slice().sort().join(',');
  if (key === realStatusesUidsKey && realStatusesUnsub) return; /* same contacts — keep the live listener */
  stopRealStatuses();
  realStatusesUidsKey = key;
  realStatusesUnsub = window.KsriFirebase.listenToStatuses(uids, function (docs, err) {
    if (err || !docs) return; /* a dead listener must not wipe the list — the next snapshot re-delivers */
    var now = Date.now();
    var viewedById = {};
    state.statuses.forEach(function (s) { if (s.id) viewedById[s.id] = !!s.viewed; });
    var mine = myUid();
    var fresh = docs.filter(function (d) {
      if (!d || !d._id || !d.userId) return false;
      /* Expired on the server too (the rules block expired reads),
         but an offline-cached snapshot can still carry one — drop
         it here so it never flashes back in. */
      if (d.expiresAt && presenceMillis(d.expiresAt) <= now) return false;
      return canSeeStatus(d.userId, realUserCache[d.userId]);
    }).map(function (d) {
      var p = realUserCache[d.userId];
      if (!p) subscribeToProfile(d.userId);
      var chat = null;
      if (d.userId !== mine) {
        chat = state.chats.find(function (c) { return c.real && !c.isGroup && c.otherUid === d.userId; });
      }
      var name = (p && (p.displayName || p.phone || p.email)) || (chat && chat.name) || 'Ksri user';
      return {
        id: d._id, userId: d.userId, user: d.userId === mine ? (state.user ? state.user.name : 'You') : name,
        color: (p && p.avatarColor) || (chat && chat.color) || '#BC6C4A',
        text: d.text || '', image: d.dataUrl || null,
        time: presenceMillis(d.createdAt) || now, viewed: !!viewedById[d._id],
        mine: d.userId === mine, real: true
      };
    });
    /* Keep local (offline) entries; replace the real ones wholesale. */
    state.statuses = state.statuses.filter(function (s) { return !s.real; }).concat(fresh);
    pruneStatuses();
    save();
    renderStatus();
  });
}
function stopRealStatuses() {
  if (realStatusesUnsub) { try { realStatusesUnsub(); } catch (e) { /* ignore */ } realStatusesUnsub = null; }
  realStatusesUidsKey = '';
}
/* A profile change can hide statuses without the statuses listener
   re-firing (e.g. the owner just set Nobody): re-apply the
   visibility rule to the merged list and re-render if any drop. */
function refreshRealStatuses() {
  if (!state.statuses.some(function (s) { return s.real; })) return;
  var before = state.statuses.length;
  state.statuses = state.statuses.filter(function (s) {
    return !s.real || canSeeStatus(s.userId, realUserCache[s.userId]);
  });
  if (state.statuses.length !== before) { save(); renderStatus(); }
}
function startRealMessages(chatId) {
  stopRealMessages();
  realMsgsChatId = chatId;
  /* Start from the newest window: the live listener delivers the
     newest 100, older pages load on scroll. Without this, messages
     accumulated in local state across sessions would all render at
     once and history paging would be pointless. Pending uploads
     are local-only and always kept; a jump target (highlight set)
     keeps its loaded context. */
  var _chat0 = getChat(chatId);
  if (_chat0 && _chat0.real && !histState(chatId).highlightId) {
    /* Keep only local pending uploads until the listener delivers
       the newest page; older pages then merge in on scroll. This
       also drops ghost local copies of messages deleted elsewhere. */
    _chat0.messages = (_chat0.messages || []).filter(function (m) { return m.pendingUpload; });
    histState(chatId).hasMoreOlder = false;
  }
  realMsgsUnsub = window.KsriFirebase.listenToMessages(chatId, function (docs, err, meta) {
    if (err) { toast('Could not load messages'); return; }
    var chat = getChat(chatId); if (!chat) return;
    var hs = histState(chatId);
    if (meta && typeof meta.hasMoreOlder === 'boolean' && !hs.loadingOlder) {
      /* Only widen/narrow the flag from the live newest page when no
         older/context page has already proven more history exists. */
      if (meta.hasMoreOlder) hs.hasMoreOlder = true;
      else if ((chat.messages || []).length <= docs.length) hs.hasMoreOlder = false;
    }
    mergeChatMessages(chat, docs.map(mapRealMessage));
    if (window.KsriFirebase.markChatDelivered) window.KsriFirebase.markChatDelivered(chatId);
    if (currentChatId === chatId && state.settings.readReceipts !== false && window.KsriFirebase.markChatRead) window.KsriFirebase.markChatRead(chatId);
    /* A direct transfer in progress stamps its live % back onto the
       fresh message objects (the snapshot rebuilds them, dropping
       the local progress flags). */
    stampAllP2pProgress(chat);
    /* Auto-save new incoming attachments to the phone (installed
       app only; quiet, deduped — see autoSaveNewAttachments). */
    autoSaveNewAttachments(chat);
    /* Resolve sender names for incoming messages — live, not one-time:
       subscribe to every sender (cached or not), so a renamed sender's
       name updates in this chat automatically. */
    var senders = {};
    chat.messages.forEach(function (m) { if (m.senderId && m.senderId !== myUid()) senders[m.senderId] = true; });
    Object.keys(senders).forEach(function (uid) { subscribeToProfile(uid); });
    if (currentChatId === chatId) renderMessages();
    if (floatChatId === chatId) renderFloatMessages();
    renderChats();
  });
  /* Live locations in this chat ride alongside its messages: the
     same open/close lifecycle, so the map bubble moves while the
     chat is open and stops listening when it closes. */
  startLiveLocationsListener(chatId);
}
function stopRealMessages() {
  if (realMsgsUnsub) { try { realMsgsUnsub(); } catch (e) { /* ignore */ } realMsgsUnsub = null; }
  realMsgsChatId = null;
  stopLiveLocationsListener();
}

/* ---------- LIVE LOCATION SHARING ----------
   Share your live position in a real 1:1 or group chat for 15 min,
   1 hr or 8 hrs. One Firestore doc per (chat + user) in
   `liveLocations` (see firebase.js) carries the latest position;
   everyone with the chat open listens to that collection, so the
   map in the message bubble moves as the sender moves. No paid
   maps: the bubble shows a free static-map image from
   staticmap.openstreetmap.de (no key), with a plain "tap to open"
   fallback if the image fails; tapping opens OpenStreetMap in the
   system browser. Sharing stops on: Stop, expiry, or logout. */
var LIVE_LOCATION_DURATIONS = [
  [15 * 60000, '15 minutes'],
  [60 * 60000, '1 hour'],
  [8 * 3600000, '8 hours']
];
var LIVE_LOCATION_WRITE_MS = 10000;   /* at most one position write per 10 s */
var LIVE_LOCATION_MIN_MOVE_M = 25;    /* …or sooner after moving 25 m */
var LIVE_LOCATION_PRUNE_MS = 30000;   /* re-check expired shares this often */
var LOCATION_DENIED_MESSAGE = 'Location permission is off — allow location for Ksri in Settings → Apps → Ksri → Permissions → Location, then try again.';
var liveLocationActive = null;        /* { chatId, expiresAt, lastWrite, lastLat, lastLng, watchId, expiryTimer } */
var liveLocationsUnsub = null;        /* listener for the open chat */
var liveLocationsByUid = {};          /* uid -> latest live location in the open chat */
var liveLocationPruneTimer = null;
function liveLocationStaticMapUrl(lat, lng) {
  var la = Number(lat).toFixed(5), lo = Number(lng).toFixed(5);
  return 'https://staticmap.openstreetmap.de/staticmap.php?center=' + la + ',' + lo + '&zoom=15&size=320x180&maptype=mapnik&markers=' + la + ',' + lo + ',red-pushpin';
}
function liveLocationOsmUrl(lat, lng) {
  var la = Number(lat).toFixed(5), lo = Number(lng).toFixed(5);
  return 'https://www.openstreetmap.org/?mlat=' + la + '&mlon=' + lo + '#map=15/' + la + '/' + lo;
}
function liveLocationDistanceM(lat1, lng1, lat2, lng2) {
  var r = 6371000, p = Math.PI / 180;
  var dLat = (lat2 - lat1) * p, dLng = (lng2 - lng1) * p;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * r * Math.asin(Math.sqrt(a));
}
function isLiveLocationActive(chatId) {
  return !!(liveLocationActive && liveLocationActive.chatId === chatId && liveLocationActive.expiresAt > Date.now());
}
function liveLocationDurationLabel(durationMs) {
  var d = LIVE_LOCATION_DURATIONS.find(function (x) { return x[0] === durationMs; });
  return d ? d[1] : Math.round(durationMs / 60000) + ' minutes';
}
function openLiveLocationPicker(chatId) {
  var chat = getChat(chatId); if (!chat) return;
  if (!chat.real || !firebaseReady || !window.KsriFirebase || !window.KsriFirebase.startLiveLocation) {
    toast('Live location needs a real chat — sign in to share it live.');
    return;
  }
  if (isLiveLocationActive(chatId)) {
    openModal('<h3>' + ic('pin') + ' Sharing live location</h3><p class="muted small">Sharing in ' + esc(chat.name) + ' until ' + nowTime(liveLocationActive.expiresAt) + '.</p>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Keep sharing</button>' +
      '<button class="btn-primary" onclick="closeModal();stopLiveLocation()">Stop sharing</button></div>');
    return;
  }
  var html = '<h3>' + ic('pin') + ' Share live location</h3><p class="muted small">Your live position shows in ' + esc(chat.name) + ' until the time you pick. Stop it anytime from the message.</p>' +
    LIVE_LOCATION_DURATIONS.map(function (d) {
      return '<button class="menu-item" onclick="closeModal();requestLiveLocation(\'' + chatId + '\',' + d[0] + ')">' + ic('clock') + ' ' + d[1] + '</button>';
    }).join('') + '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
  openModal(html);
}
function requestLiveLocation(chatId, durationMs) {
  var chat = getChat(chatId); if (!chat) return;
  if (!chat.real || !firebaseReady || !window.KsriFirebase || !window.KsriFirebase.startLiveLocation) {
    toast('Live location needs a real chat — sign in to share it live.');
    return;
  }
  var plugin = getGeolocationPlugin();
  if (plugin && plugin.getCurrentPosition) {
    /* Native path: check the permission first so a denial toasts the
       exact fix instead of failing silently. */
    var ensurePerm = (plugin.checkPermissions ? plugin.checkPermissions() : Promise.resolve({ location: 'prompt' })).then(function (st) {
      if (st && (st.location === 'granted' || st.coarseLocation === 'granted')) return true;
      if (!plugin.requestPermissions) return false;
      return plugin.requestPermissions().then(function (st2) {
        return !!(st2 && (st2.location === 'granted' || st2.coarseLocation === 'granted'));
      });
    }).catch(function () { return false; });
    ensurePerm.then(function (ok) {
      if (!ok) { toast(LOCATION_DENIED_MESSAGE); return; }
      plugin.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }).then(function (pos) {
        beginLiveLocation(chatId, pos, durationMs);
      }).catch(function (err) {
        if (err && /denied|permission/i.test(err.message || '')) toast(LOCATION_DENIED_MESSAGE);
        else toast('Could not get your location — check GPS is on and try again.');
      });
    });
    return;
  }
  if (!navigator.geolocation) { toast('Location is not available on this device.'); return; }
  /* Web fallback: getCurrentPosition is the prompt. A denial toasts
     the exact fix instead of failing silently. */
  navigator.geolocation.getCurrentPosition(function (pos) {
    beginLiveLocation(chatId, pos, durationMs);
  }, function (err) {
    if (err && err.code === 1) toast(LOCATION_DENIED_MESSAGE);
    else toast('Could not get your location — check GPS is on and try again.');
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
}
function beginLiveLocation(chatId, pos, durationMs) {
  var chat = getChat(chatId); if (!chat) return;
  if (!pos || !pos.coords || typeof pos.coords.latitude !== 'number' || typeof pos.coords.longitude !== 'number') {
    toast('Could not get your location — check GPS is on and try again.');
    return;
  }
  /* A share already running in another chat stops first — one live
     share at a time, so a stale watch cannot keep writing. */
  if (liveLocationActive) stopLiveLocation(true);
  var expiresAt = Date.now() + durationMs;
  var coords = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy || null };
  window.KsriFirebase.startLiveLocation(chatId, coords, durationMs).then(function (res) {
    if (res && res.expiresAt) expiresAt = res.expiresAt;
    liveLocationActive = {
      chatId: chatId, expiresAt: expiresAt,
      lastWrite: Date.now(), lastLat: coords.lat, lastLng: coords.lng,
      watchId: null, expiryTimer: null
    };
    /* The chat message is the bubble: type 'live-location' carries
       who is sharing and until when; the map itself comes from the
       liveLocations listener, so it moves as the sender moves. */
    window.KsriFirebase.sendChatMessage(chatId, '📍 Live location', {
      type: 'live-location', liveLocationUid: myUid(), liveLocationUntil: expiresAt
    }).catch(function () { /* best effort — the location doc is the share */ });
    /* Keep the position fresh: watchPosition fires on movement; the
       handler throttles writes to ~10 s (or 25 m sooner). The plugin
       returns a promise of a watch id; the web fallback returns the
       id directly. */
    var geoPlugin = getGeolocationPlugin();
    if (geoPlugin && geoPlugin.watchPosition) {
      liveLocationActive.usePlugin = true;
      try {
        geoPlugin.watchPosition({ enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }, onLiveLocationPosition).then(function (id) {
          if (liveLocationActive) liveLocationActive.watchId = id;
        }).catch(function () { /* watch unavailable — the first position still stands */ });
      } catch (e) { /* watch unavailable — the first position still stands */ }
    } else if (navigator.geolocation && navigator.geolocation.watchPosition) {
      try {
        liveLocationActive.watchId = navigator.geolocation.watchPosition(onLiveLocationPosition, function () { /* a later fix retries */ }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
      } catch (e) { /* watch unavailable — the first position still stands */ }
    }
    liveLocationActive.expiryTimer = setTimeout(function () { stopLiveLocation(false, true); }, Math.max(0, expiresAt - Date.now()));
    if (currentChatId === chatId) renderMessages();
    toast('Sharing live location for ' + liveLocationDurationLabel(durationMs));
  }).catch(function (e) {
    toastError('Could not share live location: ' + plainError(e));
  });
}
function onLiveLocationPosition(pos) {
  if (!liveLocationActive || !pos || !pos.coords) return;
  if (Date.now() >= liveLocationActive.expiresAt) { stopLiveLocation(false, true); return; }
  var lat = pos.coords.latitude, lng = pos.coords.longitude;
  var moved = liveLocationDistanceM(liveLocationActive.lastLat, liveLocationActive.lastLng, lat, lng);
  var due = Date.now() - liveLocationActive.lastWrite >= LIVE_LOCATION_WRITE_MS;
  if (!due && moved < LIVE_LOCATION_MIN_MOVE_M) return;
  liveLocationActive.lastWrite = Date.now();
  liveLocationActive.lastLat = lat; liveLocationActive.lastLng = lng;
  if (window.KsriFirebase && window.KsriFirebase.updateLiveLocation) {
    window.KsriFirebase.updateLiveLocation(liveLocationActive.chatId, { lat: lat, lng: lng, accuracy: pos.coords.accuracy || null }).catch(function () { /* best effort */ });
  }
}
function stopLiveLocation(silent, expired) {
  if (!liveLocationActive) return;
  var share = liveLocationActive;
  liveLocationActive = null;
  if (share.watchId !== null && share.watchId !== undefined) {
    if (share.usePlugin) {
      var geoPlugin = getGeolocationPlugin();
      if (geoPlugin && geoPlugin.clearWatch) {
        try { var r = geoPlugin.clearWatch({ id: share.watchId }); if (r && r.catch) r.catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
      }
    } else if (navigator.geolocation && navigator.geolocation.clearWatch) {
      try { navigator.geolocation.clearWatch(share.watchId); } catch (e) { /* ignore */ }
    }
  }
  if (share.expiryTimer) { try { clearTimeout(share.expiryTimer); } catch (e) { /* ignore */ } }
  if (window.KsriFirebase && window.KsriFirebase.stopLiveLocation) {
    window.KsriFirebase.stopLiveLocation(share.chatId).catch(function () { /* best effort */ });
  }
  if (!silent) toast(expired ? 'Live location sharing ended.' : 'Stopped sharing live location.');
  if (currentChatId === share.chatId) renderMessages();
}
function startLiveLocationsListener(chatId) {
  stopLiveLocationsListener();
  if (!firebaseReady || !window.KsriFirebase || !window.KsriFirebase.listenToLiveLocations) return;
  try {
    liveLocationsUnsub = window.KsriFirebase.listenToLiveLocations(chatId, function (docs, err) {
      if (err || !docs) return; /* stale map stays — a retry comes with the next snapshot */
      liveLocationsByUid = {};
      docs.forEach(function (d) {
        /* Never read past expiresAt: an expired doc is an ended
           share, even if the sender's phone died before deleting it. */
        if (d && d.userId && d.expiresAt > Date.now()) liveLocationsByUid[d.userId] = d;
      });
      if (currentChatId === chatId) renderMessages();
    });
    /* A sender whose phone died leaves a doc that only expires by
       the clock — prune it on a timer so its bubble ends on time. */
    liveLocationPruneTimer = setInterval(function () {
      var changed = false;
      Object.keys(liveLocationsByUid).forEach(function (uid) {
        if (liveLocationsByUid[uid].expiresAt <= Date.now()) { delete liveLocationsByUid[uid]; changed = true; }
      });
      if (changed && currentChatId === chatId) renderMessages();
    }, LIVE_LOCATION_PRUNE_MS);
  } catch (e) { /* best effort */ }
}
function stopLiveLocationsListener() {
  if (liveLocationPruneTimer) { try { clearInterval(liveLocationPruneTimer); } catch (e) { /* ignore */ } liveLocationPruneTimer = null; }
  if (liveLocationsUnsub) { try { liveLocationsUnsub(); } catch (e) { /* ignore */ } liveLocationsUnsub = null; }
  liveLocationsByUid = {};
}
function liveLocationHtml(chat, m) {
  var uid = m.liveLocationUid || m.senderId;
  var loc = uid ? liveLocationsByUid[uid] : null;
  var until = m.liveLocationUntil || 0;
  var name = m.from === 'me' ? 'You' : esc(m.from);
  var live = !!(loc && loc.expiresAt > Date.now() && until > Date.now());
  if (!live) {
    return '<div class="live-loc live-loc-ended">' + ic('pin') + ' Live location — ' + name +
      '<div class="tiny muted">Live location ended' + (until ? ' · was live until ' + nowTime(until) : '') + '</div></div>';
  }
  var mapUrl = liveLocationStaticMapUrl(loc.lat, loc.lng);
  var osmUrl = liveLocationOsmUrl(loc.lat, loc.lng);
  var mine = !!(liveLocationActive && liveLocationActive.chatId === chat.id && uid === myUid());
  return '<div class="live-loc">' +
    '<div class="live-loc-head">' + ic('pin') + ' Live location — ' + name + '</div>' +
    '<a href="' + osmUrl + '" onclick="event.stopPropagation();return openExternalLink(this.href,event)">' +
    '<img class="live-loc-map" src="' + mapUrl + '" alt="Map of live location" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'">' +
    '<span class="live-loc-fallback" style="display:none">Live location — tap to open</span></a>' +
    '<div class="live-loc-meta tiny muted">Live until ' + nowTime(until) + '</div>' +
    (mine ? '<button class="btn-link" style="text-align:left;margin:2px 0 0" onclick="event.stopPropagation();stopLiveLocation()">Stop sharing</button>' : '') +
    '</div>';
}

/* ---------- REAL NEW CHAT / GROUP ---------- */
function openRealNewChat() {
  var html = '<h3>New chat</h3><p class="muted small">Find a real Ksri user by their phone number or email. They must have signed up on Ksri already.</p>' +
    '<label>Phone or email</label><input id="real-search-input" type="text" placeholder="+91 98765 43210 or name@example.com">' +
    '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
    '<button class="btn-primary" onclick="searchRealUser()">Search</button></div>' +
    '<div id="real-search-results"></div>' +
    '<button class="menu-item" onclick="closeModal();createGroupFlow()">' + ic('users') + ' New group</button>' +
    '<button class="menu-item" onclick="closeModal();openNotesChat()">' + ic('note') + ' Notes to Self</button>';
  openModal(html);
}
function searchRealUser() {
  var v = ($('real-search-input').value || '').trim();
  /* Stored phones are normalised (+91…), so normalise the search too —
     a bare 10-digit number must find the same user. */
  if (v && v.indexOf('@') === -1) v = normalizePhone(v);
  var box = $('real-search-results');
  if (!v) { box.innerHTML = '<p class="error">Enter a phone number or email.</p>'; return; }
  box.innerHTML = '<p class="muted small">Searching…</p>';
  window.KsriFirebase.findUserByContact(v).then(function (users) {
    if (!users.length) {
      box.innerHTML = '<p class="muted">No Ksri user found for <b>' + esc(v) + '</b>. They need to sign up on Ksri first.</p>';
      return;
    }
    box.innerHTML = users.map(function (u) {
      if (u.uid === myUid()) return '<p class="muted small">That is you 🙂</p>';
      return '<button class="menu-item" onclick="startRealChatWith(\'' + esc(u.uid) + '\',\'' + esc(u.displayName || u.phone || u.email || '').replace(/\'/g, "\\'") + '\')">' + ic('user') + ' ' + esc(u.displayName || u.phone || u.email || '') + ' <span class="muted small">' + esc(u.phone || u.email || '') + '</span></button>';
    }).join('');
  }).catch(function (e) {
    box.innerHTML = '<p class="error">Search failed: ' + esc(plainError(e)) + '</p>';
  });
}
function startRealChatWith(uid, name) {
  window.KsriFirebase.ensureDM(uid).then(function (chatId) {
    var doc = { _id: chatId, participants: [myUid(), uid], type: 'dm', name: '', lastMessage: '', typing: {} };
    var chat = upsertRealChat(doc);
    if (name) chat.name = name;
    save(); closeModal(); renderChats(); openChat(chatId);
  }).catch(function (e) { toastError('Could not start chat: ' + plainError(e)); });
}

/* ---------- REAL BOOT ---------- */
function afterFirebaseAuth() {
  if (window.KsriFirebase && window.KsriFirebase.user) {
    if (authEnterInFlight) return; authEnterInFlight = true;
    realMode = true;
    var fbUser = window.KsriFirebase.user;
    window.KsriFirebase.getUserProfile(fbUser.uid).then(function (p) {
      var hasIdentity = !!(p && (p.displayName || p.phone || p.email));
      if (p && hasIdentity) {
        state.user = {
          name: p.displayName || p.phone || p.email, bio: p.bio || '',
          color: p.avatarColor || '#BC6C4A',
          method: p.phone ? 'phone' : 'email', value: p.phone || p.email || '',
          uid: fbUser.uid, joinedAt: (state.user && state.user.joinedAt) || Date.now()
        };
      } else if (p) {
        /* The doc exists but carries no identity — it was minted by a
           lastSeen/presence touch before profile setup ever ran.
           Fall back to the auth user's own contact so the name is
           real, and repair the doc below instead of living with a
           generic label. */
        state.user = {
          name: fbUser.phoneNumber || fbUser.email || 'Ksri user', bio: p.bio || '',
          color: p.avatarColor || '#BC6C4A',
          method: fbUser.phoneNumber ? 'phone' : 'email', value: fbUser.phoneNumber || fbUser.email || '',
          uid: fbUser.uid, joinedAt: (state.user && state.user.joinedAt) || Date.now()
        };
      } else if (!state.user) {
        state.user = {
          name: fbUser.phoneNumber || fbUser.email || 'Ksri user',
          bio: "Hey there! I'm using Ksri.", color: '#BC6C4A',
          method: fbUser.phoneNumber ? 'phone' : 'email',
          value: fbUser.phoneNumber || fbUser.email || '',
          uid: fbUser.uid, joinedAt: Date.now()
        };
      } else {
        state.user.uid = fbUser.uid;
      }
      /* No profile doc yet for this account (e.g. an older sign-in
         that never saved one, or a fresh install) — or one with no
         identity (see above): write it now from the local profile,
         so OTHER people see this person's name instead of a generic
         label. Without this, a missing doc stays missing forever and
         nobody's phone can sync the name. */
      if ((!p || !hasIdentity) && state.user && window.KsriFirebase.upsertUserProfile) {
        var v = state.user.value || '';
        window.KsriFirebase.upsertUserProfile({
          displayName: state.user.name, bio: state.user.bio, avatarColor: state.user.color,
          avatarPhoto: state.user.photo || null,
          photoVisibility: normalizeVisibility(state.settings.profilePhoto),
          statusVisibility: normalizeVisibility(state.settings.statusVisibility),
          lastSeenVisibility: normalizeVisibility(state.settings.lastSeen),
          phone: v.indexOf('@') === -1 ? v : '',
          email: v.indexOf('@') !== -1 ? v : ''
        }).catch(function () { /* best effort */ });
      }
      save();
      authEnterInFlight = false;
      enterApp();
    }).catch(function () {
      /* Profile lookup failed (e.g. it timed out): the shared fallback
         either enters from the saved local user or shows profile setup
         on a visible screen with a message and a retry — a failed
         lookup must never leave a blank screen. */
      showProfileAfterFailedLookup(fbUser);
    });
  } else {
    /* Real mode configured but no web session yet — before showing
       sign-in, check the NATIVE Google plugin: its session lives
       outside the web SDK, so a Google sign-in reports null here on
       every cold start even though the Google account is still
       signed in. Restoring it silently (below) is what stops the
       "relogin every time" loop for Google users. */
    tryRestoreNativeGoogle().then(function (restored) {
      if (restored) return; /* the auth event enters the app */
      realMode = false;
      $('auth-screen').classList.remove('hidden');
      $('app-screen').classList.add('hidden');
      showStep('step-method');
    });
  }
  checkScheduled(); checkReminders();
}

/* Restore a native Google session on boot: if the Capacitor
   FirebaseAuthentication plugin still holds a signed-in Google
   user, bridge its fresh ID token into the web SDK — the same
   signInWithCredential the sign-in button uses — so the normal
   onAuthStateChanged flow enters the app. Returns true when a
   restore was started; false (never an error shown) when there is
   no plugin, no native user, or the token is stale. */
function tryRestoreNativeGoogle() {
  if (!isNativeApp() || !firebaseReady || !window.KsriFirebase || !window.KsriFirebase.signInWithGoogleCredential) return Promise.resolve(false);
  var plugin = getCapacitorPlugin('FirebaseAuthentication');
  if (!plugin || !plugin.getCurrentUser || !plugin.getIdToken) return Promise.resolve(false);
  return plugin.getCurrentUser().then(function (res) {
    var u = res && res.user;
    if (!u) return false;
    return plugin.getIdToken().then(function (tok) {
      var idToken = tok && tok.token;
      if (!idToken) return false;
      return window.KsriFirebase.signInWithGoogleCredential(idToken).then(function () { return true; });
    });
  }).catch(function () { return false; });
}

/* ---------- BOOT ---------- */
/* How long boot waits for Firebase Auth to restore a saved session
   before deciding which screen to show. Test override only:
   window.KSRI_AUTH_WAIT_MS (the harnesses set it to a few ms). */
function authWaitMs() {
  var v = (typeof window !== 'undefined' && window.KSRI_AUTH_WAIT_MS) || 0;
  return v > 0 ? v : 6000;
}
function showBootLoading() {
  var l = $('boot-loading'); if (l) l.classList.remove('hidden');
  var a = $('auth-screen'); if (a) a.classList.add('hidden');
  var b = $('app-screen'); if (b) b.classList.add('hidden');
}
function hideBootLoading() { var l = $('boot-loading'); if (l) l.classList.add('hidden'); }
function showBootError() {
  /* No Firebase, no demo fallback: a plain connection error with a
     Retry button. Hides boot-loading, auth and app so the error is
     the only thing on screen. */
  hideBootLoading();
  var a = $('auth-screen'); if (a) a.classList.add('hidden');
  var b = $('app-screen'); if (b) b.classList.add('hidden');
  var e = $('boot-error'); if (e) e.classList.remove('hidden');
}
function hideBootError() { var e = $('boot-error'); if (e) e.classList.add('hidden'); }
function retryBoot() {
  /* Retry after the connection-error screen: re-run Firebase init
     (a failed CDN fetch is retried) and let the fresh ready event
     decide — ready shows sign-in (or re-enters a restored session),
     not-ready shows the error again. A 6 s backstop covers an init
     that never settles. */
  hideBootError();
  showBootLoading();
  var done = false;
  var decide = function (ready) {
    if (done) return; done = true;
    if (ready) {
      firebaseReady = true;
      hideBootLoading(); hideBootError();
      if (window.KsriFirebase && window.KsriFirebase.user) afterFirebaseAuth();
      else { $('auth-screen').classList.remove('hidden'); $('app-screen').classList.add('hidden'); showStep('step-method'); }
    } else {
      showBootError();
    }
  };
  var onRetryReady = function (e) {
    if (window.removeEventListener) window.removeEventListener('ksri-firebase-ready', onRetryReady);
    decide(!!(e && e.detail && e.detail.ready));
  };
  window.addEventListener('ksri-firebase-ready', onRetryReady);
  try { if (window.KsriFirebase && window.KsriFirebase.init) window.KsriFirebase.init(); } catch (e) { /* init reports failures through its own settle path */ }
  setTimeout(function () { decide(!!(window.KsriFirebase && window.KsriFirebase.ready)); }, 6000);
}
document.addEventListener('DOMContentLoaded', function () {
  applyTheme(); applyFontSize();
  setupBackButton();
  setupAppStateListener();
  /* Warm up audio on the first tap, so a ringtone can play even
     though browsers block sound until the user has interacted with
     the page. An incoming call arrives with no gesture, so
     startRingtone also tries resume() — this is the first line of
     defence, that is the second. */
  if (document.addEventListener) document.addEventListener('pointerdown', primeAudio, { once: true });
  /* Tap ripple on buttons and rows (see .ripple in styles.css):
     a small expanding circle where the finger landed. Purely
     visual — it changes no handler and no layout. */
  if (document.addEventListener) document.addEventListener('pointerdown', function (e) {
    var t = e.target;
    var b = t && t.closest ? t.closest('.btn-primary,.btn-outline,.btn-danger-outline,.btn-google,.pill-btn,.send-btn,.mic-btn,.call-ctrl,.icon-btn,.chip,.method-btn,.menu-item,.cal-day,.row') : null;
    if (!b || !b.getBoundingClientRect) return;
    var r = b.getBoundingClientRect();
    var d = Math.max(r.width, r.height) * 2.2;
    var s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = d + 'px';
    s.style.left = (e.clientX - r.left - d / 2) + 'px';
    s.style.top = (e.clientY - r.top - d / 2) + 'px';
    b.appendChild(s);
    setTimeout(function () { if (s.remove) s.remove(); }, 650);
  });
  /* Presence: going to the background marks us away; coming back
     marks us online again (the heartbeat covers the rest). The app
     lock rides the same signal: backgrounding starts the 30 s grace
     clock, returning after it re-locks. */
  if (document.addEventListener) document.addEventListener('visibilitychange', function () {
    if (document.hidden) { markPresenceOffline(); appLockWentBackground(); }
    else { startPresenceHeartbeat(); appLockCameForeground(); maybeResumeUpdateInstall(); }
  });
  onTypingInput();
  var booted = false;
  var boot = function () {
    if (booted) return; booted = true;
    hideBootLoading();
    hideBootError();
    /* firebase.js may have settled already (placeholder config settles
       synchronously); otherwise this runs when its ready event fires,
       or after the 4s fallback below (CDN unreachable / unconfigured). */
    if (window.KsriFirebase) firebaseReady = !!window.KsriFirebase.ready;
    if (firebaseReady) {
      afterFirebaseAuth();
      return;
    }
    /* No Firebase, no demo fallback: show the connection error with
       a Retry button instead of fake chats. */
    showBootError();
    checkScheduled(); checkReminders();
  };
  /* Firebase is configured: Auth restores the saved session
     ASYNCHRONOUSLY, so deciding now would show the sign-in screen to
     a returning user and look like an auto log-off. Show "Signing you
     in\u2026" and wait for the first auth-state event (or the timeout)
     before deciding. */
  var waitForAuthThenBoot = function () {
    if (booted) return;
    showBootLoading();
    var settled = false;
    var done = function () { if (!settled) { settled = true; boot(); } };
    /* Only a uid decides: Firebase fires onAuthStateChanged once with
       null while the saved session is still restoring, and deciding
       on that first null showed the sign-in screen to a returning
       user — the "relogin every time" bug. Wait for the restore (or
       the timeout, which covers a genuinely signed-out user). */
    window.addEventListener('ksri-firebase-auth', function onAuth(e) { if (e && e.detail && e.detail.uid) done(); });
    setTimeout(done, authWaitMs());
  };
  if (window.__ksriFirebaseSettled) {
    if (window.KsriFirebase && window.KsriFirebase.ready) waitForAuthThenBoot();
    else boot();
  } else {
    window.addEventListener('ksri-firebase-ready', function onReady(e) {
      firebaseReady = !!(e.detail && e.detail.ready);
      /* The 4s fallback may already have shown the connection-error
         screen — the top-level ready listener handles that late-ready
         case. */
      if (booted) return;
      if (firebaseReady) waitForAuthThenBoot();
      else boot();
    });
    setTimeout(boot, 4000);
  }
});

/* ---------- PUBLISH HANDLERS ON window ---------- */
/* The hosted preview serves this file's inline scripts bundled inside
   a single function scope, so top-level function declarations never
   become window globals — and every button uses an inline onclick
   handler, which resolves functions on window. Each tap then threw
   "<fn> is not defined" and did nothing. Publish every handler
   explicitly so the buttons work however the page is served. In
   plain serving the functions are already globals, so assigning the
   same reference is a harmless no-op. Each half is wrapped in
   try/catch so a failure here can never break the app. */
try {
  var KSRI_HANDLERS = {
    acceptCall: acceptCall,
    acceptGroupCall: acceptGroupCall,
    acceptRealCall: acceptRealCall,
    acceptTransfer: acceptTransfer,
    addMember: addMember,
    addNote: addNote,
    appLockBiometricOn: appLockBiometricOn,
    appLockCameForeground: appLockCameForeground,
    appLockEnabled: appLockEnabled,
    appLockGraceMs: appLockGraceMs,
    appLockIsShowing: appLockIsShowing,
    appLockNeedsUnlock: appLockNeedsUnlock,
    appLockWentBackground: appLockWentBackground,
    armChatStagger: armChatStagger,
    attachFile: attachFile,
    attachPhoto: attachPhoto,
    attachmentOf: attachmentOf,
    autoSaveNewAttachments: autoSaveNewAttachments,
    avatarHtml: avatarHtml,
    biometricAvailable: biometricAvailable,
    buildVideoEditorStory: buildVideoEditorStory,
    cancelReply: cancelReply,
    cancelScheduled: cancelScheduled,
    cancelMyProfile: cancelMyProfile,
    changeCalMonth: changeCalMonth,
    changeNoteCalMonth: changeNoteCalMonth,
    checkUnlockPin: checkUnlockPin,
    checkAppLockPin: checkAppLockPin,
    clearAllData: clearAllData,
    clearAppLockSettings: clearAppLockSettings,
    clearCalDay: clearCalDay,
    clearNoteTargetDate: clearNoteTargetDate,
    closeChat: closeChat,
    confirmAddGroupMembers: confirmAddGroupMembers,
    closeInChatSearch: closeInChatSearch,
    closeModal: closeModal,
    closeStatusViewer: closeStatusViewer,
    classifyIceCandidate: classifyIceCandidate,
    confirmModal: confirmModal,
    copyMessage: copyMessage,
    canSeePhoto: canSeePhoto,
    canSeeStatus: canSeeStatus,
    chooseProfilePhoto: chooseProfilePhoto,
    compressAvatarDataUrl: compressAvatarDataUrl,
    compressImageDataUrl: compressImageDataUrl,
    createBroadcastFlow: createBroadcastFlow,
    createGroupFlow: createGroupFlow,
    cycleAvatarColor: cycleAvatarColor,
    declineCall: declineCall,
    declineGroupCall: declineGroupCall,
    declineRealCall: declineRealCall,
    declineTransfer: declineTransfer,
    deleteChat: deleteChat,
    deleteEvent: deleteEvent,
    deleteMessage: deleteMessage,
    deleteMyStatus: deleteMyStatus,
    deleteNote: deleteNote,
    deleteTodo: deleteTodo,
    dismissIncomingRealCall: dismissIncomingRealCall,
    dismissIncomingGroupCall: dismissIncomingGroupCall,
    dismissReminder: dismissReminder,
    doForward: doForward,
    doTranslate: doTranslate,
    editMessage: editMessage,
    editMyProfile: editMyProfile,
    endCall: endCall,
    endCallFromFloat: endCallFromFloat,
    endGroupCall: endGroupCall,
    endRealCall: endRealCall,
    enterPipFromFloat: enterPipFromFloat,
    estimateDataUrlBytes: estimateDataUrlBytes,
    exportBackup: exportBackup,
    openBackup: openBackup,
    backupDeliver: backupDeliver,
    backupCancelExport: backupCancelExport,
    backupCancelRestore: backupCancelRestore,
    backupCancelUnlock: backupCancelUnlock,
    backupUnlock: backupUnlock,
    confirmBackupRestore: confirmBackupRestore,
    restoredChatGuard: restoredChatGuard,
    exportVideoEditor: exportVideoEditor,
    fileKindFor: fileKindFor,
    fitsInline: fitsInline,
    formatFileSize: formatFileSize,
    finishRegistration: finishRegistration,
    forwardMessage: forwardMessage,
    forgotAppLockPin: forgotAppLockPin,
    fetchMeteredIceServers: fetchMeteredIceServers,
    flipDemoCallCamera: flipDemoCallCamera,
    flipGroupCallCamera: flipGroupCallCamera,
    flipRealCallCamera: flipRealCallCamera,
    floatCall: floatCall,
    gatherIceOnce: gatherIceOnce,
    getCapacitorPlugin: getCapacitorPlugin,
    getNativeBiometricPlugin: getNativeBiometricPlugin,
    getChat: getChat,
    getNativeScreenSharePlugin: getNativeScreenSharePlugin,
    getKeepAlivePlugin: getKeepAlivePlugin,
    getScreenCaptureStream: getScreenCaptureStream,
    getShareSupport: getShareSupport,
    goToToday: goToToday,
    groupOffererFor: groupOffererFor,
    groupPairId: groupPairId,
    groupPeerName: groupPeerName,
    iceServerGroups: iceServerGroups,
    importBackup: importBackup,
    insertEmoji: insertEmoji,
    joinGroupCall: joinGroupCall,
    ksriConfirmYes: ksriConfirmYes,
    linkifyHtml: linkifyHtml,
    lockAllChats: lockAllChats,
    lockAppNow: lockAppNow,
    logout: logout,
    markRead: markRead,
    markUnread: markUnread,
    openMuteOptions: openMuteOptions,
    setChatMute: setChatMute,
    openChatNotifOptions: openChatNotifOptions,
    storeChatNotifOptions: storeChatNotifOptions,
    isChatMuted: isChatMuted,
    markViewOnceViewed: markViewOnceViewed,
    maybeFetchMeteredTurn: maybeFetchMeteredTurn,
    mediaDeniedMessage: mediaDeniedMessage,
    messageHtml: messageHtml,
    meteredTurnConfig: meteredTurnConfig,
    meteredTurnStaticServers: meteredTurnStaticServers,
    nextCompressionQuality: nextCompressionQuality,
    notificationsOn: notificationsOn,
    notifMessagesOn: notifMessagesOn,
    notifCallsOn: notifCallsOn,
    notifyIncomingCall: notifyIncomingCall,
    notifyMessage: notifyMessage,
    onMsgTap: onMsgTap,
    onTypingInput: onTypingInput,
    nativeScreenShareAvailable: nativeScreenShareAvailable,
    openAddGroupMember: openAddGroupMember,
    openAppLockSetup: openAppLockSetup,
    openAppMenu: openAppMenu,
    openBatterySettings: openBatterySettings,
    openChat: openChat,
    openChatInfo: openChatInfo,
    openChatInfoFor: openChatInfoFor,
    openChatMenu: openChatMenu,
    openChatMenuFor: openChatMenuFor,
    openDisappearing: openDisappearing,
    openEventCreator: openEventCreator,
    openExternalLink: openExternalLink,
    openInCallChat: openInCallChat,
    openInChatSearch: openInChatSearch,
    onInChatSearchInput: onInChatSearchInput,
    onMessagesScroll: onMessagesScroll,
    loadOlderMessages: loadOlderMessages,
    jumpToMessage: jumpToMessage,
    openChatMedia: openChatMedia,
    loadMoreChatMedia: loadMoreChatMedia,
    openMessageInfo: openMessageInfo,
    openMediaPreview: openMediaPreview,
    openLiveLocationPicker: openLiveLocationPicker,
    openMessageMenu: openMessageMenu,
    openMyStatus: openMyStatus,
    openStatusComposer: openStatusComposer,
    openNewChat: openNewChat,
    openNoteCreator: openNoteCreator,
    openNotesChat: openNotesChat,
    openNotesPanel: openNotesPanel,
    openPollCreator: openPollCreator,
    openSchedulePicker: openSchedulePicker,
    openScreenShareSettings: openScreenShareSettings,
    openTodoCreator: openTodoCreator,
    openWallpaperPicker: openWallpaperPicker,
    openViewOnce: openViewOnce,
    openVideoEditor: openVideoEditor,
    photoForUid: photoForUid,
    pickProfilePhoto: pickProfilePhoto,
    p2pBlobUrl: p2pBlobUrl,
    p2pSupported: p2pSupported,
    pipAvailable: pipAvailable,
    plainError: plainError,
    previewVideoEditor: previewVideoEditor,
    primeAudio: primeAudio,
    quickSchedule: quickSchedule,
    reactToMessage: reactToMessage,
    realGroupMembers: realGroupMembers,
    remindMessage: remindMessage,
    removeMember: removeMember,
    removeGroupMember: removeGroupMember,
    removeProfilePhoto: removeProfilePhoto,
    renderChats: renderChats,
    renderToday: renderToday,
    renderGroupCallScreen: renderGroupCallScreen,
    renderMessages: renderMessages,
    renderVideoEditor: renderVideoEditor,
    replyToStatus: replyToStatus,
    requestNotificationPermission: requestNotificationPermission,
    requestMedia: requestMedia,
    requestLiveLocation: requestLiveLocation,
    restoreCallFloat: restoreCallFloat,
    retryBoot: retryBoot,
    retryProfileLookup: retryProfileLookup,
    ringtoneOn: ringtoneOn,
    ringtonePattern: ringtonePattern,
    runIceDiagnostics: runIceDiagnostics,
    saveAppLockPin: saveAppLockPin,
    saveEdit: saveEdit,
    saveEvent: saveEvent,
    saveGroup: saveGroup,
    saveMyProfile: saveMyProfile,
    saveMyStatus: saveMyStatus,
    saveNote: saveNote,
    savePoll: savePoll,
    savePrivacy: savePrivacy,
    saveScheduled: saveScheduled,
    saveSharedFile: saveSharedFile,
    saveSharedPhoto: saveSharedPhoto,
    saveTodo: saveTodo,
    safeFileName: safeFileName,
    safeFileUrl: safeFileUrl,
    safeMediaSrc: safeMediaSrc,
    scaledDimensions: scaledDimensions,
    searchRealUser: searchRealUser,
    selectCalDay: selectCalDay,
    selectNoteCalDay: selectNoteCalDay,
    sendBigFile: sendBigFile,
    sendFileMessage: sendFileMessage,
    sendMessage: sendMessage,
    sendVideoEditorExport: sendVideoEditorExport,
    sendMediaPreview: sendMediaPreview,
    sendPhoto: sendPhoto,
    uploadBigFile: uploadBigFile,
    sendSmartReply: sendSmartReply,
    chooseShareChat: chooseShareChat,
    cancelPendingShare: cancelPendingShare,
    sendPendingSharedFiles: sendPendingSharedFiles,
    handleIncomingShare: handleIncomingShare,
    checkPendingShare: checkPendingShare,
    setDisappearing: setDisappearing,
    setAvatarEl: setAvatarEl,
    setFolder: setFolder,
    setLockPin: setLockPin,
    setMyColor: setMyColor,
    setReminder: setReminder,
    setReply: setReply,
    setTodoChatFilter: setTodoChatFilter,
    setTodoFilter: setTodoFilter,
    setWallpaper: setWallpaper,
    showGroupCallScreen: showGroupCallScreen,
    showAppLock: showAppLock,
    showIceDiagnostics: showIceDiagnostics,
    showStep: showStep,
    signInWithGoogleFlow: signInWithGoogleFlow,
    signOutNow: signOutNow,
    simulateIncomingCall: simulateIncomingCall,
    snoozeReminder: snoozeReminder,
    starMessage: starMessage,
    startCall: startCall,
    startCallPrompt: startCallPrompt,
    startChatCall: startChatCall,
    startChatGroupCall: startChatGroupCall,
    startChatGroupCallPrompt: startChatGroupCallPrompt,
    startChatScreenShare: startChatScreenShare,
    startChatWith: startChatWith,
    stopVideoEditorPreview: stopVideoEditorPreview,
    videoEditorMoveShot: videoEditorMoveShot,
    videoEditorPickMusic: videoEditorPickMusic,
    videoEditorRemoveShot: videoEditorRemoveShot,
    videoEditorSetAspect: videoEditorSetAspect,
    videoEditorSetShot: videoEditorSetShot,
    videoEditorTrimShot: videoEditorTrimShot,
    startDemoScreenShare: startDemoScreenShare,
    startGroupCall: startGroupCall,
    startIncomingGroupCallListener: startIncomingGroupCallListener,
    startIncomingTransferListener: startIncomingTransferListener,
    beginLiveLocation: beginLiveLocation,
    isLiveLocationActive: isLiveLocationActive,
    liveLocationDistanceM: liveLocationDistanceM,
    liveLocationHtml: liveLocationHtml,
    liveLocationOsmUrl: liveLocationOsmUrl,
    liveLocationStaticMapUrl: liveLocationStaticMapUrl,
    onLiveLocationPosition: onLiveLocationPosition,
    startLiveLocationsListener: startLiveLocationsListener,
    stopLiveLocation: stopLiveLocation,
    stopLiveLocationsListener: stopLiveLocationsListener,
    startRealCall: startRealCall,
    startRealGroupCall: startRealGroupCall,
    startRealChatWith: startRealChatWith,
    startRealStatuses: startRealStatuses,
    startNativeScreenCapture: startNativeScreenCapture,
    startP2pFileSend: startP2pFileSend,
    startP2pGroupSend: startP2pGroupSend,
    startRealScreenShare: startRealScreenShare,
    startRingtone: startRingtone,
    startScreenShareCallPrompt: startScreenShareCallPrompt,
    startVoiceNote: startVoiceNote,
    stopScreenShare: stopScreenShare,
    stopIncomingGroupCallListener: stopIncomingGroupCallListener,
    stopIncomingTransferListener: stopIncomingTransferListener,
    stopRealScreenShare: stopRealScreenShare,
    stopRealStatuses: stopRealStatuses,
    stopRingtone: stopRingtone,
    stopVoiceNote: stopVoiceNote,
    switchTab: switchTab,
    wireChromeHideAndSwipe: wireChromeHideAndSwipe,
    toast: toast,
    toastError: toastError,
    toggleArchive: toggleArchive,
    toggleAppLock: toggleAppLock,
    toggleAppLockBiometric: toggleAppLockBiometric,
    toggleArchived: toggleArchived,
    toggleAutoSaveAttachments: toggleAutoSaveAttachments,
    toggleCallMute: toggleCallMute,
    toggleCallVideo: toggleCallVideo,
    toggleGroupCallMute: toggleGroupCallMute,
    toggleGroupCallVideo: toggleGroupCallVideo,
    toggleEmojiPicker: toggleEmojiPicker,
    toggleGlobalSearch: toggleGlobalSearch,
    toggleLock: toggleLock,
    toggleMediaPreviewViewOnce: toggleMediaPreviewViewOnce,
    toggleMute: toggleMute,
    toggleNote: toggleNote,
    toggleNoteCalendar: toggleNoteCalendar,
    toggleNotifications: toggleNotifications,
    toggleNotifMessages: toggleNotifMessages,
    toggleNotifCalls: toggleNotifCalls,
    toggleKeepAlive: toggleKeepAlive,
    keepAliveAvailable: keepAliveAvailable,
    keepAliveOn: keepAliveOn,
    startKeepAlive: startKeepAlive,
    stopKeepAlive: stopKeepAlive,
    syncNotifPrefsToNative: syncNotifPrefsToNative,
    maybeStartKeepAlive: maybeStartKeepAlive,
    maybePromptSystemAccess: maybePromptSystemAccess,
    handleBackButton: handleBackButton,
    setupAppStateListener: setupAppStateListener,
    tryBiometricUnlock: tryBiometricUnlock,
    unlockAppLock: unlockAppLock,
    setupBackButton: setupBackButton,
    exitKsriApp: exitKsriApp,
    openFloatingChat: openFloatingChat,
    closeFloatingChat: closeFloatingChat,
    minimizeFloatingChat: minimizeFloatingChat,
    restoreFloatingChat: restoreFloatingChat,
    renderFloatMessages: renderFloatMessages,
    sendFloatMessage: sendFloatMessage,
    togglePin: togglePin,
    toggleReadReceipts: toggleReadReceipts,
    toggleRealCallMute: toggleRealCallMute,
    toggleRealCallVideo: toggleRealCallVideo,
    transferOfferTimeoutMs: transferOfferTimeoutMs,
    toggleRealCallScreenShare: toggleRealCallScreenShare,
    toggleRingtone: toggleRingtone,
    toggleScreenShare: toggleScreenShare,
    toggleScreenShareSetting: toggleScreenShareSetting,
    toggleTodo: toggleTodo,
    translateMessage: translateMessage,
    detectMessageLang: detectMessageLang,
    dictionaryTranslate: dictionaryTranslate,
    doTranslate: doTranslate,
    unlockLockedChats: unlockLockedChats,
    viewStarred: viewStarred,
    viewStatus: viewStatus,
    votePoll: votePoll,
    openLearningHub: openLearningHub,
    closeLearningHub: closeLearningHub,
    renderLearningHub: renderLearningHub,
    showLearningCategory: showLearningCategory,
    showLearningConversation: showLearningConversation,
    showLearningLevel: showLearningLevel,
    showLearningStage: showLearningStage,
    showLearningLesson: showLearningLesson,
    toggleLearningLessonDone: toggleLearningLessonDone,
    continueLearning: continueLearning,
    learningProgressCount: learningProgressCount,
    learningNextLesson: learningNextLesson,
    learningBack: learningBack,
    speakLearningDialogue: speakLearningDialogue,
    speakLearningLessonDialogue: speakLearningLessonDialogue,
    speakLearningStory: speakLearningStory,
    stopLearningSpeech: stopLearningSpeech,
    updateLearningContent: updateLearningContent,
    openLearningPractice: openLearningPractice,
    startPracticeFlashcards: startPracticeFlashcards,
    flipPracticeCard: flipPracticeCard,
    gradePracticeCard: gradePracticeCard,
    startPracticeQuiz: startPracticeQuiz,
    answerPracticeQuiz: answerPracticeQuiz,
    nextPracticeQuiz: nextPracticeQuiz,
    togglePracticeBookmark: togglePracticeBookmark,
    onPracticeSearchInput: onPracticeSearchInput,
    practiceSpeakText: practiceSpeakText,
    renderSettings: renderSettings,
    openUpdateSettings: openUpdateSettings,
    checkForUpdates: checkForUpdates,
    startUpdateDownload: startUpdateDownload,
    tryInstallDownloadedUpdate: tryInstallDownloadedUpdate,
    openUpdateInstallSettings: openUpdateInstallSettings,
    dismissUpdateBanner: dismissUpdateBanner,
  };
  Object.keys(KSRI_HANDLERS).forEach(function (name) {
    try { window[name] = KSRI_HANDLERS[name]; } catch (e) { /* ignore */ }
  });
} catch (e) { /* never break the app */ }
/* Inline handlers also read these two bare globals as arguments
   (e.g. onclick="openEventCreator(currentChatId)") — bridge them
   with getter/setters so they resolve on window too. Only define
   the bridge when the name is not already a window global (plain
   serving): redefining a var-backed global as an accessor would
   recurse, because the getter would read the property it defines. */
if (!('currentChatId' in window)) {
  try {
    Object.defineProperty(window, 'currentChatId', {
      configurable: true, enumerable: true,
      get: function () { return currentChatId; },
      set: function (v) { currentChatId = v; }
    });
  } catch (e) { /* ignore */ }
}
if (!('activeReminderId' in window)) {
  try {
    Object.defineProperty(window, 'activeReminderId', {
      configurable: true, enumerable: true,
      get: function () { return activeReminderId; },
      set: function (v) { activeReminderId = v; }
    });
  } catch (e) { /* ignore */ }
}

// Re-trigger Android build after #121 failed at Build debug APK (app unchanged).
// Re-trigger Android build after #123 failed at Build debug APK (app unchanged).
// Re-trigger Android build after #126 failed at Build debug APK (app unchanged).
