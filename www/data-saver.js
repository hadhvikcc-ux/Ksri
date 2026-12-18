/* Ksri — Data Saver (auto-download rules) + per-chat themes.
 *
 * Pure module, no dependencies, no app state of its own. It loads
 * BEFORE app.js (like group-lists.js) and must not touch app
 * globals at load time; the only app global it reads is window.esc /
 * window.ic at placeholder-render time, with local fallbacks so it
 * also works in Node tests.
 *
 *   Browser:  window.KsriDataSaver
 *   Node:     const DS = require('./data-saver.js')
 *
 * WHAT DATA SAVER CAN AND CANNOT SAVE (the honesty model — the UI
 * copy in this file and docs/DATA_SAVER_THEMES.md says exactly
 * this, nothing stronger):
 *
 *  - INLINE media (m.dataUrl: photos, voice notes, stickers, small
 *    videos/files) travels INSIDE the Firestore message document.
 *    By the time a message renders, those bytes have already been
 *    downloaded by the Firestore listener and persisted on the
 *    phone. A placeholder for inline media therefore saves NO
 *    download data — it only defers image decode / audio-video
 *    player setup until the user taps. downloadDecision reports
 *    canSaveData:false and source:'inline' for these, and the
 *    placeholder says "Already on this phone".
 *  - REMOTE media (m.fileUrl, Firebase Storage) is NOT fetched
 *    until something renders or saves it (an embedded <video> /
 *    <audio preload="metadata">, or the auto-save-to-Documents
 *    path, which fetches the bytes). A placeholder that replaces
 *    the player AND a coordinator gate on auto-save genuinely
 *    save that download until the tap: canSaveData:true,
 *    source:'remote'.
 *  - DIRECT-TRANSFER media (m.p2pTransferId / m.p2pGroupId, no
 *    dataUrl/fileUrl) is fetched only when the receiver accepts
 *    the transfer prompt. A chat placeholder by itself does not
 *    accept or decline anything — the accept prompt is the real
 *    gate — but not-yet-fetched P2P media is still reported
 *    canSaveData:true, source:'p2p', so the coordinator can warn
 *    in that prompt. Once a transfer is delivered / the blob is
 *    on the phone, hiding it saves nothing (canSaveData:false).
 *
 * SETTINGS MODEL (coordinator persists it, e.g. flat on
 * state.settings as settings.dataSaver + settings.autoDownload,
 * or nested — sanitizeDataSaverSettings accepts both):
 *
 *   { dataSaver: false,
 *     autoDownload: { photos: 'always', videos: 'always',
 *                     files:  'always', voice:  'always' } }
 *
 * Each autoDownload value is 'always' (Wi-Fi and mobile data),
 * 'wifi' (Wi-Fi only) or 'never' (tap to download/show).
 * The master dataSaver switch is a CAP, never a loosening: while
 * it is on, videos/files are capped at 'never' and photos/voice
 * at 'wifi'. A stricter per-kind choice ('never') stays 'never'
 * under the master switch. Turning the master off restores the
 * user's own per-kind choices untouched.
 *
 * NETWORK: there is no Capacitor network plugin in package.json
 * and this module adds no dependency. networkFromNavigator is a
 * best-effort read of navigator.onLine + navigator.connection
 * (type / effectiveType / saveData). Android WebView often does
 * not expose connection.type at all, and effectiveType is a speed
 * estimate, not the bearer (a fast Wi-Fi link reports '4g'), so
 * 'unknown' is a common, honest answer — and 'unknown' is treated
 * as mobile data everywhere in this module (conservative: a
 * Wi-Fi-only rule placeholders rather than spending data it
 * cannot prove is Wi-Fi). The user can always tap to reveal.
 *
 * THEMES: CHAT_WALLPAPERS / BUBBLE_THEMES are allowlisted preset
 * constants. sanitizeChatTheme keeps only known ids; wallpaperCss
 * / bubbleCssVars emit CSS built ONLY from those constants or a
 * strictly validated data:image base64 URL — a stored theme can
 * never inject CSS. The coordinator persists chat.theme =
 * { wallpaperId, bubbleId, wallpaperPhoto } (reset = null) and
 * stores an own-photo wallpaper dataUrl separately.
 */
