/* Ksri — Per-chat storage manager.
 *
 * Settings -> "Chat storage": chats biggest-first by the media Ksri
 * can actually measure on THIS phone, drill into a chat, select
 * items (or all of a type), then clear them review-first.
 *
 * What is measured, and what is not (the UI says this plainly too):
 *  - LOCAL / IN-APP copy: media messages already loaded in
 *    state.chats (real chats persist only the newest 200 messages
 *    per chat in ksri_v1; older pages loaded this session count
 *    too). Inline media (photos, voice notes, small files/videos)
 *    lives inside the message as a dataUrl string; its stored size
 *    on this phone is that string's length. Clearing it is
 *    "delete for me": the message is removed from this phone and
 *    marked deleted-for-me in Firestore. Other people keep their
 *    copies; the cloud copy is NOT erased for them.
 *  - SAVED FILE copy: attachments auto-saved / manually saved /
 *    received by direct transfer land in Documents/Ksri. The folder
 *    is listed with the Capacitor Filesystem plugin and files are
 *    matched to messages by exact saved name + exact size, only
 *    when the match is unambiguous. Unmatched files are shown in
 *    their own "not matched to a loaded chat" pile, never guessed
 *    into a chat. Clearing a saved file MOVES it to
 *    Pictures/KsriDelete for review — nothing is permanently
 *    deleted here; permanent delete stays inside KsriDelete review.
 *    A saved photo/video that can be matched in the gallery
 *    (MediaStore, via the media-cleaner plugin's listBiggest) moves
 *    through the existing moveToDeleteFolder machinery: automatic
 *    with All-files access on, one Android approval dialog with it
 *    off. Other saved files (PDFs, ZIPs, big direct-transfer files,
 *    unmatched media) move by a verified rename, which needs
 *    All-files access; without it they are reported as blocked,
 *    never silently skipped or faked.
 *  - REMOTE / NOT-SAVED media (Storage fileUrl, direct-transfer
 *    files never saved here) is listed with its known size but is
 *    NOT counted as space on this phone and has no file to move.
 *  - OLDER history is only scanned when the user taps "Load older"
 *    inside one chat, reusing KsriFirebase.loadChatMedia's bounded
 *    paging (60 matches, at most 600 messages examined per tap).
 *    Scanned sizes are labelled as found-in-history, not as phone
 *    storage, because fetching them does not mean all of it was
 *    stored here. Voice notes cannot be scanned this way
 *    (loadChatMedia has no voice kind) — the UI says so.
 *  - View-once media is excluded entirely. Deleted and
 *    deleted-for-me messages are excluded. Delete-for-everyone is
 *    deliberately NOT offered: the existing path only flags the
 *    message deleted and blanks its text, it does not strip the
 *    media bytes, so offering it as storage clearing would be
 *    untrue.
 *
 * This file loads BEFORE app.js. It references app globals (state,
 * toast, esc, ic, getCapacitorPlugin, save, renderChats, ...) only
 * at call time through window.*, and publishes its handlers on
 * window for inline onclick. Pure helpers are exported for Node
 * tests: const SM = require('./storage-manager.js').
 */