(function (global) {
  'use strict';

  /* ---------------- small pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function freeze(o) { return Object.freeze ? Object.freeze(o) : o; }
  function escHtml(s) {
    var esc = global && typeof global.esc === 'function' ? global.esc : null;
    if (esc) return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    }).replace(/'/g, '&#39;');
  }
  function icon(name) {
    var ic = global && typeof global.ic === 'function' ? global.ic : null;
    return ic ? ic(name) : '';
  }

  /* ============================================================
   * Feature A — Data Saver / auto-download
   * ============================================================ */

  /* Singular kind (API) <-> plural settings key. */
  var MEDIA_KINDS = freeze([
    freeze({ kind: 'photo', settingsKey: 'photos', label: 'Photos' }),
    freeze({ kind: 'video', settingsKey: 'videos', label: 'Videos' }),
    freeze({ kind: 'file', settingsKey: 'files', label: 'Files' }),
    freeze({ kind: 'voice', settingsKey: 'voice', label: 'Voice messages' })
  ]);
  var KIND_TO_KEY = { photo: 'photos', video: 'videos', file: 'files', voice: 'voice' };
  var KEY_TO_KIND = { photos: 'photo', videos: 'video', files: 'file', voice: 'voice' };

  var AUTO_DOWNLOAD_POLICIES = freeze(['always', 'wifi', 'never']);
  var POLICY_OPTIONS = freeze([
    freeze({ id: 'always', label: 'Wi-Fi and mobile data' }),
    freeze({ id: 'wifi', label: 'Wi-Fi only' }),
    freeze({ id: 'never', label: 'Never — tap to download' })
  ]);
  /* Strictness rank: a cap may only move a policy to a higher rank. */
  var POLICY_RANK = { always: 0, wifi: 1, never: 2 };

  /* Defaults preserve the pre-Data-Saver behaviour (everything
     shows): Android WebView often cannot report the connection
     type, and 'unknown' counts as mobile, so a Wi-Fi-only default
     would placeholder most videos/files on a real phone until the
     user found this setting. The master switch is the opt-in. */
  var DEFAULT_AUTO_DOWNLOAD = { photos: 'always', videos: 'always', files: 'always', voice: 'always' };
  /* Master-switch caps (see header): videos/files never auto-download
     while Data Saver is on; photos/voice at most on Wi-Fi. */
  var DATA_SAVER_CAPS = freeze({ photos: 'wifi', videos: 'never', files: 'never', voice: 'wifi' });

  function defaultDataSaverSettings() {
    return {
      dataSaver: false,
      autoDownload: {
        photos: DEFAULT_AUTO_DOWNLOAD.photos,
        videos: DEFAULT_AUTO_DOWNLOAD.videos,
        files: DEFAULT_AUTO_DOWNLOAD.files,
        voice: DEFAULT_AUTO_DOWNLOAD.voice
      }
    };
  }

  function cleanPolicy(v, fallback) {
    return AUTO_DOWNLOAD_POLICIES.indexOf(v) !== -1 ? v : fallback;
  }

  /* Sanitise untrusted settings (localStorage, backup files, older
     builds). Accepts the model itself, a whole state.settings
     object carrying dataSaver/autoDownload fields, or either
     nested under .dataSaverSettings / an object-valued .dataSaver.
     Anything unrecognised falls back to the defaults above; the
     master switch is on only for a literal boolean true. Always
     returns a fresh object the caller may mutate and persist. */
  function sanitizeDataSaverSettings(raw) {
    var out = defaultDataSaverSettings();
    if (!isObj(raw)) return out;
    var src = raw;
    if (isObj(raw.dataSaverSettings)) src = raw.dataSaverSettings;
    else if (isObj(raw.dataSaver)) src = raw.dataSaver;
    out.dataSaver = src.dataSaver === true;
    var ad = isObj(src.autoDownload) ? src.autoDownload : {};
    Object.keys(DEFAULT_AUTO_DOWNLOAD).forEach(function (key) {
      out.autoDownload[key] = cleanPolicy(ad[key], DEFAULT_AUTO_DOWNLOAD[key]);
    });
    return out;
  }

  /* 'photo' (API) and 'photos' (settings key) both accepted. */
  function normalizeKind(kind) {
    var k = String(kind || '');
    if (KIND_TO_KEY[k]) return k;
    if (KEY_TO_KIND[k]) return KEY_TO_KIND[k];
    return null;
  }
  /* Unknown / unrecognised networks are treated as mobile data. */
  function normalizeNetwork(network) {
    var n = String(network || '').toLowerCase();
    if (n === 'wifi' || n === 'wi-fi' || n === 'ethernet') return 'wifi';
    if (n === 'offline' || n === 'none') return 'offline';
    if (n === 'mobile' || n === 'cellular') return 'mobile';
    return 'unknown';
  }

  /* The policy actually in force for a kind: the user's choice,
     capped by the master switch while it is on. */
  function effectivePolicy(settings, kind) {
    var k = normalizeKind(kind);
    if (!k) return 'never';
    var s = sanitizeDataSaverSettings(settings);
    var key = KIND_TO_KEY[k];
    var policy = s.autoDownload[key];
    if (s.dataSaver && POLICY_RANK[DATA_SAVER_CAPS[key]] > POLICY_RANK[policy]) {
      policy = DATA_SAVER_CAPS[key];
    }
    return policy;
  }
  /* Effective policies as a settings-shaped autoDownload map, for
     showing "Data Saver is holding videos to Never" in the UI
     without rewriting the user's own choices. */
  function effectiveAutoDownload(settings) {
    return {
      photos: effectivePolicy(settings, 'photo'),
      videos: effectivePolicy(settings, 'video'),
      files: effectivePolicy(settings, 'file'),
      voice: effectivePolicy(settings, 'voice')
    };
  }

  /* May media of this kind fetch/render automatically on this
     network? Matrix (effective policy x network):
              wifi    mobile  unknown(=mobile)  offline
       always  yes     yes     yes               no
       wifi    yes     no      no                no
       never   no      no      no                no
     Offline is always no: nothing can download offline (inline
     media already on the phone is a rendering question, decided
     by downloadDecision, not a download). */
  function shouldAutoDownload(settings, kind, network) {
    var k = normalizeKind(kind);
    if (!k) return false;
    var net = normalizeNetwork(network);
    if (net === 'offline') return false;
    var policy = effectivePolicy(settings, k);
    if (policy === 'always') return true;
    if (policy === 'wifi') return net === 'wifi';
    return false;
  }

  /* Which auto-download kind a message belongs to, or null when it
     is not gated media. Mirrors app.js message shapes:
       type 'image'  -> photo (stickers too; downloadDecision
                        exempts them, they are tiny and inline)
       type 'video'  -> video
       type 'voice'  -> voice
       type 'file'   -> by fileKind: image->photo, video->video,
                        everything else (incl. audio files) -> file.
                        An audio FILE is not a voice note.
     Deleted messages and every other type (text, poll, groupList,
     groupEvent, live-location, …) return null. View-once media
     still reports its kind; the exemption lives in the decision. */
  function mediaKindForMessage(m) {
    if (!isObj(m) || m.deleted) return null;
    if (m.type === 'image') return 'photo';
    if (m.type === 'video') return 'video';
    if (m.type === 'voice') return 'voice';
    if (m.type === 'file') {
      if (m.fileKind === 'image') return 'photo';
      if (m.fileKind === 'video') return 'video';
      return 'file';
    }
    return null;
  }

  /* Where the bytes are, which is what decides whether hiding the
     media can save any data (see header):
       'inline'  dataUrl already inside the message document
       'remote'  fileUrl not fetched until rendered/saved
       'p2p'     direct transfer, fetched only on accept
       'none'    no source at all (renders "unavailable" today) */
  function mediaSourceForMessage(m) {
    if (!isObj(m)) return 'none';
    if (typeof m.dataUrl === 'string' && m.dataUrl) return 'inline';
    if (typeof m.fileUrl === 'string' && m.fileUrl) return 'remote';
    if (m.p2pTransferId || m.p2pGroupId) return 'p2p';
    return 'none';
  }

  var KIND_LABEL = { photo: 'Photo', video: 'Video', file: 'File', voice: 'Voice message' };

  /* The one decision the message renderer (and the auto-save gate)
     consults. opts (all optional):
       own           true for my own messages (default: m.from==='me';
                     pass explicitly in real chats where the
                     coordinator knows my uid)
       viewOnce      default m.viewOnce
       sticker       default m.sticker
       revealed      user already tapped this placeholder (session
                     state owned by the coordinator)
       alreadyLocal  bytes already on this phone (P2P blob present,
                     saved copy exists) — showing costs no data
       pending       transfer in flight (default m.pendingUpload)
     Returns { action:'show'|'placeholder', reason, canSaveData,
               note, kind, source, policy, userPolicy,
               dataSaverApplied, network }.
     reason is a stable machine code; note is short UI-ready copy.
     canSaveData is true ONLY when a placeholder genuinely avoids
     a download (remote / not-yet-fetched P2P) — never for inline. */
  function downloadDecision(settings, m, network, opts) {
    opts = isObj(opts) ? opts : {};
    var s = sanitizeDataSaverSettings(settings);
    var net = normalizeNetwork(network);
    var kind = mediaKindForMessage(m);
    var source = mediaSourceForMessage(m);
    var base = {
      action: 'show', reason: 'auto-download', canSaveData: false, note: '',
      kind: kind, source: source, policy: null, userPolicy: null,
      dataSaverApplied: false, network: net
    };
    if (!kind) {
      base.reason = (isObj(m) && m.deleted) ? 'deleted' : 'not-media';
      return base;
    }
    var key = KIND_TO_KEY[kind];
    base.userPolicy = s.autoDownload[key];
    base.policy = effectivePolicy(s, kind);
    base.dataSaverApplied = base.policy !== base.userPolicy;

    var own = typeof opts.own === 'boolean' ? opts.own : !!(m && m.from === 'me');
    if (own) { base.reason = 'own-message'; return base; }
    var viewOnce = typeof opts.viewOnce === 'boolean' ? opts.viewOnce : !!(m && m.viewOnce);
    if (viewOnce) { base.reason = 'view-once'; return base; }
    var sticker = typeof opts.sticker === 'boolean' ? opts.sticker : !!(m && m.sticker);
    if (sticker) { base.reason = 'sticker'; return base; }
    if (opts.revealed) { base.reason = 'revealed'; return base; }
    if (source === 'none') { base.reason = 'no-media-source'; return base; }
    var pending = typeof opts.pending === 'boolean' ? opts.pending : !!(m && m.pendingUpload);
    if (pending) {
      /* Bytes are already moving; a placeholder cannot unspend
         them and must not hide the progress UI. */
      base.reason = 'already-transferring';
      return base;
    }
    if (opts.alreadyLocal) { base.reason = 'already-on-phone'; return base; }

    if (shouldAutoDownload(s, kind, net)) {
      base.reason = 'auto-download';
      base.note = base.policy === 'wifi'
        ? 'Auto-download allowed on Wi-Fi.'
        : 'Auto-download allowed on this connection.';
      return base;
    }

    base.action = 'placeholder';
    /* Inline bytes already arrived inside the Firestore document;
       a delivered P2P file already crossed the network. Only a
       not-yet-fetched remote/P2P source can still save data. */
    var p2pDelivered = source === 'p2p' && m && m.p2pStatus === 'delivered';
    base.canSaveData = (source === 'remote') || (source === 'p2p' && !p2pDelivered);
    if (net === 'offline') base.reason = 'offline';
    else if (base.policy === 'never') base.reason = 'never';
    else if (net === 'unknown') base.reason = 'wifi-only-unknown-network';
    else base.reason = 'wifi-only-on-mobile';

    var label = KIND_LABEL[kind];
    if (source === 'inline') {
      base.note = 'Already on this phone — tap to show. Hiding it saves no download data.';
    } else if (source === 'remote') {
      base.note = net === 'offline'
        ? label + ' not downloaded yet — you are offline.'
        : label + ' not downloaded yet — tap to download now.';
    } else if (p2pDelivered) {
      base.note = 'Already transferred to this phone — tap to show.';
    } else {
      base.note = 'Direct transfer not fetched yet — tap to show it once it arrives.';
    }
    if (base.dataSaverApplied) base.note += ' Data Saver is on.';
    return base;
  }

  /* Best-effort network read. Returns 'wifi' | 'mobile' |
     'unknown' | 'offline'. Rules, in order:
       onLine === false, or connection.type 'none'  -> offline
       type 'wifi' / 'ethernet' / 'wimax'           -> wifi
         (ethernet/wimax are unmetered for this purpose)
       type 'cellular'                              -> mobile
       saveData === true                            -> mobile
         (the browser/OS data-saver flag: treat as metered)
       effectiveType 'slow-2g' / '2g' / '3g'        -> mobile
         (a constrained link; conservative)
       anything else (incl. effectiveType '4g' with
       no type — fast Wi-Fi also reports '4g')      -> unknown
     'unknown' is treated as mobile by shouldAutoDownload. */
  function networkInfoFromNavigator(nav) {
    var n = nav;
    if (n === undefined) {
      n = (typeof navigator !== 'undefined') ? navigator : null;
    }
    var info = { network: 'unknown', onLine: null, type: '', effectiveType: '', saveData: false };
    if (!n || typeof n !== 'object') return info;
    if (typeof n.onLine === 'boolean') info.onLine = n.onLine;
    var conn = n.connection || n.mozConnection || n.webkitConnection || null;
    if (conn && typeof conn === 'object') {
      info.type = String(conn.type || '').toLowerCase();
      info.effectiveType = String(conn.effectiveType || '').toLowerCase();
      info.saveData = conn.saveData === true;
    }
    if (info.onLine === false || info.type === 'none') info.network = 'offline';
    else if (info.type === 'wifi' || info.type === 'ethernet' || info.type === 'wimax') info.network = 'wifi';
    else if (info.type === 'cellular') info.network = 'mobile';
    else if (info.saveData) info.network = 'mobile';
    else if (info.effectiveType === 'slow-2g' || info.effectiveType === '2g' ||
             info.effectiveType === '3g') info.network = 'mobile';
    else info.network = 'unknown';
    return info;
  }
  function networkFromNavigator(nav) {
    return networkInfoFromNavigator(nav).network;
  }

  /* ---------------- download placeholder ---------------- */

  /* Chat/message ids in Ksri are Firestore doc ids or local
     'c-…'/'m…' ids. Anything outside this pattern is never put
     into an inline handler — the placeholder renders untappable
     rather than risk breaking out of the attribute. */
  var SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
  function isSafeId(id) { return SAFE_ID.test(String(id || '')); }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return '';
    if (n < 1024) return Math.round(n) + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n % 1024 === 0 ? 0 : 1) + ' KB';
    return (n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1) + ' MB';
  }
  function placeholderSize(m, source) {
    if (m && Number(m.fileSize) > 0) return formatBytes(m.fileSize);
    if (source === 'inline' && m && typeof m.dataUrl === 'string') {
      /* base64 payload is ~4/3 of the raw bytes. */
      var comma = m.dataUrl.indexOf(',');
      var b64 = comma === -1 ? m.dataUrl.length : m.dataUrl.length - comma - 1;
      return formatBytes(Math.round(b64 * 3 / 4));
    }
    return '';
  }
  function placeholderCaption(m, kind) {
    var text = String((m && m.text) || '').trim();
    if (!text) return '';
    /* Default labels written by the send paths are not captions. */
    if (kind === 'photo' && text === 'Photo') return '';
    if (kind === 'video' && text === 'Video') return '';
    if (kind === 'voice' && /^Voice message \(\d+s\)$/.test(text)) return '';
    if (m && m.fileName && text === String(m.fileName)) return '';
    return text.length > 140 ? text.slice(0, 140) + '…' : text;
  }

  /* Tap-to-reveal placeholder replacing the media body. The
     coordinator publishes revealMediaDownload(chatId, msgId)
     (marks the message revealed for the session and re-renders);
     this builder only emits the button. Call it when
     decision.action === 'placeholder'. `chat` may be a chat
     object or a bare chat id. All message text is escaped; ids
     are validated (see SAFE_ID) and attribute-escaped.
     Classes for coordinator CSS: .ds-placeholder (the button),
     .ds-ph-icon, .ds-ph-body, .ds-ph-title, .ds-ph-meta,
     .ds-ph-note, .ds-ph-caption. */
  function downloadPlaceholderHtml(chat, m, decision) {
    var chatId = isObj(chat) ? chat.id : chat;
    var msgId = isObj(m) ? m.id : null;
    var kind = (decision && decision.kind) || mediaKindForMessage(m) || 'file';
    var source = (decision && decision.source) || mediaSourceForMessage(m);
    var label = KIND_LABEL[kind] || 'File';
    var iconName = kind === 'photo' ? 'image'
      : kind === 'video' ? 'video'
      : kind === 'voice' ? 'mic' : 'file';
    var title = source === 'inline' || (m && m.p2pStatus === 'delivered')
      ? label + ' hidden — tap to show'
      : label + ' not downloaded — tap to download';
    if (kind === 'file' && m && m.fileName) {
      title = String(m.fileName).slice(0, 80);
    }
    var metaParts = [];
    if (kind === 'file' && m && m.fileName) metaParts.push(label);
    else if (m && m.fileName) metaParts.push(String(m.fileName).slice(0, 80));
    var size = placeholderSize(m, source);
    if (size) metaParts.push(size);
    if (kind === 'voice' && m && Number(m.voiceSecs) > 0) {
      metaParts.push(Math.round(Number(m.voiceSecs)) + 's');
    }
    var note = (decision && decision.note) || (source === 'inline'
      ? 'Already on this phone — tap to show. Hiding it saves no download data.'
      : 'Not downloaded yet — tap to download now.');
    var caption = placeholderCaption(m, kind);
    var tappable = isSafeId(chatId) && isSafeId(msgId);
    var attrs = ' type="button" class="ds-placeholder" data-ds-kind="' + escHtml(kind) +
      '" data-ds-source="' + escHtml(source) + '"';
    if (tappable) {
      attrs += ' data-chat-id="' + escHtml(chatId) + '" data-msg-id="' + escHtml(msgId) +
        '" onclick="event.stopPropagation();revealMediaDownload(\'' +
        escHtml(chatId) + '\',\'' + escHtml(msgId) + '\')"';
    } else {
      attrs += ' disabled';
    }
    attrs += ' aria-label="' + escHtml(title) + '"';
    return '<button' + attrs + '>' +
      '<span class="ds-ph-icon">' + (icon(iconName) || icon('download')) + '</span>' +
      '<span class="ds-ph-body">' +
      '<span class="ds-ph-title">' + escHtml(title) + '</span>' +
      (metaParts.length
        ? '<span class="ds-ph-meta">' + escHtml(metaParts.join(' · ')) + '</span>' : '') +
      '<span class="ds-ph-note">' + escHtml(note) + '</span>' +
      (caption ? '<span class="ds-ph-caption">' + escHtml(caption) + '</span>' : '') +
      '</span></button>';
  }

  /* ============================================================
   * Feature B — per-chat themes (wallpaper + bubble colours)
   * ============================================================ */

  /* Wallpaper presets. `css` is a background shorthand value in
     the same shape as the existing WALLPAPERS list in app.js, and
     the existing ids (default/forest/ocean/sunset/lavender/dark)
     keep their ids and colours so a legacy chat.wallpaper value
     migrates losslessly. Patterns are pure CSS gradients — no
     image assets. `dark:true` marks presets a coordinator may
     want to pair with lighter day-chip/meta text. */
  var CHAT_WALLPAPERS = freeze([
    freeze({ id: 'default', label: 'Default', kind: 'solid', dark: false, css: '#efeae2' }),
    freeze({ id: 'none', label: 'None', kind: 'none', dark: false, css: 'transparent' }),
    freeze({ id: 'forest', label: 'Forest', kind: 'gradient', dark: false, css: 'linear-gradient(135deg,#d9fdd3,#a8e6a1)' }),
    freeze({ id: 'ocean', label: 'Ocean', kind: 'gradient', dark: false, css: 'linear-gradient(135deg,#d0ecff,#a8d8ff)' }),
    freeze({ id: 'sunset', label: 'Sunset', kind: 'gradient', dark: false, css: 'linear-gradient(135deg,#ffe0b2,#ffccbc)' }),
    freeze({ id: 'lavender', label: 'Lavender', kind: 'gradient', dark: false, css: 'linear-gradient(135deg,#e1bee7,#d1c4e9)' }),
    freeze({ id: 'sand', label: 'Sand', kind: 'gradient', dark: false, css: 'linear-gradient(160deg,#f6ecd9,#e8d5b5)' }),
    freeze({ id: 'rose', label: 'Rose', kind: 'gradient', dark: false, css: 'linear-gradient(150deg,#fde8ec,#f8cdd6)' }),
    freeze({ id: 'slate', label: 'Slate', kind: 'gradient', dark: true, css: 'linear-gradient(160deg,#37474f,#263238)' }),
    freeze({ id: 'dark', label: 'Midnight', kind: 'solid', dark: true, css: '#0b141a' }),
    freeze({ id: 'dots', label: 'Dots', kind: 'pattern', dark: false, css: 'radial-gradient(circle,#d8cbb2 1.6px,transparent 1.7px) 0 0/20px 20px,#f1ebdd' }),
    freeze({ id: 'grid', label: 'Grid', kind: 'pattern', dark: false, css: 'repeating-linear-gradient(0deg,rgba(138,123,102,.16) 0 1px,transparent 1px 24px),repeating-linear-gradient(90deg,rgba(138,123,102,.16) 0 1px,transparent 1px 24px),#f7f1e3' }),
    freeze({ id: 'diagonal', label: 'Diagonal', kind: 'pattern', dark: false, css: 'repeating-linear-gradient(45deg,rgba(188,108,74,.10) 0 10px,rgba(188,108,74,.02) 10px 20px),#f6efe2' })
  ]);

  /* Bubble colour themes. 'default' matches the current light
     palette in styles.css (--bubble-out #EBC9AF, --bubble-in
     #FDFBF6, text #2E2822, accent --green #BC6C4A). Every theme
     sets BOTH bubble backgrounds and their text colours, so text
     stays readable on any wallpaper and in dark mode. */
  var BUBBLE_THEMES = freeze([
    freeze({ id: 'default', label: 'Default', outBg: '#EBC9AF', outText: '#2E2822', inBg: '#FDFBF6', inText: '#2E2822', accent: '#BC6C4A' }),
    freeze({ id: 'terracotta', label: 'Terracotta', outBg: '#C96F4A', outText: '#FFF7F0', inBg: '#FDF3EC', inText: '#40281C', accent: '#A44A2A' }),
    freeze({ id: 'sage', label: 'Sage', outBg: '#A8C3A0', outText: '#22301F', inBg: '#F4F8F1', inText: '#2C3A28', accent: '#5F7D57' }),
    freeze({ id: 'slate', label: 'Slate', outBg: '#546E7A', outText: '#F2F7F9', inBg: '#ECEFF1', inText: '#263238', accent: '#37474F' }),
    freeze({ id: 'plum', label: 'Plum', outBg: '#8E6B9E', outText: '#FBF6FF', inBg: '#F5EFF9', inText: '#3A2A44', accent: '#6D4C7D' }),
    freeze({ id: 'sand', label: 'Sand', outBg: '#E3CFA3', outText: '#3D2F1A', inBg: '#FBF6EA', inText: '#3D3423', accent: '#A9823F' }),
    freeze({ id: 'ocean', label: 'Ocean', outBg: '#7FB3D5', outText: '#17384F', inBg: '#EFF6FB', inText: '#1E3A4C', accent: '#2E6E9E' }),
    freeze({ id: 'rose', label: 'Rose', outBg: '#E8A7B8', outText: '#4A2230', inBg: '#FDF2F5', inText: '#472733', accent: '#B85C77' })
  ]);

  function wallpaperById(id) {
    for (var i = 0; i < CHAT_WALLPAPERS.length; i++) {
      if (CHAT_WALLPAPERS[i].id === id) return CHAT_WALLPAPERS[i];
    }
    return null;
  }
  function bubbleThemeById(id) {
    for (var i = 0; i < BUBBLE_THEMES.length; i++) {
      if (BUBBLE_THEMES[i].id === id) return BUBBLE_THEMES[i];
    }
    return null;
  }

  var DEFAULT_CHAT_THEME = freeze({ wallpaperId: 'default', bubbleId: 'default', wallpaperPhoto: false });

  /* Sanitise a stored chat theme (localStorage / backup / older
     build). Accepts:
       null / anything invalid        -> default theme
       'forest' (legacy wallpaper id) -> that wallpaper, default bubbles
       { wallpaperId, bubbleId, wallpaperPhoto }
       { wallpaper: 'forest', bubble: 'sage' }  (loose aliases)
       wallpaperId: 'photo'           -> wallpaperPhoto:true
     Unknown ids fall back to 'default'; any css/style fields on
     the raw object are IGNORED — only allowlisted preset ids
     survive, so a crafted theme cannot inject CSS. Reset is the
     coordinator storing chat.theme = null; sanitising null gives
     the default theme for rendering. */
  function sanitizeChatTheme(raw) {
    var out = { wallpaperId: 'default', bubbleId: 'default', wallpaperPhoto: false };
    if (typeof raw === 'string') raw = { wallpaperId: raw };
    if (!isObj(raw)) return out;
    var wp = raw.wallpaperId != null ? raw.wallpaperId : raw.wallpaper;
    if (wp === 'photo') out.wallpaperPhoto = true;
    else if (wallpaperById(wp)) out.wallpaperId = wp;
    var bubble = raw.bubbleId != null ? raw.bubbleId : raw.bubble;
    if (bubbleThemeById(bubble)) out.bubbleId = bubble;
    if (raw.wallpaperPhoto === true) out.wallpaperPhoto = true;
    return out;
  }
  function isDefaultChatTheme(theme) {
    var t = sanitizeChatTheme(theme);
    return t.wallpaperId === 'default' && t.bubbleId === 'default' && !t.wallpaperPhoto;
  }
  /* Resolve a chat's theme with legacy migration: chat.theme wins;
     otherwise a legacy per-chat chat.wallpaper id is honoured;
     otherwise the default. (The seed's global
     settings.wallpaper:'none' is not read anywhere today and is
     deliberately not consulted here.) */
  function chatThemeForChat(chat) {
    if (!isObj(chat)) return sanitizeChatTheme(null);
    if (chat.theme != null) return sanitizeChatTheme(chat.theme);
    if (typeof chat.wallpaper === 'string' && wallpaperById(chat.wallpaper)) {
      return sanitizeChatTheme(chat.wallpaper);
    }
    return sanitizeChatTheme(null);
  }

  /* Own-photo wallpapers: same image data-URL allowlist as
     app.js safeMediaSrc (jpeg/png/webp/gif base64 only — no SVG,
     whose script risk is exactly why the app excludes it), plus a
     size cap so a stored photo cannot bloat every render. The
     base64 charset contains no quote/paren, so a validated URL
     cannot break out of url("…"). */
  var MAX_WALLPAPER_PHOTO_CHARS = 2000000;
  var WALLPAPER_PHOTO_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
  function isValidWallpaperPhoto(dataUrl) {
    return typeof dataUrl === 'string' &&
      dataUrl.length <= MAX_WALLPAPER_PHOTO_CHARS &&
      WALLPAPER_PHOTO_RE.test(dataUrl);
  }

  /* Inline style string for the chat background. Built only from
     an allowlisted preset or a validated photo data URL; an
     invalid/missing photo falls back to the preset wallpaper. */
  function wallpaperCss(theme, photoDataUrl) {
    var t = sanitizeChatTheme(theme);
    if (t.wallpaperPhoto && isValidWallpaperPhoto(photoDataUrl)) {
      return 'background-image:url("' + photoDataUrl + '");' +
        'background-size:cover;background-position:center;background-repeat:no-repeat;';
    }
    var preset = wallpaperById(t.wallpaperId) || CHAT_WALLPAPERS[0];
    return 'background:' + preset.css + ';';
  }

  /* CSS custom properties for the bubble theme, to set on the
     chat screen element (scoped — they must not leak into the
     chat list or other chats). --bubble-out/--bubble-in are the
     variables styles.css already uses; the --ksri-bubble-*-text
     and --ksri-chat-accent variables are new and need the small
     coordinator CSS noted in docs/DATA_SAVER_THEMES.md. Values
     come only from the allowlisted preset. */
  function bubbleCssVars(theme) {
    var t = sanitizeChatTheme(theme);
    var b = bubbleThemeById(t.bubbleId) || BUBBLE_THEMES[0];
    return '--bubble-out:' + b.outBg + ';' +
      '--bubble-in:' + b.inBg + ';' +
      '--ksri-bubble-out-text:' + b.outText + ';' +
      '--ksri-bubble-in-text:' + b.inText + ';' +
      '--ksri-chat-accent:' + b.accent + ';';
  }
  /* Wallpaper + bubble vars in one style string. */
  function chatThemeCss(theme, photoDataUrl) {
    return wallpaperCss(theme, photoDataUrl) + bubbleCssVars(theme);
  }

  /* ---------------- export ---------------- */

  var api = {
    /* Data Saver */
    MEDIA_KINDS: MEDIA_KINDS,
    AUTO_DOWNLOAD_POLICIES: AUTO_DOWNLOAD_POLICIES,
    POLICY_OPTIONS: POLICY_OPTIONS,
    DATA_SAVER_CAPS: DATA_SAVER_CAPS,
    defaultDataSaverSettings: defaultDataSaverSettings,
    sanitizeDataSaverSettings: sanitizeDataSaverSettings,
    effectivePolicy: effectivePolicy,
    effectiveAutoDownload: effectiveAutoDownload,
    shouldAutoDownload: shouldAutoDownload,
    mediaKindForMessage: mediaKindForMessage,
    mediaSourceForMessage: mediaSourceForMessage,
    downloadDecision: downloadDecision,
    networkFromNavigator: networkFromNavigator,
    networkInfoFromNavigator: networkInfoFromNavigator,
    downloadPlaceholderHtml: downloadPlaceholderHtml,
    isSafeId: isSafeId,
    /* Chat themes */
    CHAT_WALLPAPERS: CHAT_WALLPAPERS,
    BUBBLE_THEMES: BUBBLE_THEMES,
    DEFAULT_CHAT_THEME: DEFAULT_CHAT_THEME,
    MAX_WALLPAPER_PHOTO_CHARS: MAX_WALLPAPER_PHOTO_CHARS,
    wallpaperById: wallpaperById,
    bubbleThemeById: bubbleThemeById,
    sanitizeChatTheme: sanitizeChatTheme,
    isDefaultChatTheme: isDefaultChatTheme,
    chatThemeForChat: chatThemeForChat,
    isValidWallpaperPhoto: isValidWallpaperPhoto,
    wallpaperCss: wallpaperCss,
    bubbleCssVars: bubbleCssVars,
    chatThemeCss: chatThemeCss
  };

  if (global) global.KsriDataSaver = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