(function (global) {
  'use strict';

  var DELETE_FOLDER = 'Pictures/KsriDelete';
  var SAVED_FOLDER = 'Documents/Ksri';
  var UNMATCHED_ID = '__ksri_saved_unmatched__';
  var CACHE_TTL_MS = 5 * 60 * 1000;
  var SCAN_PAGE = 60;        /* matches per loadChatMedia tap */
  var SCAN_LIMIT = 600;      /* messages examined per tap, max */
  var SHOW_LIMIT = 200;
  var TYPES = ['photos', 'videos', 'files', 'voice'];
  var TYPE_LABELS = { photos: 'Photos', videos: 'Videos', files: 'Files', voice: 'Voice notes' };

  var WORDING = {
    scope: 'Measured on this phone: media in chats Ksri has loaded ' +
      '(the newest messages saved per chat, plus older pages loaded ' +
      'this session) and saved files matched in ' + SAVED_FOLDER + '. ' +
      'Older media that has not been loaded is not counted until you ' +
      'scan for it inside a chat.',
    thisPhoneOnly: 'Clearing here affects only this phone. Other ' +
      'people keep their copies — nothing is deleted from their ' +
      'phones or from the chat for them.',
    moveOnly: 'Saved files are only moved to ' + DELETE_FOLDER +
      ' for your review. Nothing is permanently deleted here; ' +
      'permanent delete happens only inside KsriDelete review, ' +
      'after you confirm there.',
    removeForMe: 'Removing a message deletes it for you on this ' +
      'phone (delete for me). The message, including its caption, ' +
      'disappears from your copy of the chat. Other people keep ' +
      'their copies.',
    scanned: 'Found in older chat history. These sizes are what the ' +
      'messages carry in the chat; not all of it was necessarily ' +
      'stored on this phone, so it is not counted in the phone total.',
    remote: 'Not saved on this phone — its size is shown for ' +
      'information and is not counted as phone storage.'
  };

  /* ---------------- pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function asArray(v) { return Array.isArray(v) ? v : []; }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function str(v) { return typeof v === 'string' ? v : ''; }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n % 1024 === 0 ? 0 : 1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1) + ' MB';
    return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  /* Mirror of app.js safeFileName — keep in sync; the saved name in
   * Documents/Ksri was produced by that function. */
  function safeFileName(name) {
    var n = String(name || 'file').replace(/[^A-Za-z0-9._\- ]/g, '_').replace(/^\.+/, '').trim();
    if (!n) n = 'file';
    return n.slice(0, 120);
  }

  /* Decoded byte length of a base64 dataUrl (the size of the file
   * auto-save writes), or 0 when it is not a base64 dataUrl. */
  function decodedDataUrlBytes(dataUrl) {
    var s = str(dataUrl);
    var comma = s.indexOf(',');
    if (s.indexOf('data:') !== 0 || comma < 0) return 0;
    if (s.slice(0, comma).indexOf(';base64') === -1) return 0;
    var b64 = s.slice(comma + 1);
    if (!b64) return 0;
    var pad = 0;
    if (b64.charAt(b64.length - 1) === '=') pad++;
    if (b64.length > 1 && b64.charAt(b64.length - 2) === '=') pad++;
    return Math.max(0, Math.floor(b64.length * 3 / 4) - pad);
  }

  /* Stored size of the inline copy on this phone: the dataUrl
   * string itself sits in ksri_v1 / the Firestore doc, so its
   * length is the honest local figure (not the decoded size). */
  function inlineBytes(m) {
    if (m && typeof m._inlineBytes === 'number') return num(m._inlineBytes);
    return str(m && m.dataUrl).length;
  }

  function isMediaMessage(m) {
    if (!m || m.deleted || m._hiddenForMe || m.viewOnce) return false;
    if (m.id === 'preview' || m.pendingUpload) return false;
    return m.type === 'image' || m.type === 'video' ||
      m.type === 'file' || m.type === 'voice';
  }

  /* Mutually-exclusive breakdown bucket. A file that is an image
   * counts as a photo and a video file as a video (as in the chat
   * media gallery); audio files stay Files — Voice notes means
   * type:'voice' only. */
  function classifyMessage(m) {
    if (!isMediaMessage(m)) return null;
    if (m.type === 'voice') return 'voice';
    if (m.type === 'image') return 'photos';
    if (m.type === 'video') return 'videos';
    if (m.fileKind === 'image') return 'photos';
    if (m.fileKind === 'video') return 'videos';
    return 'files';
  }

  function typeForFileName(name) {
    var ext = str(name).toLowerCase().split('.').pop();
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif'].indexOf(ext) !== -1) return 'photos';
    if (['mp4', 'mov', 'webm', 'mkv', 'avi', '3gp', 'm4v'].indexOf(ext) !== -1) return 'videos';
    return 'files';
  }

  /* The name auto-save / manual save / P2P save would have used in
   * Documents/Ksri, or null when this message is never saved there
   * (voice notes, stickers, view-once). Mirrors attachmentOf +
   * maybeAutoSaveFile + saveP2pBlob naming in app.js. */
  function expectedSavedName(m) {
    if (!m || m.viewOnce || m.sticker) return null;
    if (m.type !== 'image' && m.type !== 'video' && m.type !== 'file') return null;
    if (!m.dataUrl && !m.fileUrl && !m.p2pTransferId && !m.p2pGroupId &&
        typeof m._inlineBytes !== 'number') return null;
    return safeFileName(m.fileName ||
      (m.type === 'image' ? 'photo.jpg' : m.type === 'video' ? 'video.mp4' : 'file'));
  }

  /* Expected saved-file size: the declared fileSize, else the
   * decoded inline bytes (what auto-save writes). 0 = unknown. */
  function expectedSavedSize(m) {
    if (num(m && m.fileSize)) return num(m.fileSize);
    return decodedDataUrlBytes(m && m.dataUrl);
  }

  function isBackupFileName(name) {
    return /^ksri-backup-/i.test(str(name));
  }

  function messageLabel(m, type) {
    if (m.fileName) return m.fileName;
    if (m.sticker) return 'Sticker';
    if (type === 'photos') return 'Photo';
    if (type === 'videos') return 'Video';
    if (type === 'voice') return 'Voice note' +
      (num(m.voiceSecs) ? ' (' + Math.round(num(m.voiceSecs)) + 's)' : '');
    return 'File';
  }

  /* Normalise a raw Firestore doc from loadChatMedia into the local
   * message shape, measuring then STRIPPING the dataUrl so a scan
   * of 60 photos does not pin tens of MB in memory. Returns null
   * for anything that must not be listed (deleted, deleted-for-me,
   * view-once, non-media). */
  function normalizeScannedDoc(d, myUidValue) {
    if (!isObj(d) || !d._id) return null;
    if (d.deleted || d.viewOnce) return null;
    if (myUidValue && Array.isArray(d.deletedFor) &&
        d.deletedFor.indexOf(myUidValue) !== -1) return null;
    var t = d.createdAt;
    var time = 0;
    if (t && typeof t.toMillis === 'function') time = t.toMillis();
    else if (typeof t === 'number') time = t;
    var m = {
      id: d._id, senderId: d.senderId || null,
      from: (myUidValue && d.senderId === myUidValue) ? 'me' : 'other',
      text: d.text || '', time: time, type: d.type || 'text',
      fileName: d.fileName || null, fileSize: num(d.fileSize),
      fileType: d.fileType || '', fileKind: d.fileKind || null,
      fileUrl: d.fileUrl || null, voiceSecs: d.voiceSecs || null,
      p2pTransferId: d.p2pTransferId || null, p2pGroupId: d.p2pGroupId || null,
      sticker: !!d.sticker, viewOnce: false, deleted: false,
      _inlineBytes: str(d.dataUrl).length,
      _decodedBytes: decodedDataUrlBytes(d.dataUrl)
    };
    return isMediaMessage(m) ? m : null;
  }

  /* Match Documents/Ksri inventory files to message claims.
   * claims: [{key, name, size}] (size 0 = unknown).
   * inventory: [{name, size, mtime}].
   * A match needs exact name, exact size when the size is known,
   * and uniqueness on BOTH sides — two messages claiming one
   * photo.jpg, or two same-name files, stay unmatched rather than
   * attributing (and later moving) a file on a guess.
   * Returns { matched: {claimKey: file}, unmatchedFiles: [file],
   *           ambiguousNames: {name: true} }. */
  function matchInventory(claims, inventory) {
    var files = asArray(inventory).filter(function (f) {
      return f && f.name && !isBackupFileName(f.name);
    });
    var byName = {};
    files.forEach(function (f) {
      (byName[f.name] = byName[f.name] || []).push(f);
    });
    var candidates = {};   /* claimKey -> [file] */
    var claimants = {};    /* file name -> [claimKey] */
    asArray(claims).forEach(function (c) {
      if (!c || !c.name) return;
      var list = (byName[c.name] || []).filter(function (f) {
        return !c.size || num(f.size) === c.size;
      });
      candidates[c.key] = list;
      list.forEach(function (f) {
        (claimants[f.name] = claimants[f.name] || []).push(c.key);
      });
    });
    var matched = {};
    var matchedFiles = {};
    var ambiguousNames = {};
    Object.keys(candidates).forEach(function (key) {
      var list = candidates[key];
      if (list.length === 1 && (claimants[list[0].name] || []).length === 1) {
        matched[key] = list[0];
        matchedFiles[list[0].name] = true;
      } else if (list.length) {
        list.forEach(function (f) { ambiguousNames[f.name] = true; });
      }
    });
    return {
      matched: matched,
      unmatchedFiles: files.filter(function (f) { return !matchedFiles[f.name]; }),
      ambiguousNames: ambiguousNames
    };
  }

  /* Match a saved copy to a gallery (MediaStore) item from the
   * media-cleaner listBiggest result, so it can move through
   * moveToDeleteFolder. Exact name + exact size + a Ksri folder in
   * the path (never KsriDelete) + matching kind, unique or null. */
  function matchMediaStore(savedName, savedSize, type, mediaItems) {
    var wantKind = type === 'photos' ? 'image' : type === 'videos' ? 'video' : null;
    if (!wantKind || !savedName) return null;
    var hits = asArray(mediaItems).filter(function (it) {
      if (!it || it.kind !== wantKind || it.name !== savedName) return false;
      if (savedSize && num(it.size) !== savedSize) return false;
      var segs = str(it.path).replace(/\\/g, '/').toLowerCase()
        .split('/').filter(function (s) { return s; });
      if (segs.indexOf('ksridelete') !== -1) return false;
      return segs.indexOf('ksri') !== -1;
    });
    return hits.length === 1 ? { id: hits[0].id, kind: hits[0].kind } : null;
  }

  function emptyBreakdown() {
    var b = {};
    TYPES.forEach(function (t) {
      b[t] = { count: 0, onPhoneBytes: 0, scannedBytes: 0, remoteBytes: 0 };
    });
    return b;
  }

  /* Build the item list.
   * chats: state.chats-shaped [{id, name, real, isGroup, messages}]
   * opts: {
   *   inventory: [{name,size,mtime}] | null (null = listing unavailable),
   *   savedIds: {msgId: true} (ksri_saved_files),
   *   mediaItems: listBiggest items | [],
   *   scannedByChat: {chatId: [normalised messages]},
   *   myUid: string | null
   * }
   * Item: {key, chatId, chatName, msgId, type, label, time, mine,
   *        source: 'local'|'scan'|'saved-file', copies: [...],
   *        onPhoneBytes, scannedBytes, remoteBytes}
   * Copy: {kind: 'inline'|'saved'|'remote', bytes, measured:
   *        'exact'|'estimate'|'unknown', clear:
   *        'remove-for-me'|'move-file'|'none', name?, mediaRef?,
   *        note?} */
  function buildItems(chats, opts) {
    opts = opts || {};
    var inventory = Array.isArray(opts.inventory) ? opts.inventory : null;
    var savedIds = isObj(opts.savedIds) ? opts.savedIds : {};
    var mediaItems = asArray(opts.mediaItems);
    var scannedByChat = isObj(opts.scannedByChat) ? opts.scannedByChat : {};

    /* First pass: collect message entries + saved-file claims so
     * inventory matching sees every claimant before deciding. */
    var entries = [];
    asArray(chats).forEach(function (chat) {
      if (!chat || !chat.id) return;
      var seen = {};
      var add = function (m, source) {
        var type = classifyMessage(m);
        if (!type || seen[m.id]) return;
        seen[m.id] = true;
        entries.push({
          chat: chat, m: m, type: type, source: source,
          key: chat.id + '|' + m.id,
          savedName: expectedSavedName(m),
          savedSize: expectedSavedSize(m) ||
            (typeof m._decodedBytes === 'number' ? m._decodedBytes : 0)
        });
      };
      asArray(chat.messages).forEach(function (m) { add(m, 'local'); });
      asArray(scannedByChat[chat.id]).forEach(function (m) { add(m, 'scan'); });
    });

    var claims = entries.filter(function (e) { return e.savedName; })
      .map(function (e) {
        return { key: e.key, name: e.savedName, size: e.savedSize };
      });
    var match = inventory
      ? matchInventory(claims, inventory)
      : { matched: {}, unmatchedFiles: [], ambiguousNames: {} };

    var items = entries.map(function (e) {
      var m = e.m;
      var copies = [];
      var onPhone = 0, scanned = 0, remote = 0;
      var inBytes = inlineBytes(m);
      if (inBytes > 0) {
        copies.push({
          kind: 'inline', bytes: inBytes, measured: 'exact',
          clear: 'remove-for-me',
          note: e.source === 'scan'
            ? 'Inside the message in chat history'
            : 'Inside the message, in Ksri app data on this phone'
        });
        if (e.source === 'scan') scanned += inBytes; else onPhone += inBytes;
      }
      var savedFile = match.matched[e.key] || null;
      if (savedFile) {
        copies.push({
          kind: 'saved', bytes: num(savedFile.size), measured: 'exact',
          clear: 'move-file', name: savedFile.name,
          mediaRef: matchMediaStore(savedFile.name, num(savedFile.size),
            e.type, mediaItems),
          note: 'Saved file in ' + SAVED_FOLDER
        });
        onPhone += num(savedFile.size);
      } else if (e.savedName && savedIds[m.id]) {
        /* Ksri recorded saving it, but the file could not be
         * located/matched in the folder listing — estimate only,
         * and no move is offered for a file we cannot point at. */
        var est = e.savedSize;
        copies.push({
          kind: 'saved', bytes: est,
          measured: est ? 'estimate' : 'unknown', clear: 'none',
          name: e.savedName,
          note: inventory
            ? 'Ksri saved this before, but it was not matched in the ' +
              SAVED_FOLDER + ' listing (moved, renamed, or name clash)'
            : 'Saved in ' + SAVED_FOLDER +
              ' (folder could not be listed on this device)'
        });
        if (e.source === 'scan') scanned += est; else onPhone += est;
      }
      if (!inBytes && !savedFile && m.fileUrl) {
        var rBytes = num(m.fileSize);
        copies.push({
          kind: 'remote', bytes: rBytes,
          measured: rBytes ? 'exact' : 'unknown', clear: 'none',
          note: WORDING.remote
        });
        remote += rBytes;
      }
      if (!copies.length) {
        /* e.g. a direct-transfer file that was never saved here:
         * known size, nothing on this phone to clear. */
        var pBytes = num(m.fileSize);
        copies.push({
          kind: 'remote', bytes: pBytes,
          measured: pBytes ? 'exact' : 'unknown', clear: 'none',
          note: (m.p2pTransferId || m.p2pGroupId)
            ? 'Direct-transfer file — no saved copy found on this phone'
            : WORDING.remote
        });
        remote += pBytes;
      }
      return {
        key: e.key, chatId: e.chat.id, chatName: e.chat.name || 'Chat',
        msgId: m.id, type: e.type, label: messageLabel(m, e.type),
        time: num(m.time), mine: m.from === 'me' ||
          (!!opts.myUid && m.senderId === opts.myUid),
        source: e.source, chatReal: !!e.chat.real,
        copies: copies, onPhoneBytes: onPhone,
        scannedBytes: scanned, remoteBytes: remote
      };
    });

    /* Unmatched saved files: their own pile, never guessed into a
     * chat. Backups are excluded from listing entirely. */
    match.unmatchedFiles.forEach(function (f) {
      var type = typeForFileName(f.name);
      items.push({
        key: UNMATCHED_ID + '|' + f.name, chatId: UNMATCHED_ID,
        chatName: SAVED_FOLDER + ' — not matched to a loaded chat',
        msgId: null, type: type, label: f.name,
        time: num(f.mtime), mine: false, source: 'saved-file',
        chatReal: false,
        copies: [{
          kind: 'saved', bytes: num(f.size), measured: 'exact',
          clear: 'move-file', name: f.name,
          mediaRef: matchMediaStore(f.name, num(f.size), type, mediaItems),
          note: match.ambiguousNames[f.name]
            ? 'Saved file in ' + SAVED_FOLDER +
              ' (more than one message could own this name, so it is not attributed to a chat)'
            : 'Saved file in ' + SAVED_FOLDER +
              ' (its message is not loaded, or it was saved another way)'
        }],
        onPhoneBytes: num(f.size), scannedBytes: 0, remoteBytes: 0
      });
    });
    return items;
  }

  /* Per-chat totals, biggest on-phone pile first. */
  function aggregateChats(chats, items) {
    var byId = {};
    asArray(chats).forEach(function (chat) {
      if (!chat || !chat.id) return;
      byId[chat.id] = {
        chatId: chat.id, name: chat.name || 'Chat',
        isGroup: !!chat.isGroup, real: !!chat.real,
        loadedMessages: asArray(chat.messages).filter(function (m) {
          return m && m.id !== 'preview';
        }).length,
        itemCount: 0, onPhoneBytes: 0, scannedBytes: 0, remoteBytes: 0,
        breakdown: emptyBreakdown()
      };
    });
    asArray(items).forEach(function (it) {
      if (!byId[it.chatId]) {
        byId[it.chatId] = {
          chatId: it.chatId, name: it.chatName, isGroup: false,
          real: false, loadedMessages: 0, itemCount: 0,
          onPhoneBytes: 0, scannedBytes: 0, remoteBytes: 0,
          breakdown: emptyBreakdown()
        };
      }
      var row = byId[it.chatId];
      row.itemCount++;
      row.onPhoneBytes += it.onPhoneBytes;
      row.scannedBytes += it.scannedBytes;
      row.remoteBytes += it.remoteBytes;
      var b = row.breakdown[it.type];
      if (b) {
        b.count++;
        b.onPhoneBytes += it.onPhoneBytes;
        b.scannedBytes += it.scannedBytes;
        b.remoteBytes += it.remoteBytes;
      }
    });
    return Object.keys(byId).map(function (id) { return byId[id]; })
      .sort(function (a, b) {
        if (b.onPhoneBytes !== a.onPhoneBytes) return b.onPhoneBytes - a.onPhoneBytes;
        if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
        return String(a.name).localeCompare(String(b.name));
      });
  }

  function selectionTotals(items, selected) {
    var totals = { count: 0, onPhoneBytes: 0, scannedBytes: 0, remoteBytes: 0 };
    asArray(items).forEach(function (it) {
      if (!selected || !selected[it.key]) return;
      totals.count++;
      totals.onPhoneBytes += it.onPhoneBytes;
      totals.scannedBytes += it.scannedBytes;
      totals.remoteBytes += it.remoteBytes;
    });
    return totals;
  }

  /* The clear plan for a selection. Pure: decides WHAT would happen
   * under each mode; execution lives in the UI layer.
   * opts: {allFilesAccess: true|false|null, hasMediaCleaner,
   *        hasFilesystem} */
  function buildClearPlan(items, selected, opts) {
    opts = opts || {};
    var plan = {
      moveMedia: [],       /* via media-cleaner moveToDeleteFolder */
      moveDocuments: [],   /* verified rename, All-files only */
      blockedMove: [],     /* saved file we cannot move yet */
      removeForMe: [],     /* delete-for-me message removals */
      moveBytes: 0, blockedBytes: 0, removeBytes: 0,
      mode: 'unavailable', wording: WORDING
    };
    asArray(items).forEach(function (it) {
      if (!selected || !selected[it.key]) return;
      var inlineLocalBytes = 0;
      it.copies.forEach(function (copy) {
        if (copy.kind === 'saved' && copy.clear === 'move-file') {
          var entry = {
            key: it.key, chatId: it.chatId, label: it.label,
            name: copy.name, bytes: copy.bytes, mediaRef: copy.mediaRef || null
          };
          if (copy.mediaRef && opts.hasMediaCleaner) {
            plan.moveMedia.push(entry); plan.moveBytes += copy.bytes;
          } else if (opts.allFilesAccess === true && opts.hasFilesystem) {
            plan.moveDocuments.push(entry); plan.moveBytes += copy.bytes;
          } else {
            entry.reason = !opts.hasFilesystem && !opts.hasMediaCleaner
              ? 'Moving saved files needs the installed Android app'
              : 'Needs All-files access to move this file to ' + DELETE_FOLDER;
            plan.blockedMove.push(entry); plan.blockedBytes += copy.bytes;
          }
        }
        if (copy.kind === 'inline' && it.source === 'local') {
          inlineLocalBytes += copy.bytes;
        }
      });
      if (it.msgId) {
        plan.removeForMe.push({
          key: it.key, chatId: it.chatId, msgId: it.msgId,
          label: it.label, source: it.source, chatReal: it.chatReal,
          bytesFreed: inlineLocalBytes
        });
        plan.removeBytes += inlineLocalBytes;
      }
    });
    if (plan.moveMedia.length) {
      plan.mode = opts.allFilesAccess === true ? 'automatic' : 'approval';
    } else if (plan.moveDocuments.length) {
      plan.mode = 'automatic';
    } else if (plan.blockedMove.length) {
      plan.mode = 'needs-all-files';
    }
    return plan;
  }

  function planModeText(plan) {
    if (!plan) return '';
    if (plan.mode === 'automatic') {
      return 'Moves are automatic — All-files access is on, so no ' +
        'approval dialog is needed.';
    }
    if (plan.mode === 'approval') {
      return 'Android will ask your approval in one dialog before ' +
        'the gallery files move.';
    }
    if (plan.mode === 'needs-all-files') {
      return 'These saved files need All-files access before Ksri ' +
        'can move them to ' + DELETE_FOLDER + '.';
    }
    return '';
  }

  /* ---------------- UI layer (browser only) ----------------
   * Everything below touches window/document only when called, so
   * requiring this file in Node is safe. */

  var SM = null; /* session state while the screen is open */
  var cache = null; /* {at, inventory, inventoryError, mediaItems,
                       allFilesAccess, allFilesSupported, photoAccess} */

  function W() { return global; }
  function appState() { return W().state || null; }
  function esc(s) {
    if (typeof W().esc === 'function') return W().esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(name) {
    return typeof W().ic === 'function' ? W().ic(name) : '';
  }
  function toast(msg) { if (typeof W().toast === 'function') W().toast(msg); }
  function toastError(msg) {
    if (typeof W().toastError === 'function') W().toastError(msg); else toast(msg);
  }
  function fmt(bytes) {
    return typeof W().formatFileSize === 'function' && bytes < 1024 * 1024 * 1024
      ? W().formatFileSize(bytes) : formatBytes(bytes);
  }
  function plugin(name) {
    return typeof W().getCapacitorPlugin === 'function'
      ? W().getCapacitorPlugin(name) : null;
  }
  function isNative() {
    return typeof W().isNativeApp === 'function' ? !!W().isNativeApp() : false;
  }
  function myUid() {
    var F = W().KsriFirebase;
    return F && F.user ? F.user.uid : null;
  }
  function dateLabel(time) {
    if (!time) return '';
    try { return new Date(time).toLocaleDateString(); } catch (e) { return ''; }
  }

  function screenEl() {
    if (typeof document === 'undefined') return null;
    var el = document.getElementById('storage-screen');
    if (!el) {
      el = document.createElement('div');
      el.id = 'storage-screen';
      el.className = 'dupclean-screen storage-screen hidden';
      (document.getElementById('app') || document.body).appendChild(el);
    }
    return el;
  }

  function freshSession() {
    return {
      view: 'list',           /* list | chat | confirm | result */
      chatId: null, tab: 'all', showLimit: SHOW_LIMIT,
      selected: {}, items: [], rows: [], shown: [],
      loading: true, error: '',
      inventory: null, inventoryError: '', mediaItems: [],
      allFilesAccess: null, allFilesSupported: null, photoAccess: null,
      scans: {},              /* chatId|kind -> {nextBefore,hasMore,scanned,loading,error,done} */
      scannedByChat: {},      /* chatId -> [normalised messages] */
      plan: null, working: '', result: null
    };
  }

  function rebuild() {
    var st = appState();
    var chats = st && Array.isArray(st.chats) ? st.chats : [];
    var savedIds = {};
    try {
      if (typeof W().loadSavedFileIds === 'function') savedIds = W().loadSavedFileIds() || {};
    } catch (e) { savedIds = {}; }
    SM.items = buildItems(chats, {
      inventory: SM.inventory, savedIds: savedIds,
      mediaItems: SM.mediaItems, scannedByChat: SM.scannedByChat,
      myUid: myUid()
    });
    SM.rows = aggregateChats(chats, SM.items);
    /* Drop selections that no longer exist (e.g. after a clear). */
    var alive = {};
    SM.items.forEach(function (it) { alive[it.key] = true; });
    Object.keys(SM.selected).forEach(function (k) {
      if (!alive[k]) delete SM.selected[k];
    });
  }

  function fetchInventory(force) {
    var now = Date.now();
    if (!force && cache && now - cache.at < CACHE_TTL_MS) {
      SM.inventory = cache.inventory;
      SM.inventoryError = cache.inventoryError;
      SM.mediaItems = cache.mediaItems;
      SM.allFilesAccess = cache.allFilesAccess;
      SM.allFilesSupported = cache.allFilesSupported;
      SM.photoAccess = cache.photoAccess;
      SM.loading = false;
      rebuild(); render();
      return Promise.resolve();
    }
    SM.loading = true; render();
    var fs = plugin('Filesystem');
    var cleaner = plugin('KsriMediaCleaner');
    var jobs = [];

    if (isNative() && fs && fs.readdir) {
      jobs.push(fs.readdir({ path: 'Ksri', directory: 'DOCUMENTS' })
        .then(function (res) {
          SM.inventory = asArray(res && res.files)
            .filter(function (f) { return f && f.type === 'file' && f.name; })
            .map(function (f) {
              return { name: f.name, size: num(f.size), mtime: num(f.mtime) };
            });
          SM.inventoryError = '';
        }).catch(function () {
          /* Folder may simply not exist yet (nothing ever saved). */
          SM.inventory = [];
          SM.inventoryError = 'The ' + SAVED_FOLDER +
            ' folder could not be listed — it may not exist yet, ' +
            'or Android refused access. Saved-file sizes below are ' +
            'estimates where shown.';
        }));
    } else {
      SM.inventory = null;
      SM.inventoryError = 'Saved files in ' + SAVED_FOLDER +
        ' can only be listed in the installed Android app.';
    }

    if (cleaner && cleaner.checkAllFilesAccess) {
      jobs.push(cleaner.checkAllFilesAccess().then(function (res) {
        SM.allFilesAccess = !!(res && res.granted);
        SM.allFilesSupported = !res || res.supported !== false;
      }).catch(function () {
        SM.allFilesAccess = false; SM.allFilesSupported = false;
      }));
    } else {
      SM.allFilesAccess = false; SM.allFilesSupported = false;
    }

    /* Gallery match list: only when photo access is ALREADY there —
     * opening this screen never prompts. listBiggest is capped at
     * 200 natively, so a saved photo/video outside the top 200
     * simply falls back to the All-files rename path / blocked. */
    SM.mediaItems = [];
    if (cleaner && cleaner.checkPhotoAccess && cleaner.listBiggest) {
      jobs.push(cleaner.checkPhotoAccess().then(function (res) {
        SM.photoAccess = res && res.state;
        if (SM.photoAccess !== 'granted' && SM.photoAccess !== 'partial') return null;
        return cleaner.listBiggest({ limit: 200 }).then(function (r) {
          SM.mediaItems = asArray(r && r.items);
        }).catch(function () { SM.mediaItems = []; });
      }).catch(function () { SM.photoAccess = null; }));
    }

    return Promise.all(jobs).then(function () {
      if (!SM) return;
      SM.loading = false;
      cache = {
        at: Date.now(), inventory: SM.inventory,
        inventoryError: SM.inventoryError, mediaItems: SM.mediaItems,
        allFilesAccess: SM.allFilesAccess,
        allFilesSupported: SM.allFilesSupported,
        photoAccess: SM.photoAccess
      };
      rebuild(); render();
    });
  }

  function headHtml(title, subtitle, backFn) {
    return '<header class="learn-head"><button class="icon-btn" onclick="' +
      backFn + '">' + ic('back') + '</button>' +
      '<div class="learn-head-info"><b>' + esc(title) + '</b>' +
      '<span class="muted small">' + esc(subtitle) + '</span></div></header>';
  }

  function breakdownText(b) {
    return TYPES.filter(function (t) { return b[t].count > 0; })
      .map(function (t) {
        return TYPE_LABELS[t] + ' ' + b[t].count + ' · ' + fmt(b[t].onPhoneBytes);
      }).join('  ·  ');
  }

  function renderList() {
    var total = SM.rows.reduce(function (s, r) { return s + r.onPhoneBytes; }, 0);
    var body = '<div class="learn-entry"><div class="t">' + fmt(total) +
      ' measured on this phone</div><div class="m">' + esc(WORDING.scope) +
      '</div><div class="m">' + esc(WORDING.thisPhoneOnly) + '</div>' +
      (SM.loading ? '<div class="m">Listing saved files…</div>' : '') +
      (SM.inventoryError ? '<div class="m">' + esc(SM.inventoryError) + '</div>' : '') +
      '<button class="btn-outline" onclick="storageRefresh()">' +
      ic('refresh') + ' Refresh</button></div>';
    if (!SM.rows.length || !SM.items.length) {
      body += '<div class="learn-entry"><div class="t">No chat media found</div>' +
        '<div class="m">No photos, videos, files or voice notes in the ' +
        'chats loaded on this phone, and no saved files matched.</div></div>';
    }
    body += SM.rows.filter(function (r) { return r.itemCount > 0; })
      .map(function (r, i) {
        return '<button class="cleanup-card" onclick="storageOpenChatIdx(' +
          SM.rows.indexOf(r) + ')">' +
          '<span class="cleanup-card-icon">' + ic(r.chatId === UNMATCHED_ID ? 'archive' : r.isGroup ? 'users' : 'chat') + '</span>' +
          '<span class="cleanup-card-text"><span class="t">' + esc(r.name) + '</span>' +
          '<span class="m">' + r.itemCount + ' item' + (r.itemCount === 1 ? '' : 's') +
          ' · ' + fmt(r.onPhoneBytes) + ' on this phone' +
          (r.scannedBytes ? ' · ' + fmt(r.scannedBytes) + ' found in older history' : '') +
          (r.remoteBytes ? ' · ' + fmt(r.remoteBytes) + ' not saved here' : '') + '</span>' +
          '<span class="m">' + esc(breakdownText(r.breakdown)) + '</span>' +
          (r.chatId !== UNMATCHED_ID
            ? '<span class="m">From ' + r.loadedMessages + ' loaded message' +
              (r.loadedMessages === 1 ? '' : 's') + ' — older media is not counted yet</span>'
            : '') +
          '</span></button>';
      }).join('');
    body += '<div class="learn-entry"><div class="m">' + esc(WORDING.moveOnly) +
      '</div></div>';
    return headHtml('Chat storage', 'Biggest chats first — this phone only',
      'closeStorageManager()') + '<div class="learn-body">' + body + '</div>';
  }

  function chatItems() {
    return SM.items.filter(function (it) { return it.chatId === SM.chatId; })
      .sort(function (a, b) {
        var d = (b.onPhoneBytes + b.scannedBytes) - (a.onPhoneBytes + a.scannedBytes);
        return d || (b.time - a.time);
      });
  }

  function scanState(kind) {
    return SM.scans[SM.chatId + '|' + kind] || null;
  }

  function renderChat() {
    var row = SM.rows.filter(function (r) { return r.chatId === SM.chatId; })[0];
    var all = chatItems();
    var shown = SM.tab === 'all' ? all
      : all.filter(function (it) { return it.type === SM.tab; });
    SM.shown = shown;
    var totals = selectionTotals(SM.items, SM.selected);
    var body = '';

    body += '<div class="dup-sensitivity">' +
      [['all', 'All']].concat(TYPES.map(function (t) { return [t, TYPE_LABELS[t]]; }))
        .map(function (t) {
          var n = t[0] === 'all' ? all.length
            : all.filter(function (it) { return it.type === t[0]; }).length;
          return '<button class="chip' + (SM.tab === t[0] ? ' active' : '') +
            '" onclick="storageSetTab(\'' + t[0] + '\')">' + t[1] +
            ' (' + n + ')</button>';
        }).join('') + '</div>';

    if (shown.length) {
      body += '<div class="dup-sensitivity"><span class="muted small">' +
        totals.count + ' selected · ' + fmt(totals.onPhoneBytes) + ' on this phone' +
        (totals.scannedBytes ? ' · ' + fmt(totals.scannedBytes) + ' in older history' : '') +
        '</span>' +
        (SM.tab !== 'all'
          ? '<button class="chip" onclick="storageSelectType()">Select all ' +
            esc(TYPE_LABELS[SM.tab].toLowerCase()) + '</button>' : '') +
        '<button class="chip" onclick="storageSelectShown()">Select all shown</button>' +
        '<button class="chip" onclick="storageClearSelection()">Clear</button></div>';
    }

    var visible = shown.slice(0, SM.showLimit);
    body += visible.map(function (it, i) {
      var selected = !!SM.selected[it.key];
      var copyLines = it.copies.map(function (copy) {
        var tag = copy.kind === 'saved' && copy.clear === 'move-file'
          ? 'Move to ' + DELETE_FOLDER
          : copy.kind === 'inline' ? 'Delete for me'
          : copy.kind === 'remote' ? 'Not on this phone' : 'Cannot move yet';
        return '<div class="m">' + esc(copy.note) + ' — ' +
          (copy.measured === 'unknown' ? 'size unknown'
            : (copy.measured === 'estimate' ? 'about ' : '') + fmt(copy.bytes)) +
          ' · ' + esc(tag) + '</div>';
      }).join('');
      return '<div class="cleanup-row' + (selected ? ' selected' : '') + '">' +
        '<button class="cleanup-check" aria-label="Select" onclick="storageToggleItem(' + i + ')">' +
        (selected ? ic('check') : '') + '</button>' +
        '<div class="cleanup-thumb empty">' +
        ic(it.type === 'photos' ? 'image' : it.type === 'videos' ? 'video' :
           it.type === 'voice' ? 'mic' : 'file') + '</div>' +
        '<div class="cleanup-row-text"><div class="t">' + esc(it.label) + '</div>' +
        '<div class="m">' + esc(TYPE_LABELS[it.type]) +
        (it.time ? ' · ' + esc(dateLabel(it.time)) : '') +
        (it.mine ? ' · sent by you' : '') +
        (it.source === 'scan' ? ' · older history' : '') + '</div>' +
        copyLines + '</div></div>';
    }).join('');
    if (!shown.length) {
      body += '<div class="learn-entry"><div class="t">Nothing here yet</div>' +
        '<div class="m">No ' + (SM.tab === 'all' ? 'media' : TYPE_LABELS[SM.tab].toLowerCase()) +
        ' in the loaded part of this chat.</div></div>';
    }
    if (shown.length > visible.length) {
      body += '<button class="btn-outline" style="width:100%" onclick="storageShowMore()">Show more (' +
        (shown.length - visible.length) + ' more)</button>';
    }

    /* Older-history scan (bounded, explicit tap, one kind at a time). */
    if (SM.chatId !== UNMATCHED_ID && row && row.real) {
      if (SM.tab === 'voice') {
        body += '<div class="learn-entry"><div class="m">Older voice notes ' +
          'cannot be scanned from here — only the loaded ones above are ' +
          'counted. Open the chat and scroll up to load more history.</div></div>';
      } else if (SM.tab === 'all') {
        body += '<div class="learn-entry"><div class="m">To count older ' +
          'media, open Photos, Videos or Files and tap “Load older”. ' +
          'Each tap examines at most ' + SCAN_LIMIT + ' older messages, ' +
          'so it stays gentle on the free quota.</div></div>';
      } else {
        var kind = SM.tab === 'files' ? 'docs' : SM.tab;
        var scan = scanState(kind);
        body += '<div class="learn-entry">' +
          (scan && scan.scanned
            ? '<div class="m">Scanned ' + scan.scanned + ' older message' +
              (scan.scanned === 1 ? '' : 's') + ' for ' +
              TYPE_LABELS[SM.tab].toLowerCase() + ' so far. ' +
              esc(WORDING.scanned) + '</div>' : '') +
          (scan && scan.error
            ? '<div class="m">Could not scan older history: ' + esc(scan.error) +
              ' The loaded media above is still accurate.</div>' : '') +
          (scan && scan.done
            ? '<div class="m">Reached the start of this chat for ' +
              TYPE_LABELS[SM.tab].toLowerCase() + '.</div>'
            : '<button class="btn-outline" onclick="storageScanOlder()"' +
              (scan && scan.loading ? ' disabled' : '') + '>' +
              (scan && scan.loading ? 'Scanning older messages…'
                : scan && scan.scanned ? 'Load older still' : 'Load older ' +
                  TYPE_LABELS[SM.tab].toLowerCase()) + '</button>') +
          '</div>';
      }
    }

    var footer = totals.count
      ? '<div class="dup-footer"><button class="btn-primary" onclick="storageShowClearPlan()">' +
        ic('trash') + ' Clear ' + totals.count + ' selected (' +
        fmt(totals.onPhoneBytes) + ' on this phone)</button></div>'
      : '';
    return headHtml(row ? row.name : 'Chat',
      fmt(row ? row.onPhoneBytes : 0) + ' measured on this phone',
      'storageBackToList()') +
      '<div class="learn-body">' + body + footer + '</div>';
  }

  function currentPlan() {
    var cleaner = plugin('KsriMediaCleaner');
    var fs = plugin('Filesystem');
    return buildClearPlan(SM.items, SM.selected, {
      allFilesAccess: SM.allFilesAccess,
      hasMediaCleaner: !!(cleaner && cleaner.moveToDeleteFolder),
      hasFilesystem: !!(isNative() && fs && fs.rename)
    });
  }

  function planSection(title, lines, buttonHtml) {
    if (!lines.length && !buttonHtml) return '';
    return '<div class="learn-entry"><div class="t">' + esc(title) + '</div>' +
      lines.map(function (l) { return '<div class="m">' + l + '</div>'; }).join('') +
      (buttonHtml || '') + '</div>';
  }

  function renderConfirm() {
    /* Recomputed every render so returning from the All-files
     * Settings page (foreground re-check / Refresh) updates the
     * mode and blocked list without reselecting. */
    var plan = currentPlan();
    SM.plan = plan;
    var moveCount = plan.moveMedia.length + plan.moveDocuments.length;
    var body = '<div class="learn-entry"><div class="m">' +
      esc(WORDING.thisPhoneOnly) + '</div></div>';

    body += planSection(
      'Move saved files to ' + DELETE_FOLDER,
      moveCount ? [
        moveCount + ' file' + (moveCount === 1 ? '' : 's') + ' · ' + fmt(plan.moveBytes),
        esc(WORDING.moveOnly),
        esc(planModeText(plan)),
        'The messages stay in the chat; only the saved copies move. ' +
          'Inline copies inside messages are handled separately below.'
      ] : [],
      moveCount
        ? '<button class="btn-primary" onclick="storageExecuteMove()"' +
          (SM.working ? ' disabled' : '') + '>' +
          (SM.working === 'move' ? 'Moving…' : 'Move ' + moveCount +
            ' file' + (moveCount === 1 ? '' : 's') + ' to ' + DELETE_FOLDER) +
          '</button>' : '');

    body += planSection('Cannot move yet',
      plan.blockedMove.map(function (b) {
        return esc(b.label) + ' · ' + fmt(b.bytes) + ' — ' + esc(b.reason) + '.';
      }).concat(plan.blockedMove.length && SM.allFilesSupported !== false
        ? ['All-files access is a broad permission (full file access, ' +
           'not just photos). You can turn it off anytime in Android ' +
           'Settings; moves then use the approval dialog where possible.']
        : []),
      plan.blockedMove.length && SM.allFilesSupported !== false && isNative()
        ? '<button class="btn-outline" onclick="storageEnableAllFiles()">' +
          'Enable All-files access</button>' : '');

    body += planSection('Remove messages for me',
      plan.removeForMe.length ? [
        plan.removeForMe.length + ' message' +
          (plan.removeForMe.length === 1 ? '' : 's') +
          (plan.removeBytes
            ? ' · frees about ' + fmt(plan.removeBytes) + ' of Ksri app data on this phone'
            : ' · no inline media on this phone, so this frees no space here'),
        esc(WORDING.removeForMe),
        'Saved files in ' + SAVED_FOLDER + ' are not touched by this — ' +
          'move them above if you want them gone too.'
      ] : [],
      plan.removeForMe.length
        ? '<button class="btn-danger-outline" onclick="storageExecuteRemove()"' +
          (SM.working ? ' disabled' : '') + '>' +
          (SM.working === 'remove' ? 'Removing…' : 'Delete ' +
            plan.removeForMe.length + ' message' +
            (plan.removeForMe.length === 1 ? '' : 's') + ' for me') +
          '</button>' : '');

    if (!moveCount && !plan.blockedMove.length && !plan.removeForMe.length) {
      body += '<div class="learn-entry"><div class="t">Nothing to clear</div>' +
        '<div class="m">The selected items have no copy on this phone ' +
        'that Ksri can move or remove.</div></div>';
    }
    body += '<button class="btn-outline" style="width:100%" onclick="storageBackToChat()">Back</button>';
    return headHtml('Clear selected', 'Review first — nothing permanent',
      'storageBackToChat()') + '<div class="learn-body">' + body + '</div>';
  }

  function renderResult() {
    var r = SM.result || { lines: [], failures: [] };
    var body = '<div class="learn-entry"><div class="t">' +
      esc(r.title || 'Done') + '</div>' +
      r.lines.map(function (l) {
        return '<div class="m">' + esc(l) + '</div>';
      }).join('') + '</div>';
    if (r.failures.length) {
      body += '<div class="learn-entry"><div class="t">Could not finish ' +
        r.failures.length + ' item' + (r.failures.length === 1 ? '' : 's') +
        '</div>' + r.failures.map(function (f) {
          return '<div class="m">' + esc(f.label) + ' — ' + esc(f.reason) + '</div>';
        }).join('') + '</div>';
    }
    body += '<button class="btn-primary" onclick="storageBackToList()">Back to chat storage</button>';
    return headHtml('Chat storage', 'This phone only', 'storageBackToList()') +
      '<div class="learn-body">' + body + '</div>';
  }

  function render() {
    var el = screenEl();
    if (!el || !SM) return;
    el.innerHTML = SM.view === 'chat' ? renderChat()
      : SM.view === 'confirm' ? renderConfirm()
      : SM.view === 'result' ? renderResult()
      : renderList();
  }

  /* ---------------- handlers (window globals) ---------------- */

  var visibilityHooked = false;
  function openStorageManager() {
    SM = freshSession();
    if (!visibilityHooked && typeof document !== 'undefined' &&
        document.addEventListener) {
      visibilityHooked = true;
      document.addEventListener('visibilitychange', function () {
        /* Returning from Android Settings: pick up an All-files
         * grant (or photo-access change) without reopening. */
        if (SM && !document.hidden && !SM.working) {
          cache = null;
          fetchInventory(true);
        }
      });
    }
    var el = screenEl();
    if (!el) return;
    el.classList.remove('hidden');
    rebuild();
    render();
    fetchInventory(false);
  }

  function closeStorageManager() {
    SM = null;
    var el = screenEl();
    if (el) { el.classList.add('hidden'); el.innerHTML = ''; }
  }

  function storageManagerIsOpen() { return !!SM; }
  /* Android Back integration (app.js handleBackButton): step back
   * one view, or close from the list. Returns true when handled. */
  function storageManagerBack() {
    if (!SM) return false;
    if (SM.working) return true;
    if (SM.view === 'confirm') storageBackToChat();
    else if (SM.view === 'chat' || SM.view === 'result') storageBackToList();
    else closeStorageManager();
    return true;
  }

  function storageRefresh() {
    if (!SM) return;
    cache = null;
    fetchInventory(true);
  }

  function storageOpenChatIdx(i) {
    if (!SM || !SM.rows[i]) return;
    SM.chatId = SM.rows[i].chatId;
    SM.view = 'chat'; SM.tab = 'all'; SM.showLimit = SHOW_LIMIT;
    render();
    var el = screenEl(); if (el) el.scrollTop = 0;
  }

  function storageBackToList() {
    if (!SM) return;
    SM.view = 'list'; SM.chatId = null; SM.plan = null; SM.result = null;
    rebuild(); render();
  }

  function storageBackToChat() {
    if (!SM) return;
    SM.view = 'chat'; SM.plan = null;
    rebuild(); render();
  }

  function storageSetTab(tab) {
    if (!SM) return;
    SM.tab = tab; SM.showLimit = SHOW_LIMIT;
    render();
  }

  function storageToggleItem(i) {
    if (!SM || !SM.shown[i]) return;
    var key = SM.shown[i].key;
    if (SM.selected[key]) delete SM.selected[key];
    else SM.selected[key] = true;
    render();
  }

  function storageSelectShown() {
    if (!SM) return;
    SM.shown.slice(0, SM.showLimit).forEach(function (it) {
      SM.selected[it.key] = true;
    });
    render();
  }

  function storageSelectType() {
    if (!SM || SM.tab === 'all') return;
    chatItems().forEach(function (it) {
      if (it.type === SM.tab) SM.selected[it.key] = true;
    });
    render();
  }

  function storageClearSelection() {
    if (!SM) return;
    SM.selected = {};
    render();
  }

  function storageShowMore() {
    if (!SM) return;
    SM.showLimit += SHOW_LIMIT;
    render();
  }

  function storageShowClearPlan() {
    if (!SM) return;
    SM.plan = currentPlan();
    SM.view = 'confirm';
    render();
    var el = screenEl(); if (el) el.scrollTop = 0;
  }

  function storageEnableAllFiles() {
    var cleaner = plugin('KsriMediaCleaner');
    var fallback = 'Open Android Settings → Apps → Special app access → All files access → Ksri';
    if (!cleaner || !cleaner.openAllFilesAccessSettings) { toast(fallback); return; }
    cleaner.openAllFilesAccessSettings().then(function (res) {
      if (!res || !res.opened) toast(fallback);
      else toast('Turn on “Allow access to manage all files”, then come back and tap Refresh');
    }).catch(function () { toast(fallback); });
  }

  function storageScanOlder() {
    if (!SM || SM.tab === 'all' || SM.tab === 'voice') return;
    var kind = SM.tab === 'files' ? 'docs' : SM.tab;
    var key = SM.chatId + '|' + kind;
    var scan = SM.scans[key] ||
      (SM.scans[key] = { nextBefore: null, hasMore: true, scanned: 0,
        loading: false, error: '', done: false });
    if (scan.loading || scan.done) return;
    var F = W().KsriFirebase;
    if (!F || !F.loadChatMedia) {
      scan.error = 'Chat history is not available right now (offline?).';
      render(); return;
    }
    scan.loading = true; scan.error = '';
    render();
    var chatId = SM.chatId;
    F.loadChatMedia(chatId, kind, scan.nextBefore, SCAN_PAGE,
      { scanLimit: SCAN_LIMIT }).then(function (res) {
      if (!SM) return;
      scan.loading = false;
      scan.scanned += num(res && res.scanned);
      scan.nextBefore = res && res.nextBefore;
      scan.hasMore = !!(res && res.hasMore);
      scan.done = !scan.hasMore;
      var list = SM.scannedByChat[chatId] || (SM.scannedByChat[chatId] = []);
      var have = {};
      list.forEach(function (m) { have[m.id] = true; });
      asArray(res && res.docs).forEach(function (d) {
        var m = normalizeScannedDoc(d, myUid());
        if (m && !have[m.id]) { have[m.id] = true; list.push(m); }
      });
      rebuild(); render();
    }).catch(function (err) {
      if (!SM) return;
      scan.loading = false;
      scan.error = (err && err.message) || 'the scan failed.';
      render();
    });
  }

  /* Move one Documents/Ksri file to Pictures/KsriDelete by rename
   * (All-files access). Collision-safe name, then verified: the
   * destination exists with the same size and the source is gone.
   * Resolves {ok, destName} or {ok:false, reason} — never throws. */
  function moveDocumentsFile(fs, entry) {
    var destDir = DELETE_FOLDER;
    var ensureDir = fs.mkdir
      ? fs.mkdir({ path: destDir, directory: 'EXTERNAL_STORAGE', recursive: true })
          .catch(function () { /* may already exist */ })
      : Promise.resolve();
    return ensureDir.then(function () {
      return fs.readdir({ path: destDir, directory: 'EXTERNAL_STORAGE' })
        .then(function (res) {
          var taken = {};
          asArray(res && res.files).forEach(function (f) { taken[f.name] = true; });
          var name = entry.name;
          if (taken[name]) {
            var dot = name.lastIndexOf('.');
            var base = dot > 0 ? name.slice(0, dot) : name;
            var ext = dot > 0 ? name.slice(dot) : '';
            var n = 1;
            while (taken[base + ' (' + n + ')' + ext]) n++;
            name = base + ' (' + n + ')' + ext;
          }
          return name;
        }).catch(function () { return entry.name; });
    }).then(function (destName) {
      return fs.rename({
        from: 'Ksri/' + entry.name, to: destDir + '/' + destName,
        directory: 'DOCUMENTS', toDirectory: 'EXTERNAL_STORAGE'
      }).then(function () {
        return fs.stat({ path: destDir + '/' + destName, directory: 'EXTERNAL_STORAGE' })
          .then(function (st) {
            if (entry.bytes && num(st && st.size) !== entry.bytes) {
              return { ok: false, reason: 'moved copy size did not verify (' +
                fmt(num(st && st.size)) + ' vs ' + fmt(entry.bytes) +
                ') — check ' + DELETE_FOLDER + ' in your Files app' };
            }
            return fs.stat({ path: 'Ksri/' + entry.name, directory: 'DOCUMENTS' })
              .then(function () {
                return { ok: false, reason: 'a copy is still in ' + SAVED_FOLDER +
                  ' — check both folders in your Files app' };
              }).catch(function () { return { ok: true, destName: destName }; });
          }).catch(function () {
            return { ok: false, reason: 'could not verify the moved file in ' +
              DELETE_FOLDER + ' — check it in your Files app' };
          });
      }).catch(function (err) {
        return { ok: false, reason: 'Android refused the move' +
          (err && err.message ? ' (' + err.message + ')' : '') };
      });
    });
  }

  function storageExecuteMove() {
    if (!SM || SM.working) return;
    var plan = SM.plan || currentPlan();
    var cleaner = plugin('KsriMediaCleaner');
    var fs = plugin('Filesystem');
    SM.working = 'move';
    render();
    var lines = [], failures = [];
    var movedKeys = {};

    var mediaStep = Promise.resolve();
    if (plan.moveMedia.length) {
      if (!cleaner || !cleaner.moveToDeleteFolder) {
        plan.moveMedia.forEach(function (e) {
          failures.push({ label: e.label, reason: 'media mover not available in this build' });
        });
      } else {
        mediaStep = cleaner.moveToDeleteFolder({
          items: plan.moveMedia.map(function (e) { return e.mediaRef; })
        }).then(function (res) {
          res = res || {};
          var movedRefs = {};
          asArray(res.movedItems).forEach(function (m) {
            movedRefs[m.kind + ':' + m.id] = true;
          });
          if (!Object.keys(movedRefs).length) {
            asArray(res.moved).forEach(function (id) { movedRefs['image:' + id] = true; });
          }
          var failedRefs = {};
          asArray(res.failed).forEach(function (f) {
            failedRefs[f.kind + ':' + f.id] = f.reason || 'could not be moved';
          });
          var movedCount = 0, movedBytes = 0;
          plan.moveMedia.forEach(function (e) {
            var refKey = e.mediaRef.kind + ':' + e.mediaRef.id;
            if (movedRefs[refKey]) {
              movedKeys[e.key] = true; movedCount++; movedBytes += e.bytes;
            } else {
              failures.push({ label: e.label, reason: res.cancelled
                ? 'you declined the Android approval dialog, so it stayed where it was'
                : (failedRefs[refKey] || 'Android did not move it') });
            }
          });
          if (movedCount) {
            lines.push(movedCount + ' gallery file' + (movedCount === 1 ? '' : 's') +
              ' (' + fmt(movedBytes) + ') moved to ' + DELETE_FOLDER +
              (res.mode === 'automatic' ? ' automatically — no approval dialog was needed.'
                : res.mode === 'approval' ? ' after your approval.' : '.'));
          }
          if (res.mode === 'automatic') SM.allFilesAccess = true;
          else if (res.mode === 'approval' && SM.allFilesAccess === true) {
            SM.allFilesAccess = false;
          }
        }).catch(function (err) {
          plan.moveMedia.forEach(function (e) {
            failures.push({ label: e.label,
              reason: (err && err.message) || 'the move failed' });
          });
        });
      }
    }

    mediaStep.then(function () {
      var chain = Promise.resolve();
      var movedCount = 0, movedBytes = 0;
      plan.moveDocuments.forEach(function (entry) {
        chain = chain.then(function () {
          if (!fs || !fs.rename) {
            failures.push({ label: entry.label, reason: 'file mover not available in this build' });
            return null;
          }
          return moveDocumentsFile(fs, entry).then(function (r) {
            if (r.ok) {
              movedKeys[entry.key] = true;
              movedCount++; movedBytes += entry.bytes;
            } else {
              failures.push({ label: entry.label, reason: r.reason });
            }
          });
        });
      });
      return chain.then(function () {
        if (movedCount) {
          lines.push(movedCount + ' saved file' + (movedCount === 1 ? '' : 's') +
            ' (' + fmt(movedBytes) + ') moved from ' + SAVED_FOLDER +
            ' to ' + DELETE_FOLDER + '.');
        }
      });
    }).then(function () {
      if (!SM) return;
      SM.working = '';
      /* Selection is kept: after the inventory refresh the same
       * items show only their remaining copies, so the inline copy
       * can still be removed in a second step without reselecting. */
      if (!lines.length && !failures.length) lines.push('Nothing was moved.');
      lines.push('Review moved files in KsriDelete review (photos/videos) ' +
        'or in your Files app at ' + DELETE_FOLDER +
        ' — restore or permanently delete from there. ' + WORDING.thisPhoneOnly);
      SM.result = { title: 'Move finished', lines: lines, failures: failures };
      SM.view = 'result'; SM.plan = null;
      cache = null;
      fetchInventory(true).then(function () { if (SM) render(); });
      render();
    });
  }

  function storageExecuteRemove() {
    if (!SM || SM.working) return;
    var plan = SM.plan || currentPlan();
    if (!plan.removeForMe.length) return;
    SM.working = 'remove';
    render();
    var st = appState();
    var F = W().KsriFirebase;
    var removed = 0, freed = 0, syncPending = 0;
    var failures = [];
    plan.removeForMe.forEach(function (entry) {
      var chat = st && Array.isArray(st.chats)
        ? st.chats.filter(function (c) { return c.id === entry.chatId; })[0]
        : null;
      if (entry.chatReal) {
        if (F && F.deleteMessageForMe) {
          /* Same pattern as app.js deleteMessage: fire the
           * delete-for-me write and remove locally at once; the
           * write syncs when online. A late failure is reported,
           * never hidden. */
          var p = F.deleteMessageForMe(entry.chatId, entry.msgId);
          if (p && p.catch) {
            syncPending++;
            p.then(function () { syncPending--; }).catch(function () {
              syncPending--;
              toastError('One delete-for-me could not sync — it may ' +
                'reappear when you are back online');
            });
          }
        } else {
          failures.push({ label: entry.label,
            reason: 'chat service unavailable — message kept' });
          return;
        }
      }
      if (chat && Array.isArray(chat.messages)) {
        chat.messages = chat.messages.filter(function (m) {
          return m.id !== entry.msgId;
        });
      }
      if (SM.scannedByChat[entry.chatId]) {
        SM.scannedByChat[entry.chatId] =
          SM.scannedByChat[entry.chatId].filter(function (m) {
            return m.id !== entry.msgId;
          });
      }
      delete SM.selected[entry.key];
      removed++; freed += entry.bytesFreed;
    });
    if (typeof W().save === 'function') W().save();
    if (typeof W().renderChats === 'function') W().renderChats();
    if (typeof W().renderMessages === 'function') {
      try { W().renderMessages(); } catch (e) { /* chat may not be open */ }
    }
    SM.working = '';
    SM.result = {
      title: 'Removed for you',
      lines: [
        removed + ' message' + (removed === 1 ? '' : 's') +
          ' deleted for you on this phone' +
          (freed ? ' — about ' + fmt(freed) + ' of Ksri app data freed here' : '') + '.',
        WORDING.thisPhoneOnly,
        'Saved files in ' + SAVED_FOLDER + ' were not touched by this step.'
      ],
      failures: failures
    };
    SM.view = 'result'; SM.plan = null;
    rebuild(); render();
  }

  /* ---------------- exports ---------------- */

  var api = {
    DELETE_FOLDER: DELETE_FOLDER, SAVED_FOLDER: SAVED_FOLDER,
    UNMATCHED_ID: UNMATCHED_ID, TYPES: TYPES, TYPE_LABELS: TYPE_LABELS,
    WORDING: WORDING, SCAN_PAGE: SCAN_PAGE, SCAN_LIMIT: SCAN_LIMIT,
    formatBytes: formatBytes, safeFileName: safeFileName,
    decodedDataUrlBytes: decodedDataUrlBytes, inlineBytes: inlineBytes,
    isMediaMessage: isMediaMessage, classifyMessage: classifyMessage,
    typeForFileName: typeForFileName, expectedSavedName: expectedSavedName,
    expectedSavedSize: expectedSavedSize, isBackupFileName: isBackupFileName,
    normalizeScannedDoc: normalizeScannedDoc,
    matchInventory: matchInventory, matchMediaStore: matchMediaStore,
    buildItems: buildItems, aggregateChats: aggregateChats,
    selectionTotals: selectionTotals, buildClearPlan: buildClearPlan,
    planModeText: planModeText,
    openStorageManager: openStorageManager,
    closeStorageManager: closeStorageManager,
    storageManagerIsOpen: storageManagerIsOpen,
    storageManagerBack: storageManagerBack
  };
  global.KsriStorageManager = api;
  /* Inline-onclick handlers. */
  global.openStorageManager = openStorageManager;
  global.closeStorageManager = closeStorageManager;
  global.storageRefresh = storageRefresh;
  global.storageOpenChatIdx = storageOpenChatIdx;
  global.storageBackToList = storageBackToList;
  global.storageBackToChat = storageBackToChat;
  global.storageSetTab = storageSetTab;
  global.storageToggleItem = storageToggleItem;
  global.storageSelectShown = storageSelectShown;
  global.storageSelectType = storageSelectType;
  global.storageClearSelection = storageClearSelection;
  global.storageShowMore = storageShowMore;
  global.storageShowClearPlan = storageShowClearPlan;
  global.storageEnableAllFiles = storageEnableAllFiles;
  global.storageScanOlder = storageScanOlder;
  global.storageExecuteMove = storageExecuteMove;
  global.storageExecuteRemove = storageExecuteRemove;
  global.storageManagerIsOpen = storageManagerIsOpen;
  global.storageManagerBack = storageManagerBack;

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
