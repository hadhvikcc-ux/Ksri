// Real-mode runtime harness for Ksri (no network, no Firebase project).
// Stubs DOM/localStorage and a FAKE window.KsriFirebase implementing the
// same API as www/firebase.js, then boots app.js and walks the real flows.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('PASS', name); }
  else { failed++; console.log('FAIL', name); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeEl(id) {
  const cls = new Set();
  return {
    id, value: '', textContent: '', innerHTML: '',
    style: {}, dataset: {},
    // Media elements: srcObject/volume/muted/play are what the real
    // call code drives (playRemoteMedia); playCalls records plays.
    volume: 1, muted: false, srcObject: null, playCalls: 0,
    play: function () { this.playCalls++; return Promise.resolve(); },
    classList: {
      add: (c) => cls.add(c), remove: (c) => cls.delete(c),
      toggle: (c, f) => { if (f === undefined) { cls.has(c) ? cls.delete(c) : cls.add(c); } else if (f) cls.add(c); else cls.delete(c); },
      contains: (c) => cls.has(c)
    },
    addEventListener: () => {}, removeEventListener: () => {},
    focus: () => {}, click: () => {},
    querySelectorAll: () => [], querySelector: () => null,
    appendChild: () => {}, setAttribute: () => {}, getAttribute: () => null,
    _cls: cls
  };
}

const els = {};
const listeners = {};
const store = {};
const calls = [];
const ctx = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Date, JSON, Math, Object, Array, Promise, RegExp, Error,
  // The transfer code uses these browser globals; the VM context
  // does not provide them, so take them from Node.
  ArrayBuffer, Uint8Array, Blob,
  URL: { createObjectURL: (b) => 'blob:fake-' + ((b && b.size) || 0), revokeObjectURL: (u) => { calls.push(['revokeObjectURL', u]); } },
  navigator: {},
  location: { href: 'file://' + path.join(__dirname, '..', 'www', 'index.html') },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  },
  CustomEvent: function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; },
  // Fake FileReader for attachPhoto tests: files carry a _dataUrl.
  // A real Blob (received P2P file) is read via arrayBuffer instead.
  FileReader: function () {
    this.readAsDataURL = (f) => {
      if (f && f._dataUrl !== undefined) { this.result = f._dataUrl; if (this.onload) this.onload(); return; }
      if (f && typeof f.arrayBuffer === 'function') {
        f.arrayBuffer().then((ab) => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(ab).toString('base64'); if (this.onload) this.onload(); });
        return;
      }
      this.result = ''; if (this.onload) this.onload();
    };
  },
};
ctx.window = ctx;
ctx.document = {
  getElementById: (id) => { if (!els[id]) els[id] = makeEl(id); return els[id]; },
  querySelectorAll: () => [],
  createElement: () => makeEl('created'),
  addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  documentElement: { style: {} },
  body: { classList: { toggle: () => {}, add: () => {}, remove: () => {} }, appendChild: () => {}, removeChild: () => {} }
};
ctx.window.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
ctx.window.dispatchEvent = (ev) => {
  (listeners[ev.type] || []).forEach((fn) => { try { fn(ev); } catch (e) { console.log('listener error', e.message); } });
  return true;
};
ctx.confirm = () => true;
vm.createContext(ctx);

function run(file) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx, { filename: file });
}
run('www/firebase-config.js');

// ---- FAKE Firebase backend (same API surface as www/firebase.js) ----
const fakeUser = { uid: 'u1', phoneNumber: '+919999999999', email: null };
let googleNewUser = false; // whether the next Google sign-in is a brand-new user
ctx.KsriFirebase = {
  ready: true,
  configured: true,
  user: null, // starts signed OUT; sign-in flows set it
  friendlyAuthError: (e) => (e && e.message) || 'error',
  signOut: () => { calls.push(['signOut']); ctx.KsriFirebase.user = null; return Promise.resolve(); },
  // Google sign-in (Task 1): popup on web, ID-token bridge on native.
  signInWithGoogle: () => {
    calls.push(['signInWithGoogle']);
    const uid = googleNewUser ? 'u9' : 'u1';
    ctx.KsriFirebase.user = { uid, email: 'guser@gmail.com', displayName: 'G User' };
    return Promise.resolve(ctx.KsriFirebase.user);
  },
  signInWithGoogleCredential: (idToken) => {
    calls.push(['signInWithGoogleCredential', idToken]);
    if (!idToken) return Promise.reject(new Error('Google sign-in did not return an ID token.'));
    const uid = googleNewUser ? 'u9' : 'u1';
    ctx.KsriFirebase.user = { uid, email: 'guser@gmail.com', displayName: 'G User' };
    return Promise.resolve(ctx.KsriFirebase.user);
  },
  upsertUserProfile: (p) => { calls.push(['upsertUserProfile', p.displayName, p.email, p.statusVisibility]); return Promise.resolve(); },
  getUserProfile: (uid) => Promise.resolve(uid === 'u2'
    ? { uid: 'u2', displayName: 'Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi' }
    : uid === 'u3' ? { uid: 'u3', displayName: 'Third', phone: '+917777777777', email: '', avatarColor: '#AB47BC', bio: '' }
    : uid === 'u9' ? null // brand-new user: no Firestore profile yet
    : { uid: 'u1', displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user', username: ctx._myUsername || '' }),
  updateLastSeen: () => {},
  listenToUserProfile: (uid, cb) => {
    calls.push(['listenToUserProfile', uid]);
    ctx._profileCb = ctx._profileCb || {};
    ctx._profileCb[uid] = cb;
    // Real onSnapshot fires immediately with the current profile.
    cb(uid === 'u2' ? { uid: 'u2', displayName: 'Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi' }
      : uid === 'u3' ? { uid: 'u3', displayName: 'Third', phone: '+917777777777', email: '', avatarColor: '#AB47BC', bio: '' }
      : { uid: 'u1', displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user' });
    return () => { delete ctx._profileCb[uid]; };
  },
  findUserByContact: (v) => Promise.resolve(v === '+918888888888'
    ? [{ uid: 'u2', displayName: 'Friend', phone: '+918888888888', email: '' }] : []),
  // ---- Username handles (mirror the rules contract) ----
  // ctx._usernames: handle -> {uid, createdAtMs}; ctx._usernameRulesDenied
  // simulates the pre-publish rules. Claim is create-if-absent; change
  // enforces the 30-day cooldown and frees the old handle immediately.
  getUsername: (h) => {
    if (ctx._usernameRulesDenied) { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return Promise.reject(e); }
    ctx._usernames = ctx._usernames || {
      friend_handle: { uid: 'u2', createdAtMs: Date.now() - 40 * 86400000 },
      third_handle: { uid: 'u3', createdAtMs: Date.now() - 40 * 86400000 },
    };
    const d = ctx._usernames[h];
    return Promise.resolve(d ? { handle: h, uid: d.uid, createdAtMs: d.createdAtMs } : null);
  },
  claimUsername: (h) => {
    calls.push(['claimUsername', h]);
    if (ctx._usernameRulesDenied) { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return Promise.reject(e); }
    ctx._usernames = ctx._usernames || {};
    const existing = ctx._usernames[h];
    if (existing && existing.uid !== ctx.KsriFirebase.user.uid) {
      const e = new Error('taken'); e.code = 'username/taken'; return Promise.reject(e);
    }
    ctx._usernames[h] = { uid: ctx.KsriFirebase.user.uid, createdAtMs: Date.now() };
    ctx._myUsername = h;
    return Promise.resolve({ handle: h });
  },
  changeUsername: (oldH, newH) => {
    calls.push(['changeUsername', oldH, newH]);
    ctx._usernames = ctx._usernames || {};
    const existing = ctx._usernames[newH];
    if (existing && existing.uid !== ctx.KsriFirebase.user.uid) {
      const e = new Error('taken'); e.code = 'username/taken'; return Promise.reject(e);
    }
    const until = ctx._usernames[oldH].createdAtMs + 30 * 86400000;
    if (Date.now() < until) {
      const e = new Error('cooldown'); e.code = 'username/cooldown'; e.untilMs = until;
      return Promise.reject(e);
    }
    delete ctx._usernames[oldH];
    ctx._usernames[newH] = { uid: ctx.KsriFirebase.user.uid, createdAtMs: Date.now() };
    ctx._myUsername = newH;
    return Promise.resolve({ handle: newH, released: oldH });
  },
  findUserByUsername: (h) => {
    if (ctx._usernameRulesDenied) { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return Promise.reject(e); }
    ctx._usernames = ctx._usernames || {
      friend_handle: { uid: 'u2', createdAtMs: Date.now() - 40 * 86400000 },
      third_handle: { uid: 'u3', createdAtMs: Date.now() - 40 * 86400000 },
    };
    const d = ctx._usernames[h];
    if (!d) return Promise.resolve(null);
    const profiles = {
      u1: { uid: 'u1', displayName: 'Test User', username: ctx._myUsername || '' },
      u2: { uid: 'u2', displayName: 'Friend', username: 'friend_handle' },
      u3: { uid: 'u3', displayName: 'Third', username: 'third_handle' },
    };
    const prof = profiles[d.uid];
    if (!prof || prof.username !== h) return Promise.resolve(null);
    return Promise.resolve(prof);
  },
  listUsers: () => Promise.resolve([{ uid: 'u2', displayName: 'Friend', phone: '+918888888888', email: '' }]),
  ensureDM: (other) => { calls.push(['ensureDM', other]); return Promise.resolve('dm_u1_u2'); },
  createGroup: (name, members) => Promise.resolve('g1'),
  listenToMyChats: (cb) => {
    ctx._chatsCb = cb; // tests re-fire this with new lastMessageIds
    cb([{ _id: 'dm_u1_u2', participants: ['u1', 'u2'], type: 'dm', name: '', lastMessage: 'Hey', updatedAt: { toMillis: () => Date.now() }, typing: {} }]);
    return () => {};
  },
  listenToMessages: (chatId, cb) => {
    ctx._messagesCb = cb; // tests re-fire this to simulate message echoes
    cb([{ _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' }], null, { hasMoreOlder: false });
    return () => {};
  },
  loadOlderMessages: (chatId, before, limit) => { calls.push(['loadOlderMessages', chatId, before && before.id, limit]); return Promise.resolve(ctx._olderPage || { docs: [], hasMoreOlder: false }); },
  loadMessageContext: (chatId, messageId, beforeCount, afterCount) => { calls.push(['loadMessageContext', chatId, messageId, beforeCount, afterCount]); return Promise.resolve(ctx._contextPage || { docs: [], found: false, hasMoreOlder: false, hasMoreNewer: false }); },
  loadChatMedia: (chatId, kind, before, limit) => { calls.push(['loadChatMedia', chatId, kind, before && before.id, limit]); return Promise.resolve(ctx._mediaPage || { docs: [], hasMore: false, nextBefore: null, scanned: 0 }); },
  searchChatMessages: (chatId, query, opts) => { calls.push(['searchChatMessages', chatId, query, opts && opts.limit]); return Promise.resolve(ctx._searchPage || { docs: [], scanned: 0, hasMore: false, nextBefore: null }); },
  markChatDelivered: (chatId) => { calls.push(['markChatDelivered', chatId]); return Promise.resolve(); },
  stopAllListeners: () => {},
  // ---- Real statuses (24h, synced) ----
  postStatus: (text, dataUrl, opts) => { calls.push(['postStatus', text, dataUrl, opts]); return Promise.resolve('st_1'); },
  recordStatusView: (statusId, name) => { calls.push(['recordStatusView', statusId, name]); return Promise.resolve(); },
  listenToStatusViews: (statusId, cb) => { calls.push(['listenToStatusViews', statusId]); ctx._statusViewsCb = cb; return () => { calls.push(['statusViewsUnsub', statusId]); }; },
  setCloseFriends: (uids) => { calls.push(['setCloseFriends', (uids || []).slice()]); return Promise.resolve(uids); },
  listenToStatuses: (uids, cb) => { calls.push(['listenToStatuses', (uids || []).slice().sort().join(',')]); ctx._statusesCb = cb; return () => {}; },
  deleteStatus: (statusId) => { calls.push(['deleteStatus', statusId]); return Promise.resolve(); },
  sendChatMessage: (chatId, text, extra) => { calls.push(['sendChatMessage', chatId, text, extra && extra.type, extra && extra.fileName ? extra.fileName : '', extra && extra.p2pTransferId ? extra.p2pTransferId : '', extra && extra.p2pGroupId ? extra.p2pGroupId : '', extra]); return Promise.resolve(); },
  uploadChatFile: (chatId, file, fileId) => { calls.push(['uploadChatFile', chatId, file.name, fileId]); return Promise.resolve('https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/' + encodeURIComponent('chat-files/' + chatId + '/' + fileId + '/' + file.name)); },
  // ---- Real 1:1 calls (WebRTC signalling) ----
  createCall: (peerUid, type, offer) => { calls.push(['createCall', peerUid, type]); return Promise.resolve('call_123'); },
  // Client-id call doc: written ack can hang (_callWrittenGate) or
  // fail (_callWrittenError) without blocking setup.
  startCallDoc: (peerUid, type, offer) => { calls.push(['createCall', peerUid, type]); return { callId: 'call_123', written: ctx._callWrittenGate || (ctx._callWrittenError ? Promise.reject(ctx._callWrittenError) : Promise.resolve()) }; },
  answerCall: (callId, answer) => { calls.push(['answerCall', callId, answer && answer.type]); return Promise.resolve(); },
  updateCallOffer: (callId, offer) => { calls.push(['updateCallOffer', callId, offer && offer.type, offer && offer.sdp]); return Promise.resolve(); },
  updateCallAnswer: (callId, answer) => { calls.push(['updateCallAnswer', callId, answer && answer.type, answer && answer.sdp]); return Promise.resolve(); },
  declineCall: (callId) => { calls.push(['declineCall', callId]); return Promise.resolve(); },
  endCall: (callId) => { calls.push(['endCall', callId]); return Promise.resolve(); },
  listenToCall: (callId, cb) => { ctx._callDocCb = cb; return () => {}; },
  // One-shot reconciliation reads: tests set _callDocData /
  // _groupCallDocData (null = deleted doc) or _callDocError.
  getCallDoc: (callId) => { calls.push(['getCallDoc', callId]); if (ctx._callDocError) return Promise.reject(ctx._callDocError); return Promise.resolve(ctx._callDocData !== undefined ? ctx._callDocData : { _id: callId, status: 'connected' }); },
  listenForIncomingCalls: (cb) => { ctx._incomingCb = cb; return () => {}; },
  sendIceCandidate: (callId, candidate) => { calls.push(['sendIceCandidate', callId]); return Promise.resolve(true); },
  listenToIceCandidates: (callId, cb) => { ctx._iceCb = cb; return () => {}; },
  // ---- Direct (P2P) file transfers (WebRTC data channel) ----
  // Transfer ids increment so a test can run several transfers.
  createTransfer: (toUid, chatId, meta) => { calls.push(['createTransfer', toUid, chatId, meta && meta.fileName, meta && meta.groupId ? meta.groupId : '', meta]); return Promise.resolve('tr_' + (calls.filter((c) => c[0] === 'createTransfer').length)); },
  updateTransferOffer: (transferId, offer) => { calls.push(['updateTransferOffer', transferId, offer && offer.type]); return Promise.resolve(); },
  answerTransfer: (transferId, answer, resumeFrom) => { calls.push(['answerTransfer', transferId, answer && answer.type, resumeFrom || 0]); return Promise.resolve(); },
  declineTransfer: (transferId) => { calls.push(['declineTransfer', transferId]); return Promise.resolve(); },
  endTransfer: (transferId, status) => { calls.push(['endTransfer', transferId, status]); return Promise.resolve(); },
  // One listener per transfer id (a group fan-out has several live
  // at once); _transferDocCb keeps the latest for the 1:1 tests.
  listenToTransfer: (transferId, cb) => { ctx._transferDocCbs = ctx._transferDocCbs || {}; ctx._transferDocCbs[transferId] = cb; ctx._transferDocCb = cb; return () => {}; },
  listenForIncomingTransfers: (cb) => { ctx._incomingTransferCb = cb; return () => {}; },
  sendTransferCandidate: (transferId, candidate) => { calls.push(['sendTransferCandidate', transferId]); return Promise.resolve(true); },
  listenToTransferCandidates: (transferId, cb) => { ctx._transferCandCbs = ctx._transferCandCbs || {}; ctx._transferCandCbs[transferId] = cb; ctx._transferCandCb = cb; return () => {}; },
  // ---- Live location sharing ----
  startLiveLocation: (chatId, pos, durationMs) => { calls.push(['startLiveLocation', chatId, pos && pos.lat, pos && pos.lng, durationMs]); return Promise.resolve({ docId: chatId + '_' + ctx.KsriFirebase.user.uid, expiresAt: Date.now() + durationMs }); },
  updateLiveLocation: (chatId, pos) => { calls.push(['updateLiveLocation', chatId, pos && pos.lat, pos && pos.lng]); return Promise.resolve(); },
  stopLiveLocation: (chatId) => { calls.push(['stopLiveLocation', chatId]); return Promise.resolve(); },
  listenToLiveLocations: (chatId, cb) => { ctx._liveLocCb = cb; return () => {}; },
  // ---- Real group calls (mesh WebRTC signalling) ----
  createGroupCall: (opts) => { calls.push(['createGroupCall', opts.groupName, opts.type, opts.participants && opts.participants.length]); return Promise.resolve('gcall_1'); },
  startGroupCallDoc: (opts) => { calls.push(['createGroupCall', opts.groupName, opts.type, opts.participants && opts.participants.length, opts.callLinkId || null]); return { groupCallId: ctx._nextGroupCallId || 'gcall_1', written: ctx._groupWrittenGate || (ctx._groupWrittenError ? Promise.reject(ctx._groupWrittenError) : Promise.resolve()) }; },
  updateGroupCallMember: (groupCallId, uid, state) => { calls.push(['updateGroupCallMember', groupCallId, uid, state]); if (ctx._groupMemberFailures && ctx._groupMemberFailures > 0) { ctx._groupMemberFailures--; return Promise.reject(new Error('Missing or insufficient permissions')); } return Promise.resolve(); },
  updateGroupCallSignal: (groupCallId, patch) => { calls.push(['updateGroupCallSignal', groupCallId, patch]); return Promise.resolve(); },
  addGroupCallParticipant: (groupCallId, participants, uid, replacedUid) => { calls.push(['addGroupCallParticipant', groupCallId, participants.slice(), uid, replacedUid || null]); if (ctx._groupAddDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } return Promise.resolve(); },
  endGroupCall: (groupCallId) => { calls.push(['endGroupCall', groupCallId]); return Promise.resolve(); },
  listenToGroupCall: (groupCallId, cb) => { ctx._groupCallCb = cb; return () => {}; },
  getGroupCallDoc: (groupCallId) => { calls.push(['getGroupCallDoc', groupCallId]); if (ctx._groupCallDocError) return Promise.reject(ctx._groupCallError); if (ctx._linkSessionDoc && ctx._linkSessionDoc._id === groupCallId) return Promise.resolve(ctx._linkSessionDoc); return Promise.resolve(ctx._groupCallDocData !== undefined ? ctx._groupCallDocData : { _id: groupCallId, status: 'ringing', hostUid: 'u2', participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'ringing' } }); },
  // ---- Pinned messages + call links (fake semantics mirror the
  // rules contract; ctx._pinnedDenied / ctx._callLinksDenied
  // simulate the pre-publish rules) ----
  getChatDoc: (chatId) => { calls.push(['getChatDoc', chatId]); if (ctx._pinnedDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } return Promise.resolve({ _id: chatId, participants: ['u1', 'u2'], type: 'dm', pinned: (ctx._pinnedByChat || {})[chatId] || [] }); },
  setPinnedMessages: (chatId, entries) => { calls.push(['setPinnedMessages', chatId, entries]); if (ctx._pinnedDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } ctx._pinnedByChat = ctx._pinnedByChat || {}; ctx._pinnedByChat[chatId] = entries; return Promise.resolve(entries); },
  getChatMessage: (chatId, msgId) => { calls.push(['getChatMessage', chatId, msgId]); return Promise.resolve((ctx._pinnedDocs || {})[msgId] || null); },
  createCallLink: (token, input) => { calls.push(['createCallLink', token, input]); if (ctx._callLinksDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } const link = { token, _id: token, ownerUid: ctx.KsriFirebase.user.uid, ownerName: input.ownerName, groupChatId: input.groupChatId, groupName: input.groupName, type: input.type, expiresAtMs: input.expiresAtMs || null, revoked: false, activeGroupCallId: null, createdAtMs: Date.now() }; ctx._callLinks = ctx._callLinks || {}; ctx._callLinks[token] = link; return Promise.resolve(link); },
  getCallLink: (token) => { calls.push(['getCallLink', token]); if (ctx._callLinksDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } return Promise.resolve((ctx._callLinks || {})[token] || null); },
  listMyCallLinks: () => { calls.push(['listMyCallLinks']); if (ctx._callLinksDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } return Promise.resolve(Object.values(ctx._callLinks || {}).filter((l) => l.ownerUid === ctx.KsriFirebase.user.uid)); },
  updateCallLink: (token, patch) => { calls.push(['updateCallLink', token, patch]); if (ctx._callLinksDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } const l = (ctx._callLinks || {})[token]; if (l) Object.assign(l, patch); return Promise.resolve(); },
  deleteCallLink: (token) => { calls.push(['deleteCallLink', token]); if (ctx._callLinks) delete ctx._callLinks[token]; return Promise.resolve(); },
  joinGroupCallWithLink: (groupCallId, participants) => { calls.push(['joinGroupCallWithLink', groupCallId, participants.slice()]); if (ctx._linkJoinDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); } return Promise.resolve(); },
  listenForIncomingGroupCalls: (cb) => { ctx._incomingGroupCb = cb; return () => {}; },
  createGroupPair: (groupCallId, pairId, fromUid, toUid, offer, attempt) => { calls.push(['createGroupPair', groupCallId, pairId, fromUid, toUid, offer && offer.type, attempt || 1]); return Promise.resolve(); },
  answerGroupPair: (groupCallId, pairId, answer, attempt) => { calls.push(['answerGroupPair', groupCallId, pairId, answer && answer.type, attempt || 1]); return Promise.resolve(); },
  listenToGroupPairs: (groupCallId, cb) => { ctx._groupPairsCb = cb; return () => {}; },
  sendGroupPairCandidate: (groupCallId, pairId, candidate) => { calls.push(['sendGroupPairCandidate', groupCallId, pairId]); return Promise.resolve(true); },
  listenToGroupPairCandidates: (groupCallId, pairId, cb) => { ctx._groupPairCandCb = ctx._groupPairCandCb || {}; ctx._groupPairCandCb[pairId] = cb; return () => {}; },
  markChatRead: (chatId) => { calls.push(['markChatRead', chatId]); return Promise.resolve(); },
  // ---- People & group controls (block/report/invite/roles) ----
  // Fake semantics mirror firestore.rules: join requests validate
  // the token against the stored invite; self-join is denied when
  // approval is on; block sync can be made to fail (old rules).
  setBlockedUser: (uid, name, blocked) => {
    calls.push(['setBlockedUser', uid, blocked]);
    if (ctx._blockSyncFails) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); }
    return Promise.resolve();
  },
  listenBlockedUsers: (cb) => { calls.push(['listenBlockedUsers']); ctx._blockedCb = cb; return () => {}; },
  addGroupMember: (chatId, uid) => { calls.push(['addGroupMember', chatId, uid]); return Promise.resolve(); },
  removeGroupMember: (chatId, uid) => { calls.push(['removeGroupMember', chatId, uid]); return Promise.resolve(); },
  leaveGroup: (chatId) => { calls.push(['leaveGroup', chatId]); return Promise.resolve(); },
  updateGroupSettings: (chatId, patch) => { calls.push(['updateGroupSettings', chatId, patch]); return Promise.resolve(); },
  setGroupAdmins: (chatId, admins, ownerUid) => { calls.push(['setGroupAdmins', chatId, admins.slice(), ownerUid]); return Promise.resolve(); },
  getGroupInvite: (chatId) => {
    calls.push(['getGroupInvite', chatId]);
    if (ctx._inviteDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); }
    return Promise.resolve(ctx._inviteStore && ctx._inviteStore[chatId] ? Object.assign({}, ctx._inviteStore[chatId]) : null);
  },
  setGroupInvite: (chatId, invite) => {
    calls.push(['setGroupInvite', chatId, invite.token, invite.approvalRequired]);
    if (ctx._inviteDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); }
    ctx._inviteStore = ctx._inviteStore || {};
    ctx._inviteStore[chatId] = { token: invite.token, approvalRequired: !!invite.approvalRequired };
    return Promise.resolve();
  },
  requestGroupJoin: (chatId, token, displayName) => {
    calls.push(['requestGroupJoin', chatId, token]);
    const invite = ctx._inviteStore && ctx._inviteStore[chatId];
    if (!invite || !invite.token || invite.token !== token) {
      const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e);
    }
    ctx._joinRequests = ctx._joinRequests || {};
    ctx._joinRequests[chatId] = ctx._joinRequests[chatId] || [];
    const me = ctx.KsriFirebase.user.uid;
    ctx._joinRequests[chatId] = ctx._joinRequests[chatId].filter((r) => r.uid !== me);
    ctx._joinRequests[chatId].push({ uid: me, token, displayName, status: 'pending' });
    return Promise.resolve();
  },
  joinGroupWithInvite: (chatId) => {
    calls.push(['joinGroupWithInvite', chatId]);
    const invite = ctx._inviteStore && ctx._inviteStore[chatId];
    if (invite && invite.approvalRequired) {
      const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e);
    }
    return Promise.resolve();
  },
  listJoinRequests: (chatId) => {
    calls.push(['listJoinRequests', chatId]);
    if (ctx._inviteDenied) { const e = new Error('Missing or insufficient permissions'); e.code = 'permission-denied'; return Promise.reject(e); }
    return Promise.resolve(((ctx._joinRequests || {})[chatId] || []).slice());
  },
  deleteJoinRequest: (chatId, uid) => {
    calls.push(['deleteJoinRequest', chatId, uid]);
    if (ctx._joinRequests && ctx._joinRequests[chatId]) {
      ctx._joinRequests[chatId] = ctx._joinRequests[chatId].filter((r) => r.uid !== uid);
    }
    return Promise.resolve();
  },
  setTyping: () => {},
  reactToMessage: () => Promise.resolve(),
  editMessage: () => Promise.resolve(),
  deleteMessageForEveryone: () => Promise.resolve(),
  deleteMessageForMe: () => Promise.resolve(),
  updateMessageFields: (chatId, msgId, patch) => { calls.push(['updateMessageFields', chatId, msgId, patch]); return Promise.resolve(); },
  markViewOnceViewed: (chatId, msgId) => { calls.push(['markViewOnceViewed', chatId, msgId]); return Promise.resolve(); },
  // Connection resilience (docs/CONNECTION_RESILIENCE.md): mutable
  // fake health state; reconnect proves connected like the real
  // disable/enable + server probe.
  connectionState: () => ctx._connState ||
    { state: 'connected', online: true, pendingWrites: 0 },
  onConnectionChange: (cb) => { ctx._connCb = cb; return () => {}; },
  reconnect: () => {
    calls.push(['reconnect']);
    ctx._connState = { state: 'connected', online: true, pendingWrites: 0 };
    if (ctx._connCb) ctx._connCb(ctx._connState);
    return Promise.resolve(ctx._connState);
  },
};

run('www/learning-content.js');
run('www/learning-course.js');
run('www/learning-practice.js');
run('www/c2-stories.js'); /* C2 STORIES */
run('www/qrcode-gen.js');
run('www/jsqr.js');
run('www/qr-add.js');
run('www/storage-manager.js');
run('www/group-lists.js');
run('www/auto-backup.js');
run('www/status-upgrades.js');
run('www/expenses.js');
run('www/doc-scanner.js');
run('www/data-saver.js');
run('www/reminders.js');
run('www/username.js'); /* username-handles */
run('www/channels.js'); /* CHANNELS */
run('www/connection.js'); /* CONNECTION RESILIENCE */
run('www/call-links.js'); /* CALL LINKS */
run('www/export-contact.js'); /* EXPORT + CONTACT CARD */
run('www/learning-record.js'); /* LEARNING RECORD */
run('www/global-search.js'); /* GLOBAL SEARCH */
run('www/city-theme.js'); /* MATTE FINISH THEME */
run('www/app.js');

// Boot waits up to 6s for Auth to restore a session in production;
// the harness shortens that wait so the boot assertions can run at
// once (KSRI_AUTH_WAIT_MS is a test override only).
ctx.KSRI_AUTH_WAIT_MS = 5;

(async () => {
  // Boot: DOMContentLoaded, then the firebase-ready event.
  (listeners['DOMContentLoaded'] || []).forEach((fn) => fn());
  ctx.window.dispatchEvent(new ctx.CustomEvent('ksri-firebase-ready', { detail: { ready: true, configured: true } }));
  await sleep(20);
  check('firebaseReady true after event', ctx.firebaseReady === true);
  check('boot-error stays hidden when Firebase is ready', els['boot-error']._cls.has('hidden'));
  check('not signed in -> auth screen shown', !els['auth-screen']._cls.has('hidden'));

  // normalizePhone: bare 10-digit Indian numbers get +91 before Firebase.
  check('normalizePhone 10 digits -> +91', ctx.normalizePhone('9876543210') === '+919876543210');
  check('normalizePhone 91-prefixed 12 digits', ctx.normalizePhone('919876543210') === '+919876543210');
  check('normalizePhone +91 with spaces unchanged', ctx.normalizePhone('+91 98765 43210') === '+919876543210');
  check('normalizePhone 0-prefixed 11 digits', ctx.normalizePhone('09876543210') === '+919876543210');
  check('normalizePhone empty -> empty', ctx.normalizePhone('') === '');

  // Sign-in is Google only now: phone OTP and email sign-in were
  // removed with demo mode. Sign in here (returning Google user with
  // a Firestore profile goes straight in, no profile setup) so the
  // signed-in sections below have a session; the Google flows
  // themselves are exercised in the 'Sign in with Google' section.
  ctx.signInWithGoogleFlow();
  await sleep(20);
  check('google sign-in called', calls.some((c) => c[0] === 'signInWithGoogle'));
  check('returning google user enters app directly', !els['app-screen']._cls.has('hidden'));
  check('returning google user skips profile step', els['step-profile']._cls.has('hidden'));

  // ---- Keep-alive foreground service (backgrounded listening) ----
  // Fake the KsriKeepAlive bridge; the app reaches it through
  // window.Capacitor exactly as on the installed app.
  const kaCalls = [];
  const kaNotifPrefs = [];
  const fakeKA = {
    start: () => { kaCalls.push('start'); return Promise.resolve({ alreadyRunning: false }); },
    stop: () => { kaCalls.push('stop'); return Promise.resolve({}); },
    isRunning: () => Promise.resolve({ running: kaCalls[kaCalls.length - 1] === 'start' }),
    setNotifMessages: (opts) => { kaNotifPrefs.push('messages:' + (opts && opts.enabled)); return Promise.resolve({}); },
    setNotifCalls: (opts) => { kaNotifPrefs.push('calls:' + (opts && opts.enabled)); return Promise.resolve({}); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriKeepAlive: fakeKA } };
  // Entering the app auto-starts the service when the setting is on
  // (default true) — re-entering here drives the same enterApp path
  // the sign-in just took.
  ctx.enterApp();
  await sleep(10);
  check('entering the app auto-starts keep-alive', kaCalls[0] === 'start');
  // Toggle off stops the service; toggle on starts it again.
  ctx.toggleKeepAlive();
  await sleep(10);
  check('keep-alive toggle off stops the service', kaCalls[1] === 'stop' && ctx.state.settings.keepAlive === false);
  ctx.toggleKeepAlive();
  await sleep(10);
  check('keep-alive toggle on starts the service', kaCalls[2] === 'start' && ctx.state.settings.keepAlive === true);
  // No plugin (web/demo): the toggle says so plainly, never calls the
  // plugin, and leaves the setting untouched.
  delete ctx.Capacitor;
  const kaBefore = kaCalls.length;
  ctx.toggleKeepAlive();
  await sleep(10);
  check('no plugin -> keep-alive toggle toasts plainly', (els['toast'].textContent || '').indexOf('installed app') !== -1);
  check('no plugin -> keep-alive never starts', kaCalls.length === kaBefore);
  check('no plugin -> keep-alive setting untouched', ctx.state.settings.keepAlive === true);
  // The Settings toggle is hidden on purpose: keep-alive is always
  // on. Settings shows an info row instead of a switch, and entering
  // with a saved off-setting forces it back on and starts the service.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriKeepAlive: fakeKA } };
  ctx.renderSettings();
  check('settings has no keep-alive toggle', (els['settings-list'].innerHTML || '').indexOf('toggleKeepAlive()') === -1);
  check('settings keeps the keep-alive info row', (els['settings-list'].innerHTML || '').indexOf('calls can ring even when the app is closed') !== -1);
  ctx.state.settings.keepAlive = false;
  ctx.keepAliveStarted = false;
  const kaBeforeForce = kaCalls.length;
  ctx.enterApp();
  await sleep(10);
  check('saved keep-alive off is forced back on at enter', ctx.state.settings.keepAlive === true);
  check('forced keep-alive starts the service', kaCalls.length === kaBeforeForce + 1 && kaCalls[kaCalls.length - 1] === 'start');
  delete ctx.Capacitor;
  // Finish registration -> Firestore profile upsert.
  ctx.document.getElementById('profile-name').value = 'Test User';
  ctx.document.getElementById('profile-bio').value = 'Real user';
  ctx.finishRegistration();
  await sleep(20);
  check('upsertUserProfile called with display name', calls.some((c) => c[0] === 'upsertUserProfile' && c[1] === 'Test User'));
  check('realMode true after sign-in', ctx.realMode === true);
  check('app screen shown (real)', !els['app-screen']._cls.has('hidden'));
  check('real chat from Firestore present', !!ctx.getChat('dm_u1_u2'));
  await sleep(20);
  check('real chat named from profile (Friend)', ctx.getChat('dm_u1_u2').name === 'Friend');
  // Demo contacts hidden from the rendered list.
  ctx.renderChats();
  check('rendered list hides demo contacts', (els['chat-list'].innerHTML || '').indexOf('Amma') === -1);
  check('rendered list shows real chat', (els['chat-list'].innerHTML || '').indexOf('Friend') !== -1);

  // Open the real chat: live messages load, read marked.
  const profileSubsBeforeOpen = calls.filter((c) => c[0] === 'listenToUserProfile' && c[1] === 'u2').length;
  ctx.openChat('dm_u1_u2');
  await sleep(10);
  check('opening chat does not duplicate profile listener', calls.filter((c) => c[0] === 'listenToUserProfile' && c[1] === 'u2').length === profileSubsBeforeOpen);
  check('markChatRead called on open', calls.some((c) => c[0] === 'markChatRead' && c[1] === 'dm_u1_u2'));
  check('real message loaded from listener', ctx.getChat('dm_u1_u2').messages.some((m) => m.text === 'Hey from Friend'));
  check('incoming message from resolved name', ctx.getChat('dm_u1_u2').messages.some((m) => m.from === 'Friend'));

  // Profile names sync automatically: a rename pushed to the profile
  // listener must update the chat name, the open header and the
  // sender name on existing messages — no reopen, no restart.
  check('profile listener subscribed for DM peer', !!ctx._profileCb['u2']);
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Renamed Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi' });
  await sleep(10);
  check('rename updates chat name', ctx.getChat('dm_u1_u2').name === 'Renamed Friend');
  check('rename updates open chat header', els['chat-name'].textContent === 'Renamed Friend');
  check('rename updates sender name on messages', ctx.getChat('dm_u1_u2').messages.some((m) => m.from === 'Renamed Friend'));
  check('rename shows in chat list', (els['chat-list'].innerHTML || '').indexOf('Renamed Friend') !== -1);

  // An identity-less profile doc (minted by a lastSeen touch before
  // setup ran) is NOT a finished profile: the chat shows a person
  // label, never "Chat", and the profile view says plainly that
  // this person has not set up their profile yet.
  ctx._profileCb['u2']({ uid: 'u2', online: true, lastSeen: { toMillis: function () { return Date.now(); } } });
  await sleep(10);
  check('identity-less profile does not name the chat Chat', ctx.getChat('dm_u1_u2').name === 'Ksri user');
  ctx.openChatInfoFor('dm_u1_u2');
  check('identity-less profile view says not set up yet', (els['modal-card'].innerHTML || '').indexOf('has not set up their profile yet') !== -1);
  check('identity-less profile view shows a person label', (els['modal-card'].innerHTML || '').indexOf('<h3>Ksri user</h3>') !== -1);
  // A proper profile after that restores the real name — and the
  // rename is put back so the notification tests below still see it.
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Renamed Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi' });
  await sleep(10);
  check('real profile after an empty one restores the name', ctx.getChat('dm_u1_u2').name === 'Renamed Friend');

  // ---- Profile photo (avatarPhoto on the profile doc) ----
  // A peer profile carrying a photo renders it in the chat list and
  // the open header; the photo arrives through the same live
  // listener as the name, so it shows without reopening.
  const PHOTO = 'data:image/jpeg;base64,AAAA';
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Renamed Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi', avatarPhoto: PHOTO, photoVisibility: 'Everyone' });
  await sleep(10);
  check('peer photo renders in the chat list', (els['chat-list'].innerHTML || '').indexOf('<img src="' + PHOTO + '"') !== -1);
  check('peer photo renders in the open chat header', (els['chat-avatar'].innerHTML || '').indexOf('<img src="' + PHOTO + '"') !== -1);
  // Privacy 'Nobody' hides the photo again (initials only).
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Renamed Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi', avatarPhoto: PHOTO, photoVisibility: 'Nobody' });
  await sleep(10);
  check('photo visibility Nobody hides the photo in the chat list', (els['chat-list'].innerHTML || '').indexOf('<img src="' + PHOTO + '"') === -1);
  check('photo visibility Nobody falls back to initials in the header', els['chat-avatar'].textContent === 'RF');
  // 'My contacts' shows the photo: this peer IS a DM contact.
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Renamed Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi', avatarPhoto: PHOTO, photoVisibility: 'My contacts' });
  await sleep(10);
  check('photo visibility My contacts shows the photo for a DM contact', (els['chat-list'].innerHTML || '').indexOf('<img src="' + PHOTO + '"') !== -1);
  // Restore the plain profile (no photo) so later checks see the
  // peer exactly as before.
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Renamed Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi' });
  await sleep(10);
  check('photo removed restores initials in the chat list', (els['chat-list'].innerHTML || '').indexOf('<img src="' + PHOTO + '"') === -1);
  // Edit-profile modal has the photo picker row.
  ctx.editMyProfile();
  check('edit-profile modal has the photo picker', (els['modal-card'].innerHTML || '').indexOf('profile-photo-input') !== -1);
  check('edit-profile modal has Choose photo', (els['modal-card'].innerHTML || '').indexOf('Choose photo') !== -1);
  ctx.closeModal();
  // My own photo shows in Settings once saved on my profile.
  ctx.state.user.photo = PHOTO;
  ctx.updateMyAvatar();
  check('my photo renders in Settings avatar', (els['settings-avatar'].innerHTML || '').indexOf('<img src="' + PHOTO + '"') !== -1);
  ctx.state.user.photo = undefined;
  ctx.updateMyAvatar();
  ctx.closeModal();
  // Update simulation (2026-12-30): photo set, then state rebuilt
  // without it (what an update/cold start did) and the server copy
  // missing — the uid-keyed cache restores it and flags re-upload.
  const MYPHOTO = 'data:image/jpeg;base64,' + 'B'.repeat(80);
  ctx.writeProfilePhotoCache(ctx.state.user.uid || 'u1', MYPHOTO);
  ctx.state.user.photo = undefined;
  check('photo cache flags heal re-upload after update', ctx.restoreOwnProfilePhoto(ctx.state.user.uid || 'u1', null) === true);
  ctx.updateMyAvatar();
  check('my photo restored in Settings after update', (els['settings-avatar'].innerHTML || '').indexOf('<img src="' + MYPHOTO + '"') !== -1);
  ctx.state.user.photo = undefined;
  ctx.writeProfilePhotoCache(ctx.state.user.uid || 'u1', null);
  ctx.updateMyAvatar();

  // Send a real message (no simulated reply).
  els['msg-input'].value = 'Hello real friend';
  ctx.sendMessage();
  await sleep(10);
  check('sendMessage used Firestore, not local push', calls.some((c) => c[0] === 'sendChatMessage' && c[2] === 'Hello real friend'));

  // ---- Notifications for messages (local, not push) ----
  // Fake the @capacitor/local-notifications bridge; the app reaches
  // it through window.Capacitor exactly as on the installed app.
  const lnScheduled = [];
  const lnListeners = {};
  const fakeLN = {
    checkPermissions: () => Promise.resolve({ display: 'granted' }),
    requestPermissions: () => Promise.resolve({ display: 'granted' }),
    schedule: (opts) => { (opts.notifications || []).forEach((n) => lnScheduled.push(n)); return Promise.resolve(); },
    addListener: (ev, fn) => { lnListeners[ev] = fn; return Promise.resolve(); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: fakeLN } };
  // ---- Notification permission is asked on entering the app ----
  // A first call/message arriving while backgrounded could not show
  // the system dialog, so the request failed and notifications were
  // marked denied forever. Entering the app (foreground) asks once,
  // while the permission is still undecided. (Called directly here:
  // enterApp() itself would re-run startRealChats and reset the
  // chat baseline the tests below rely on; the static suite asserts
  // enterApp wires this function.)
  let reqPermCalls = 0;
  fakeLN.checkPermissions = () => Promise.resolve({ display: 'prompt' });
  fakeLN.requestPermissions = () => { reqPermCalls++; return Promise.resolve({ display: 'granted' }); };
  ctx.requestNotifPermissionOnEnter();
  await sleep(10);
  check('entering the app asks for notification permission once', reqPermCalls === 1);
  // Already decided: asking again does not re-ask.
  fakeLN.checkPermissions = () => Promise.resolve({ display: 'granted' });
  ctx.requestNotifPermissionOnEnter();
  await sleep(10);
  check('asking with permission granted does not re-ask', reqPermCalls === 1);
  fakeLN.requestPermissions = () => Promise.resolve({ display: 'granted' });
  const chatDoc = (lastMessageId, lastMessageBy, lastMessage) => [{ _id: 'dm_u1_u2', participants: ['u1', 'u2'], type: 'dm', name: '', lastMessage, lastMessageBy, lastMessageId, updatedAt: { toMillis: () => Date.now() }, typing: {} }];
  ctx.closeChat(); // the chat must NOT be open for its messages to notify
  ctx._chatsCb(chatDoc('m100', 'u2', 'Hello again'));
  await sleep(20);
  check('new message in another chat notifies (native)', lnScheduled.length === 1 && lnScheduled[0].title === 'Renamed Friend' && lnScheduled[0].body === 'Hello again' && lnScheduled[0].extra.chatId === 'dm_u1_u2');
  // Same lastMessageId again: no duplicate notification.
  ctx._chatsCb(chatDoc('m100', 'u2', 'Hello again'));
  await sleep(20);
  check('same message id does not notify twice', lnScheduled.length === 1);
  // My own message: never notifies.
  ctx._chatsCb(chatDoc('m101', 'u1', 'My own message'));
  await sleep(20);
  check('own message does not notify', lnScheduled.length === 1);
  // Muted chat: silent.
  ctx.getChat('dm_u1_u2').muted = true;
  ctx._chatsCb(chatDoc('m102', 'u2', 'Muted hello'));
  await sleep(20);
  check('muted chat does not notify', lnScheduled.length === 1);
  ctx.getChat('dm_u1_u2').muted = false;
  // Open chat: no notification (already reading it).
  ctx.openChat('dm_u1_u2');
  ctx._chatsCb(chatDoc('m103', 'u2', 'While open'));
  await sleep(20);
  check('open chat does not notify', lnScheduled.length === 1);
  ctx.closeChat();
  // Message notifications off: messages stay silent, calls still ring.
  ctx.state.settings.notifMessages = false;
  ctx._chatsCb(chatDoc('m104', 'u2', 'Messages off'));
  await sleep(20);
  check('message notifications off silences messages', lnScheduled.length === 1);
  ctx.notifyIncomingCall('call-msg-off', 'Caller', '📞 Incoming voice call');
  await sleep(20);
  check('message notifications off still lets calls notify', lnScheduled.filter((n) => n.extra && n.extra.kind === 'call').length === 1);
  ctx.state.settings.notifMessages = true;
  // Call notifications off: calls stay silent, messages still notify.
  ctx.state.settings.notifCalls = false;
  ctx.notifyIncomingCall('call-off', 'Caller', '📞 Incoming voice call');
  await sleep(20);
  check('call notifications off silences calls', lnScheduled.filter((n) => n.extra && n.extra.kind === 'call').length === 1);
  ctx._chatsCb(chatDoc('m105', 'u2', 'Calls off'));
  await sleep(20);
  check('call notifications off still lets messages notify', lnScheduled.length === 3);
  ctx.state.settings.notifCalls = true;
  // Legacy master: saved settings that predate the split have no
  // split fields, so the old master still decides.
  delete ctx.state.settings.notifMessages; delete ctx.state.settings.notifCalls;
  ctx.state.settings.notifications = false;
  ctx._chatsCb(chatDoc('m106', 'u2', 'Legacy off'));
  await sleep(20);
  check('legacy master off silences messages', lnScheduled.length === 3);
  ctx.notifyIncomingCall('call-legacy-off', 'Caller', '📞 Incoming voice call');
  await sleep(20);
  check('legacy master off silences calls', lnScheduled.filter((n) => n.extra && n.extra.kind === 'call').length === 1);
  ctx.state.settings.notifications = true;
  ctx.state.settings.notifMessages = true; ctx.state.settings.notifCalls = true;
  // The Settings toggles flip their own switch only.
  ctx.toggleNotifMessages();
  check('message toggle turns messages off', ctx.state.settings.notifMessages === false && ctx.state.settings.notifCalls === true);
  ctx.toggleNotifMessages();
  check('message toggle turns messages back on', ctx.state.settings.notifMessages === true);
  ctx.toggleNotifCalls();
  check('call toggle turns calls off', ctx.state.settings.notifCalls === false && ctx.state.settings.notifMessages === true);
  ctx.toggleNotifCalls();
  check('call toggle turns calls back on', ctx.state.settings.notifCalls === true);
  // The toggles mirror into the native service's SharedPreferences
  // (the service cannot read WebView localStorage) — each toggle
  // mirrors its own switch, the master mirrors both, and starting
  // the service syncs the current values.
  check('entering the app syncs notification prefs to native', kaNotifPrefs.indexOf('messages:true') !== -1 && kaNotifPrefs.indexOf('calls:true') !== -1);
  ctx.toggleNotifMessages();
  check('message toggle mirrors off to native', kaNotifPrefs.slice(-2).join(',') === 'messages:false,calls:true' && ctx.state.settings.notifMessages === false);
  ctx.toggleNotifMessages();
  check('message toggle mirrors on to native', kaNotifPrefs.slice(-2).join(',') === 'messages:true,calls:true' && ctx.state.settings.notifMessages === true);
  ctx.toggleNotifCalls();
  check('call toggle mirrors off to native', kaNotifPrefs.slice(-2).join(',') === 'messages:true,calls:false' && ctx.state.settings.notifCalls === false);
  ctx.toggleNotifCalls();
  check('call toggle mirrors on to native', kaNotifPrefs.slice(-2).join(',') === 'messages:true,calls:true' && ctx.state.settings.notifCalls === true);
  ctx.toggleNotifications();
  check('master toggle off mirrors both to native', kaNotifPrefs.slice(-2).join(',') === 'messages:false,calls:false' && ctx.state.settings.notifMessages === false && ctx.state.settings.notifCalls === false);
  ctx.toggleNotifications();
  check('master toggle on mirrors both to native', kaNotifPrefs.slice(-2).join(',') === 'messages:true,calls:true' && ctx.state.settings.notifMessages === true && ctx.state.settings.notifCalls === true);
  // A ringing call id notifies once even if asked twice (the prompt
  // re-renders when the caller's profile loads).
  const callNotifsBefore = lnScheduled.filter((n) => n.extra && n.extra.kind === 'call').length;
  ctx.notifyIncomingCall('dup-call', 'Caller', '📞 Incoming voice call');
  ctx.notifyIncomingCall('dup-call', 'Caller', '📞 Incoming voice call');
  await sleep(20);
  check('same call id notifies once', lnScheduled.filter((n) => n.extra && n.extra.kind === 'call').length === callNotifsBefore + 1);
  // Tapping the notification opens the chat.
  lnListeners['localNotificationActionPerformed']({ notification: { extra: { kind: 'message', chatId: 'dm_u1_u2' } } });
  check('notification tap opens the chat', ctx.currentChatId === 'dm_u1_u2');
  ctx.closeChat();

  // Web fallback: browser Notification API when the plugin is absent.
  delete ctx.Capacitor;
  const webNotifs = [];
  function FakeNotification(title, opts) { this.title = title; this.body = opts && opts.body; this.tag = opts && opts.tag; webNotifs.push(this); this.onclick = null; this.close = function () {}; }
  FakeNotification.permission = 'granted';
  FakeNotification.requestPermission = () => Promise.resolve('granted');
  ctx.Notification = FakeNotification;
  ctx._chatsCb(chatDoc('m105', 'u2', 'Web hello'));
  await sleep(20);
  check('web fallback shows a browser notification', webNotifs.length === 1 && webNotifs[0].title === 'Renamed Friend' && webNotifs[0].body === 'Web hello');
  webNotifs[0].onclick();
  check('web notification click opens the chat', ctx.currentChatId === 'dm_u1_u2');
  ctx.closeChat();
  delete ctx.Notification;

  // ---- Profile view: the other person sees the live profile ----
  ctx.openChatInfoFor('dm_u1_u2');
  let infoHtml = els['modal-card'].innerHTML || '';
  check('profile view shows the live name', infoHtml.indexOf('Renamed Friend') !== -1);
  check('profile view shows the bio', infoHtml.indexOf('>hi<') !== -1);
  check('profile view shows the phone', infoHtml.indexOf('+918888888888') !== -1);
  // A rename while the view is open re-renders it live.
  ctx._profileCb['u2']({ uid: 'u2', displayName: 'Friend Again', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'new bio' });
  await sleep(10);
  infoHtml = els['modal-card'].innerHTML || '';
  check('rename updates the open profile view', infoHtml.indexOf('Friend Again') !== -1 && infoHtml.indexOf('new bio') !== -1);
  ctx.closeModal();
  // Real group: members show live profile names, never raw uids.
  ctx.upsertRealChat({ _id: 'g1', participants: ['u1', 'u2', 'u3'], type: 'group', name: 'Test Group', lastMessage: '', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  ctx.openChatInfoFor('g1');
  infoHtml = els['modal-card'].innerHTML || '';
  check('group members show live profile names', infoHtml.indexOf('Friend Again') !== -1 && infoHtml.indexOf('Third') !== -1);
  check('group members never show raw uids', infoHtml.indexOf('>u2<') === -1 && infoHtml.indexOf('>u3<') === -1);
  // The admin (creator, first participant) can add and remove members.
  check('real group info offers Add member to the admin', infoHtml.indexOf('Add member') !== -1);
  check('real group info offers Remove to the admin', infoHtml.indexOf('Remove') !== -1);
  check('group members show presence', infoHtml.indexOf('last seen recently') !== -1);
  ctx.closeModal();

  // New chat: find a real user by phone, start DM.
  ctx.openRealNewChat();
  ctx.document.getElementById('real-search-input').value = '+918888888888';
  ctx.searchRealUser();
  await sleep(10);
  check('search found Friend', (els['real-search-results'].innerHTML || '').indexOf('Friend') !== -1);
  ctx.startRealChatWith('u2', 'Friend');
  await sleep(10);
  check('ensureDM called for u2', calls.some((c) => c[0] === 'ensureDM' && c[1] === 'u2'));

  // Logout asks for confirmation (in-page modal), then signs out of Firebase.
  ctx.logout();
  check('logout asks for confirmation', !els['modal']._cls.has('hidden'));
  ctx.ksriConfirmYes();
  check('logout called Firebase signOut', calls.some((c) => c[0] === 'signOut'));
  check('realMode false after logout', ctx.realMode === false);

  // Email sign-in (password + link) was removed with demo mode:
  // sign-in is Google only now. The Google flows are exercised in
  // the 'Sign in with Google' section below; the next section picks
  // up from this signed-out state.

  // ---- Failed profile lookup: never a blank screen ----
  // The boot "Signing you in…" wait hides the auth screen; if the
  // profile lookup then fails for a user with no local profile, the
  // app must show profile setup on a VISIBLE screen with a plain
  // message and a retry — not a blank screen with no buttons.
  ctx.KsriFirebase.user = { uid: 'uX', email: 'ghost@ksri.app' };
  const savedGetProfile = ctx.KsriFirebase.getUserProfile;
  ctx.KsriFirebase.getUserProfile = () => Promise.reject(new Error('offline'));
  els['auth-screen']._cls.add('hidden');
  els['app-screen']._cls.add('hidden');
  ctx.enterAfterSignIn();
  await sleep(10);
  check('failed lookup shows auth screen, not blank', !els['auth-screen']._cls.has('hidden'));
  check('failed lookup shows profile setup', !els['step-profile']._cls.has('hidden'));
  check('failed lookup shows plain error', !els['profile-error']._cls.has('hidden') && (els['profile-error'].textContent || '').indexOf('load your saved profile') !== -1);
  check('failed lookup shows retry button', !els['profile-retry']._cls.has('hidden'));
  // Retry with a working lookup, back as the real user: re-entering
  // as u1 re-syncs the real chat (otherUid u2, name Friend), so the
  // call checks below still see the right chat. Retrying as the ghost
  // uid would re-point the chat at u1 and break them.
  ctx.KsriFirebase.getUserProfile = savedGetProfile;
  ctx.KsriFirebase.user = { uid: 'u1', email: 'returning@ksri.app' };
  ctx.retryProfileLookup();
  await sleep(10);
  check('retry after failed lookup enters app', !els['app-screen']._cls.has('hidden'));

  // ---- Real 1:1 calls (WebRTC signalling, item 4) ----
  // Fake AudioContext (same shape as tests/ksri.test.js): records every
  // oscillator so the ring patterns can be asserted without real sound.
  function FakeAudioContext() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
    this.createdOscs = [];
    this.createdGains = [];
    this.resumeCalls = 0;
  }
  FakeAudioContext.prototype.resume = function () { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); };
  FakeAudioContext.prototype.createOscillator = function () {
    const o = {
      type: '', frequency: { value: 0 }, started: false, stopped: false,
      connect: function () {},
      start: function () { this.started = true; },
      stop: function () { this.stopped = true; }
    };
    this.createdOscs.push(o);
    return o;
  };
  FakeAudioContext.prototype.createGain = function () {
    const g = {
      gain: { value: 0, setValueAtTime: function () {}, linearRampToValueAtTime: function () {} },
      connect: function () {}, disconnect: function () {}
    };
    this.createdGains.push(g);
    return g;
  };
  const vibrateCalls = [];
  const oscCount = () => (ctx.ringtoneCtx ? ctx.ringtoneCtx.createdOscs.length : 0);
  ctx.AudioContext = FakeAudioContext;
  ctx.navigator.vibrate = (p) => { vibrateCalls.push(p); return true; };
  // Fake WebRTC: a stub peer connection + a stub media stream.
  const fakeTrack = { enabled: true, kind: 'video', stop() {} };
  const videoSender = { track: fakeTrack, replaced: [], replaceTrack(t) { this.replaced.push(t); this.track = t; return Promise.resolve(); } };
  // Fake WebRTC data channel: send() delivers straight to the linked
  // peer channel's onmessage, so a sender/receiver pair can be
  // looped back in the tests with dc.peer = otherDc.
  class FakeDC {
    constructor(label) { this.label = label; this.readyState = 'connecting'; this.bufferedAmount = 0; this.binaryType = 'blob'; this.peer = null; this.sent = []; }
    send(data) { this.sent.push(data); if (this.peer && this.peer.onmessage) this.peer.onmessage({ data }); }
    close() { this.readyState = 'closed'; if (this.onclose) this.onclose(); }
  }
  class FakePC {
    constructor(config) { this.config = config; this.tracks = []; this.ice = []; this.closed = false; this.connectionState = 'new'; this.restartCalls = 0; }
    addTrack(t) { this.tracks.push(t); }
    getSenders() { return [videoSender]; }
    createDataChannel(label) { this.dc = new FakeDC(label); return this.dc; }
    createOffer() { return Promise.resolve({ type: 'offer', sdp: 'fake-offer' }); }
    createAnswer() { return Promise.resolve({ type: 'answer', sdp: 'fake-answer' }); }
    setLocalDescription(d) { this.localDescription = d; return Promise.resolve(); }
    setRemoteDescription(d) { this.remoteDescription = d; return Promise.resolve(); }
    addIceCandidate(c) { this.ice.push(c); return Promise.resolve(); }
    restartIce() { this.restartCalls++; if (this.onnegotiationneeded) this.onnegotiationneeded(); }
    close() { this.closed = true; }
  }
  const fakeStream = { getTracks: () => [fakeTrack], getAudioTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] };
  ctx.RTCPeerConnection = FakePC;
  ctx.navigator.mediaDevices = { getUserMedia: () => Promise.resolve(fakeStream) };
  // Outgoing: startCall on a real 1:1 chat routes to WebRTC, not the sim.
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  check('real call creates a Firestore call invite', calls.some((c) => c[0] === 'createCall' && c[1] === 'u2' && c[2] === 'voice'));
  check('real call screen shows Calling', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Calling') !== -1);
  check('real call has a peer connection', !!ctx.realCall && !!ctx.realCall.pc);
  check('outgoing call plays the ringback tone', ctx.ringtoneKind === 'ringback' && !!ctx.ringtoneCtx && ctx.ringtoneCtx.createdOscs.some((o) => o.frequency.value === 440));
  // Callee answers: the call doc flips to connected with an answer.
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('answer sets the remote description', ctx.realCall && ctx.realCall.pc.remoteDescription && ctx.realCall.pc.remoteDescription.sdp === 'fake-answer');
  check('call marked connected on answer', ctx.realCall && ctx.realCall.connected === true);
  // Caller side: a fresh answer (the callee's reply to an ICE-restart
  // re-offer) is applied without re-running the connect UI.
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer-2' } });
  await sleep(10);
  check('caller applies a re-answer after restart', ctx.realCall && ctx.realCall.pc.remoteDescription && ctx.realCall.pc.remoteDescription.sdp === 'fake-answer-2');
  check('re-answer keeps the call connected', ctx.realCall && ctx.realCall.connected === true);
  check('ringback stops when the call connects', ctx.ringtoneKind === null);
  const pcOut = ctx.realCall.pc;
  const callsBefore = ctx.state.calls.length;
  ctx.endRealCall();
  await sleep(10);
  check('endRealCall signals Firestore', calls.some((c) => c[0] === 'endCall' && c[1] === 'call_123'));
  check('call screen hidden after end', els['call-screen']._cls.has('hidden'));
  check('call history entry added', ctx.state.calls.length === callsBefore + 1 && ctx.state.calls[0].name === 'Friend');
  check('peer connection closed', pcOut.closed === true && ctx.realCall === null);
  // Two chats share one name, demo copy first: the call must still
  // reach the REAL contact, never the demo copy's fake screen.
  ctx.state.chats.unshift({ id: 'demo-friend', name: 'Friend', color: '#999', real: false, isGroup: false, messages: [] });
  const u2CallsBefore = calls.filter((c) => c[0] === 'createCall' && c[1] === 'u2').length;
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  check('same-name demo copy does not swallow a real call', calls.filter((c) => c[0] === 'createCall' && c[1] === 'u2').length === u2CallsBefore + 1);
  ctx.state.chats = ctx.state.chats.filter((c) => c.id !== 'demo-friend');
  ctx.endRealCall();
  await sleep(10);
  // A real chat with no linked contact says so plainly — no fake
  // "Calling…" timer that runs forever while the other phone sees nothing.
  const friendChat = ctx.getChat('dm_u1_u2');
  const savedOtherUid = friendChat.otherUid;
  friendChat.otherUid = null;
  ctx.startCall('Friend', 'voice');
  await sleep(10);
  check('real chat with no contact says so plainly', (els['toast'].textContent || '').indexOf('not linked to a contact') !== -1);
  check('real chat with no contact shows no fake call screen', els['call-screen']._cls.has('hidden'));
  friendChat.otherUid = savedOtherUid;
  // Incoming: prompt, accept (answers the offer), decline.
  const incOscsBefore = oscCount();
  ctx._incomingCb([{ _id: 'call_9', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  check('incoming call prompt shown', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
  check('incoming call Accept button is a complete handler', (els['call-screen'].innerHTML || '').indexOf("acceptRealCall('call_9','voice')") !== -1);
  check('incoming call rings two tones', ctx.ringtoneKind === 'incoming' && oscCount() === incOscsBefore + 2 && ctx.ringtoneCtx.createdOscs.slice(-2).map((o) => o.frequency.value).join(',') === '880,1320');
  check('incoming call vibrates', vibrateCalls.some((p) => Array.isArray(p) && p.join(',') === '400,400,400,2000'));
  ctx.acceptRealCall('call_9', 'voice');
  await sleep(20);
  check('accept stops the incoming ring', ctx.ringtoneKind === null);
  ctx._callDocCb({ _id: 'call_9', from: 'u2', to: 'u1', type: 'voice', status: 'ringing', offer: { type: 'offer', sdp: 'fake-offer' } });
  await sleep(20);
  check('accept answers with an SDP answer', calls.some((c) => c[0] === 'answerCall' && c[1] === 'call_9' && c[2] === 'answer'));
  check('accepted call connected', ctx.realCall && ctx.realCall.connected === true);
  check('accepted call stays silent (no ringback for the callee)', ctx.ringtoneKind === null);
  // ---- In-call chat: the floating window over the live call ----
  // The Chat button is on the real 1:1 dock.
  check('real 1:1 call dock has a Chat button', (els['call-screen'].innerHTML || '').indexOf('openInCallChat()') !== -1);
  ctx.openInCallChat();
  await sleep(10);
  check('in-call chat opens the floating window for the call chat', !els['float-window']._cls.has('hidden') && ctx.floatChatId === 'dm_u1_u2');
  check('in-call chat shows the live messages', (els['float-messages'].innerHTML || '').indexOf('Hey from Friend') !== -1);
  check('opening the chat does not end the call', ctx.realCall !== null && ctx.realCall.connected === true && !els['call-screen']._cls.has('hidden') && ctx.realCall.pc.closed !== true);
  // A message from the other side arrives mid-call and appears live.
  ctx.getChat('dm_u1_u2').messages.push({ id: 'm-call', from: 'u2', text: 'can you hear me?', time: Date.now(), ticks: 2 });
  ctx.renderFloatMessages();
  check('new message appears live in the in-call chat', (els['float-messages'].innerHTML || '').indexOf('can you hear me?') !== -1);
  // Send from the panel: a real chat goes through Firestore, call stays up.
  els['float-input'].value = 'yes, loud and clear';
  ctx.sendFloatMessage();
  await sleep(10);
  check('sending from the in-call chat uses Firestore', calls.some((c) => c[0] === 'sendChatMessage' && c[1] === 'dm_u1_u2' && c[2] === 'yes, loud and clear'));
  check('sending from the chat does not stop the call', ctx.realCall !== null && ctx.realCall.pc.closed !== true);
  // A URL in a message renders as a tappable link (float + chat screen).
  ctx.getChat('dm_u1_u2').messages.push({ id: 'm-url', from: 'u2', text: 'docs at https://example.com/guide', time: Date.now(), ticks: 2 });
  ctx.renderFloatMessages();
  check('URL in a message renders as a link in the in-call chat', (els['float-messages'].innerHTML || '').indexOf('href="https://example.com/guide"') !== -1);
  const savedCurrent = ctx.currentChatId;
  ctx.currentChatId = 'dm_u1_u2';
  ctx.renderMessages();
  check('URL in a message renders as a link on the chat screen', (els['messages'].innerHTML || '').indexOf('href="https://example.com/guide"') !== -1);
  // Link preview: the same URL message renders a card in the floating
  // window and on the chat screen. No fetch exists in this harness,
  // so the card is the fallback (favicon + domain + URL as title) —
  // a blocked fetch still renders the card, and the link stays tappable.
  check('URL message renders a preview card in the in-call chat', (els['float-messages'].innerHTML || '').indexOf('link-preview') !== -1);
  check('preview card shows the domain with a favicon', (els['float-messages'].innerHTML || '').indexOf('s2/favicons?domain=example.com') !== -1);
  check('preview card uses the URL itself as the fallback title', (els['float-messages'].innerHTML || '').indexOf('https://example.com/guide') !== -1);
  check('preview card keeps the link tappable in the in-call chat', (els['float-messages'].innerHTML || '').indexOf('class="msg-link"') !== -1);
  check('URL message renders a preview card on the chat screen', (els['messages'].innerHTML || '').indexOf('link-preview') !== -1);
  check('preview card shows the domain on the chat screen', (els['messages'].innerHTML || '').indexOf('s2/favicons?domain=example.com') !== -1);
  check('preview card keeps the link tappable on the chat screen', (els['messages'].innerHTML || '').indexOf('class="msg-link"') !== -1);
  ctx.currentChatId = savedCurrent;
  // Close the chat: the call screen is back, call still connected, timer alive.
  ctx.closeFloatingChat();
  check('closing the chat shows the call screen again', !els['call-screen']._cls.has('hidden') && ctx.realCall !== null && ctx.realCall.connected === true);
  check('call timer still running after switching back', !!els['call-timer'] && !!ctx.callTimerInt);
  // ---- Floating call window (in-app) ----
  // The dock has a Float button; floating hides the call screen and
  // shows the small window, and the call keeps going.
  check('real 1:1 call dock has a Float button', (els['call-screen'].innerHTML || '').indexOf('floatCall()') !== -1);
  ctx.floatCall();
  check('floating the call hides the call screen', els['call-screen']._cls.has('hidden') && !els['call-float']._cls.has('hidden'));
  check('floated call shows the peer name', (els['call-float-name'].textContent || '') === 'Friend');
  check('voice call float shows the voice strip, no video', !els['call-float-voice']._cls.has('hidden') && els['float-call-video']._cls.has('hidden'));
  check('floating does not end the call', ctx.realCall !== null && ctx.realCall.connected === true && ctx.realCall.pc.closed !== true);
  // Drag it, then Back restores the full call.
  ctx.callFloatDragStart({ clientX: 300, clientY: 200, preventDefault: function () {} });
  (listeners['pointermove'] || []).forEach(function (fn) { fn({ clientX: 320, clientY: 230 }); });
  check('dragging moves the floating call window', els['call-float'].style.left === '20px' && els['call-float'].style.top === '30px');
  (listeners['pointerup'] || []).forEach(function (fn) { fn({}); });
  ctx.closeModal();
  ctx.handleBackButton();
  check('back restores the full call screen', !els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden') && ctx.realCall !== null && ctx.realCall.connected === true);
  check('call timer still running after restoring from the float', !!els['call-timer'] && !!ctx.callTimerInt);
  // Picture-in-picture: the float's pop-out button enters native PiP
  // (fake plugin here); leaving PiP restores the normal layout.
  ctx.floatCall();
  let fakePipInPip = false;
  const fakePip = {
    isSupported: () => Promise.resolve({ supported: true }),
    isInPip: () => Promise.resolve({ inPip: fakePipInPip }),
    enterPip: () => { fakePipInPip = true; return Promise.resolve({ entered: true }); }
  };
  const savedCap = ctx.Capacitor;
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriPip: fakePip }, registerPlugin: (n) => (n === 'KsriPip' ? fakePip : null) };
  ctx.pipPluginCache = null;
  ctx.maybeCheckPipSupport();
  await sleep(10);
  check('PiP probe shows the pop-out button on the float', ctx.pipSupported === true && !els['call-float-pip-btn']._cls.has('hidden'));
  ctx.enterPipFromFloat();
  await sleep(10);
  check('entering PiP hides the in-app float and brings the call screen back', els['call-float']._cls.has('hidden') && !els['call-screen']._cls.has('hidden'));
  check('entering PiP starts the exit watch', !!ctx.pipPollInt);
  fakePipInPip = false;
  await sleep(1200);
  check('leaving PiP stops the exit watch', !ctx.pipPollInt);
  // If the system refuses PiP, the call stays in the app float.
  fakePip.enterPip = () => Promise.resolve({ entered: false });
  ctx.floatCall();
  ctx.enterPipFromFloat();
  await sleep(10);
  check('refused PiP keeps the call in the app float', !els['call-float']._cls.has('hidden') && els['call-screen']._cls.has('hidden'));
  check('refused PiP says so plainly', (els['toast'].textContent || '').indexOf('Could not float') !== -1);
  ctx.Capacitor = savedCap;
  ctx.pipPluginCache = null;
  // Float again and end from the float: the call ends properly.
  ctx.endCallFromFloat();
  await sleep(10);
  check('ending from the float ends the call', ctx.realCall === null);
  check('ending from the float hides both the float and the screen', els['call-float']._cls.has('hidden') && els['call-screen']._cls.has('hidden'));
  check('accepted call ended cleanly', ctx.realCall === null);
  // ---- Incoming-call notification (backgrounded app only) ----
  // The fake bridge was deleted for the web-fallback test above, so
  // install it again; schedule() still records into lnScheduled.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: fakeLN } };
  ctx.document.hidden = true; // backgrounded
  ctx._incomingCb([{ _id: 'call_10', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(20);
  check('backgrounded incoming call notifies', lnScheduled.some((n) => n.title.indexOf('Friend') !== -1 && n.body.indexOf('Incoming voice call') !== -1));
  // Same ringing call re-delivered: still one notification.
  const lnBefore = lnScheduled.length;
  ctx._incomingCb([{ _id: 'call_10', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(20);
  check('same ringing call does not notify twice', lnScheduled.length === lnBefore);
  ctx.declineRealCall('call_10');
  await sleep(10);
  // Foreground: the prompt + ringtone are the notification — no tray entry.
  ctx.document.hidden = false;
  const lnFgBefore = lnScheduled.length;
  ctx._incomingCb([{ _id: 'call_11', from: 'u2', to: 'u1', type: 'video', status: 'ringing' }]);
  await sleep(20);
  check('foreground incoming call does not notify', lnScheduled.length === lnFgBefore);
  check('foreground incoming call still shows the prompt', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming video call') !== -1);
  ctx.declineRealCall('call_11');
  await sleep(10);
  // A listener error used to kill incoming calls silently for the
  // whole session. It now resubscribes, and the new listener works.
  ctx.KSRI_INCOMING_RETRY_MS = 10;
  const incomingCbBefore = ctx._incomingCb;
  ctx._incomingCb(null, new Error('unavailable'));
  await sleep(40);
  check('incoming listener resubscribes after an error', ctx._incomingCb && ctx._incomingCb !== incomingCbBefore);
  delete ctx.KSRI_INCOMING_RETRY_MS;
  ctx._incomingCb([{ _id: 'call_12', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(20);
  check('resubscribed listener still delivers calls', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
  ctx.declineRealCall('call_12');
  await sleep(10);
  delete ctx.Capacitor;
  delete ctx.document.hidden;
  // Outgoing call declined by the other side: ringback stops, call ends.
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  check('second outgoing call rings back', ctx.ringtoneKind === 'ringback');
  ctx._callDocCb({ status: 'declined' });
  await sleep(10);
  check('declined outgoing call stops the ringback', ctx.ringtoneKind === null && ctx.realCall === null);
  // ---- Call connection diagnostics ----
  // A fake PC that emits the candidate types the configured servers
  // would produce: host always, srflx when STUN is configured, relay
  // when a TURN relay is configured — per relay, so the result shows
  // which relay actually works.
  class DiagFakePC {
    constructor(config) { this.config = config; this.closed = false; this.onicecandidate = null; }
    createDataChannel() { return {}; }
    createOffer() { return Promise.resolve({ type: 'offer', sdp: 'fake-offer' }); }
    setLocalDescription() {
      const urls = (this.config.iceServers || []).map((s) => s.urls || '').join(' ');
      const cands = ['candidate:1 1 udp 2122260223 192.168.1.5 5000 typ host generation 0'];
      if (urls.indexOf('stun:') !== -1) cands.push('candidate:2 1 udp 1686052607 203.0.113.9 6000 typ srflx generation 0');
      if (urls.indexOf('global.relay.metered.ca') !== -1) cands.push('candidate:3 1 udp 41885439 198.51.100.7 7000 typ relay generation 0');
      const self = this;
      setTimeout(function () {
        if (self.closed) return;
        cands.forEach(function (c) { if (self.onicecandidate) self.onicecandidate({ candidate: { candidate: c } }); });
        if (self.onicecandidate) self.onicecandidate({ candidate: null });
      }, 0);
      return Promise.resolve();
    }
    close() { this.closed = true; }
  }
  const SavedPC = ctx.RTCPeerConnection;
  ctx.RTCPeerConnection = DiagFakePC;
  const diag = await ctx.runIceDiagnostics();
  check('diagnostics finds the direct path', diag && diag.direct === true);
  check('diagnostics has no dead public relay fields', diag && diag.openrelay === undefined && diag.matrix === undefined);
  check('diagnostics reports Metered state honestly', diag && typeof diag.metered === 'boolean');
  check('diagnostics shows its results on screen', !els['modal']._cls.has('hidden') && (els['modal-card'].innerHTML || '').indexOf('Call connection test') !== -1);
  ctx.closeModal();
  ctx.RTCPeerConnection = SavedPC;
  // ---- Own relay (Metered) ----
  // With the app name + API key configured, the app fetches fresh
  // TURN credentials and uses them first; without them calls use direct STUN only.
  check('metered relay off when unconfigured', ctx.meteredTurnConfig() === null);
  ctx.window.KSRI_METERED_TURN = { app: 'testapp', apiKey: 'key123' };
  check('metered relay on when configured', ctx.meteredTurnConfig() && ctx.meteredTurnConfig().app === 'testapp');
  let meteredFetchUrl = null;
  ctx.fetch = (url) => {
    meteredFetchUrl = url;
    return Promise.resolve({ ok: true, json: () => Promise.resolve([{ urls: 'turn:global.relay.metered.ca:443', username: 'mu', credential: 'mp' }, { urls: ['turn:global.relay.metered.ca:80', 'turns:global.relay.metered.ca:443'], username: 'mu', credential: 'mp' }]) });
  };
  const meteredServers = await ctx.fetchMeteredIceServers();
  check('metered fetch returns the relay servers', meteredServers && meteredServers.length === 3 && meteredServers[0].urls === 'turn:global.relay.metered.ca:443');
  check('metered fetch hits the app subdomain', meteredFetchUrl && meteredFetchUrl.indexOf('testapp.metered.live') !== -1);
  check('calls use the own relay first', ctx.newPeerConnection().config.iceServers.filter((s) => (s.urls || '').indexOf('turn') === 0)[0].urls === 'turn:global.relay.metered.ca:443');
  // A failed fetch leaves direct STUN only; no dead relays return.
  ctx.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve([]) });
  ctx.meteredIceServers = null;
  const meteredFail = await ctx.fetchMeteredIceServers();
  check('failed metered fetch resolves null', meteredFail === null);
  check('failed Metered fetch leaves STUN and no dead relays', ctx.newPeerConnection().config.iceServers.some((s) => s.urls === 'stun:stun.l.google.com:19302') && !ctx.newPeerConnection().config.iceServers.some((s) => /openrelay|matrix/.test(s.urls || '')));
  delete ctx.fetch;
  delete ctx.window.KSRI_METERED_TURN;
  ctx.meteredIceServers = null;
  ctx.meteredTurnFetched = false;
  // Static credential (username + password) works without the apiKey.
  ctx.window.KSRI_METERED_TURN = { username: 'u1', password: 'p1' };
  check('metered static config counts as configured', !!ctx.meteredTurnConfig());
  check('metered static servers use the global relay', ctx.iceServerGroups().metered.some((s) => s.urls === 'turn:global.relay.metered.ca:443' && s.username === 'u1' && s.credential === 'p1'));
  check('calls use the static relay first', ctx.newPeerConnection().config.iceServers.filter((s) => (s.urls || '').indexOf('turn') === 0)[0].urls === 'turn:global.relay.metered.ca:80');
  delete ctx.window.KSRI_METERED_TURN;
  // Caller hangs up before we answer: the ringing doc leaves the
  // listener list — prompt dismissed, ring stopped, logged Missed.
  ctx._incomingCb([{ _id: 'call_10', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  check('second incoming prompt shown', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
  check('second incoming rings', ctx.ringtoneKind === 'incoming');
  ctx._incomingCb([]);
  await sleep(10);
  check('caller hangup dismisses the prompt', els['call-screen']._cls.has('hidden'));
  check('caller hangup stops the ring', ctx.ringtoneKind === null);
  check('caller hangup logged as missed', ctx.state.calls[0].dir === 'missed');
  // Decline: prompt, decline signals Firestore, ring stops, missed.
  ctx._incomingCb([{ _id: 'call_11', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  check('third incoming prompt shown', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
  check('third incoming rings', ctx.ringtoneKind === 'incoming');
  ctx.declineRealCall('call_11');
  check('decline signals Firestore', calls.some((c) => c[0] === 'declineCall' && c[1] === 'call_11'));
  check('declined call stops the ring', ctx.ringtoneKind === null);
  check('declined call logged as missed', ctx.state.calls[0].dir === 'missed');
  // Unanswered for 45s (shortened here): ring stops, prompt dismissed, Missed.
  ctx.KSRI_INCOMING_RING_TIMEOUT_MS = 60;
  ctx._incomingCb([{ _id: 'call_12', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  check('timeout test incoming rings', ctx.ringtoneKind === 'incoming');
  await sleep(150);
  check('unanswered incoming stops ringing', ctx.ringtoneKind === null);
  check('unanswered incoming dismissed', els['call-screen']._cls.has('hidden'));
  check('unanswered incoming logged as missed', ctx.state.calls[0].dir === 'missed');
  delete ctx.KSRI_INCOMING_RING_TIMEOUT_MS;
  // Ringtone off: the prompt still shows, but nothing rings.
  ctx.toggleRingtone();
  check('ringtone toggle turns off', ctx.state.settings.ringtone === false);
  const silentBefore = oscCount();
  ctx._incomingCb([{ _id: 'call_13', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  check('ringtone off: prompt shows but stays silent', !els['call-screen']._cls.has('hidden') && ctx.ringtoneKind === null && oscCount() === silentBefore);
  ctx.declineRealCall('call_13');
  ctx.toggleRingtone();
  check('ringtone toggle turns back on', ctx.state.settings.ringtone === true);
  // Phantom-call guard (2026-12-16): a doc stuck 'ringing' long
  // after the caller gave up (their app died mid-ring) must not
  // prompt, ring or notify on app open — and a prompt that timed
  // out unanswered must not be re-shown by a later snapshot while
  // the doc still says 'ringing' in Firestore.
  ctx._incomingCb([{ _id: 'call_stale', from: 'u2', to: 'u1', type: 'video', status: 'ringing', createdAt: { toMillis: () => Date.now() - 10 * 60 * 1000 } }]);
  await sleep(10);
  check('stale ringing doc does not prompt', els['call-screen']._cls.has('hidden'));
  check('stale ringing doc does not ring', ctx.ringtoneKind === null);
  ctx.KSRI_INCOMING_RING_TIMEOUT_MS = 60;
  const freshDoc = { _id: 'call_fresh', from: 'u2', to: 'u1', type: 'video', status: 'ringing', createdAt: { toMillis: () => Date.now() } };
  ctx._incomingCb([freshDoc]);
  await sleep(10);
  check('fresh ringing doc still prompts', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming video call') !== -1);
  await sleep(150);
  check('fresh doc prompt times out unanswered', els['call-screen']._cls.has('hidden'));
  ctx._incomingCb([freshDoc]);
  await sleep(10);
  check('timed-out doc is not re-shown by a later snapshot', els['call-screen']._cls.has('hidden') && ctx.ringtoneKind === null);
  delete ctx.KSRI_INCOMING_RING_TIMEOUT_MS;
  ctx._incomingCb([]);
  await sleep(10);

  // ---- Simulated calls (no real chat by that name) ----
  // Ported from the old demo harness: with no seeded chats, calling a
  // name that matches no chat still falls through to the simulated
  // call screen — ringtone, accept/decline, Speaker, flip and the
  // in-call chat guard all still work there.
  ctx.startCall('Rahul Sharma', 'voice');
  check('simulated call shows the call screen', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Calling') !== -1);
  check('simulated outgoing call plays the ringback tone', ctx.ringtoneKind === 'ringback' && !!ctx.ringtoneCtx && ctx.ringtoneCtx.createdOscs.some((o) => o.frequency.value === 440));
  ctx.endCall('Rahul Sharma', 'voice');
  check('simulated call ends and adds history', els['call-screen']._cls.has('hidden') && ctx.state.calls[0].name === 'Rahul Sharma' && ctx.state.calls[0].dir === 'outgoing');
  check('simulated end stops the ringtone', ctx.ringtoneKind === null && ctx.ringtoneCtx.createdOscs.every((o) => o.stopped));

  // Incoming simulated call rings (double-ring + vibration); accept
  // stops it and dials out with the ringback; decline stops it and
  // logs Missed.
  const simOscsBefore = ctx.ringtoneCtx.createdOscs.length;
  ctx.simulateIncomingCall();
  check('simulated incoming call shows prompt', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
  check('simulated incoming call rings two tones', ctx.ringtoneKind === 'incoming' && ctx.ringtoneCtx.createdOscs.length === simOscsBefore + 2 && ctx.ringtoneCtx.createdOscs.slice(-2).map((o) => o.frequency.value).join(',') === '880,1320');
  check('simulated incoming call vibrates', vibrateCalls.some((p) => Array.isArray(p) && p.join(',') === '400,400,400,2000'));
  ctx.acceptCall('Rahul Sharma');
  check('simulated accept stops the incoming ring and starts ringback', ctx.ringtoneKind === 'ringback');
  ctx.endCall('Rahul Sharma', 'voice');
  check('simulated end after accept stops the ringback', ctx.ringtoneKind === null);
  ctx.simulateIncomingCall();
  ctx.declineCall();
  check('simulated decline stops the ring and logs missed', ctx.ringtoneKind === null && ctx.state.calls[0].dir === 'missed');

  // Call screen Speaker button: its onclick is toast('Speaker on 🔊'),
  // so toast must be a published global — otherwise the button throws
  // "toast is not defined" and does nothing.
  ctx.startCall('Rahul Sharma', 'voice');
  check('simulated call screen has a Speaker button', (els['call-screen'].innerHTML || '').indexOf('Speaker') !== -1);
  check('Speaker button calls toast', (els['call-screen'].innerHTML || '').indexOf("toast('Speaker on") !== -1);
  check('Speaker handler (toast) is callable', typeof ctx.toast === 'function');
  ctx.toast('Speaker on 🔊');
  check('Speaker toast shows', els['toast'] && els['toast'].textContent === 'Speaker on 🔊');
  ctx.endCall('Rahul Sharma', 'voice');

  // Simulated camera flip: the video call screen has a Flip button,
  // and flipping swaps the preview between front and back — the
  // labels no longer carry "(demo)".
  ctx.startCall('Rahul Sharma', 'video');
  check('simulated video call has a Flip button', (els['call-screen'].innerHTML || '').indexOf('flipDemoCallCamera') !== -1);
  ctx.flipDemoCallCamera();
  check('simulated flip shows the back camera preview', els['demo-video-preview'] && (els['demo-video-preview'].innerHTML || '').indexOf('Back camera preview') !== -1 && (els['demo-video-preview'].innerHTML || '').indexOf('(demo)') === -1);
  check('simulated flip toasts Back camera', els['toast'] && (els['toast'].textContent || '').indexOf('Back camera') !== -1);
  ctx.flipDemoCallCamera();
  check('simulated flip back shows the front preview', els['demo-video-preview'] && (els['demo-video-preview'].innerHTML || '').indexOf('Your video preview') !== -1);
  // In-call chat on a chat-less simulated call: no chat resolves, so
  // the dock has no Chat button, and calling it directly says so
  // plainly instead of crashing or ending the call.
  check('simulated call with no chat has no Chat button', (els['call-screen'].innerHTML || '').indexOf('openInCallChat()') === -1);
  ctx.openInCallChat();
  check('in-call chat with no chat says so plainly', (els['toast'].textContent || '').indexOf('No chat for this call') !== -1);
  check('in-call chat with no chat does not end the call', !els['call-screen']._cls.has('hidden'));
  check('in-call chat with no chat opens no window', els['float-window']._cls.has('hidden'));
  // Floating the simulated call: the small window appears, the call
  // keeps going, Back restores it, and ending from the float ends it.
  check('simulated call screen has a Float button', (els['call-screen'].innerHTML || '').indexOf('floatCall()') !== -1);
  ctx.floatCall();
  check('simulated float hides the call screen and shows the window', els['call-screen']._cls.has('hidden') && !els['call-float']._cls.has('hidden'));
  check('simulated float shows the caller name', (els['call-float-name'].textContent || '') === 'Rahul Sharma');
  check('simulated float shows the voice strip (no real stream)', !els['call-float-voice']._cls.has('hidden'));
  ctx.callFloatDragStart({ clientX: 300, clientY: 200, preventDefault: function () {} });
  (listeners['pointermove'] || []).forEach(function (fn) { fn({ clientX: 320, clientY: 230 }); });
  check('dragging moves the simulated floating call window', els['call-float'].style.left === '20px' && els['call-float'].style.top === '30px');
  (listeners['pointerup'] || []).forEach(function (fn) { fn({}); });
  ctx.closeModal();
  ctx.handleBackButton();
  check('back restores the simulated call screen', !els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden'));
  ctx.floatCall();
  ctx.endCallFromFloat();
  check('ending the simulated call from the float ends it', els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden') && ctx.state.calls[0].name === 'Rahul Sharma');
  ctx.endCall('Rahul Sharma', 'video');

  // Ringtone off: the prompt still shows, but nothing rings.
  ctx.toggleRingtone();
  check('ringtone toggle turns off (simulated)', ctx.state.settings.ringtone === false);
  const simSilentBefore = ctx.ringtoneCtx.createdOscs.length;
  ctx.simulateIncomingCall();
  check('ringtone off: simulated prompt shows but stays silent', !els['call-screen']._cls.has('hidden') && ctx.ringtoneKind === null && ctx.ringtoneCtx.createdOscs.length === simSilentBefore);
  ctx.declineCall();
  ctx.toggleRingtone();
  check('ringtone toggle turns back on (simulated)', ctx.state.settings.ringtone === true);

  // ---- Media connection: TURN relay, explicit play, dead-ICE timeout ----
  // The peer connection must carry a TURN relay: STUN alone cannot get
  // through CGNAT / symmetric NAT on mobile networks, so ICE never
  // connects and no media flows while signalling works fine.
  const iceServers = (ctx.newPeerConnection().config.iceServers || []);
  check('peer connection keeps the Google STUN servers', iceServers.some((s) => s.urls === 'stun:stun.l.google.com:19302') && iceServers.some((s) => s.urls === 'stun:stun1.l.google.com:19302'));
  check('peer connection excludes dead OpenRelay/Matrix relays', !iceServers.some((s) => /openrelay|matrix/.test(s.urls || '')));
  // Remote media is explicitly played, not just attached: outgoing
  // voice call, answer, then the remote track arrives.
  ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS = 200;
  const remoteStream = { getTracks: () => [] };
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  const pcMedia = ctx.realCall.pc;
  pcMedia.ontrack({ streams: [remoteStream] });
  check('remote audio attached on track', els['remote-audio'].srcObject === remoteStream);
  check('remote audio plays at full volume unmuted', els['remote-audio'].volume === 1 && els['remote-audio'].muted === false && els['remote-audio'].playCalls >= 1);
  check('remote video element also plays on track', els['remote-video'].srcObject === remoteStream && els['remote-video'].playCalls >= 1);
  // Re-rendering the call screen re-attaches the remote stream with a play.
  const playBefore = els['remote-audio'].playCalls;
  ctx.showRealCallScreen(ctx.realCall, 'Connected');
  check('call screen re-render replays the remote audio', els['remote-audio'].srcObject === remoteStream && els['remote-audio'].playCalls > playBefore);
  // Floating a video call: the float shows the remote video (muted —
  // the audio still plays once, through the call screen).
  const videoStream = { getTracks: () => [{ kind: 'video' }], getVideoTracks: () => [{ kind: 'video' }], getAudioTracks: () => [] };
  pcMedia.ontrack({ streams: [videoStream] });
  ctx.floatCall();
  check('video call float shows the remote video', els['float-call-video'].srcObject === videoStream && els['float-call-video'].muted === true && els['float-call-video'].playCalls >= 1);
  check('video call float hides the voice strip', els['call-float-voice']._cls.has('hidden'));
  check('floating a video call does not stop the audio', els['remote-audio'].srcObject === videoStream && els['remote-audio'].muted === false);
  ctx.restoreCallFloat();
  check('restoring a video call brings the screen back', !els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden'));
  // A re-render while floated must not bring the full screen back.
  ctx.floatCall();
  ctx.showRealCallScreen(ctx.realCall, 'Connected');
  check('re-render while floated keeps the call screen hidden', els['call-screen']._cls.has('hidden') && !els['call-float']._cls.has('hidden'));
  check('re-render while floated keeps the float video', els['float-call-video'].srcObject === videoStream);
  ctx.restoreCallFloat();
  pcMedia.ontrack({ streams: [remoteStream] });
  // ICE connects: the call is media-connected and survives past the timeout.
  pcMedia.connectionState = 'connected';
  pcMedia.onconnectionstatechange();
  check('ICE connected marks media-connected', ctx.realCall && ctx.realCall.mediaConnected === true);
  await sleep(300);
  check('media-connected call stays up past the timeout', ctx.realCall !== null && !els['call-screen']._cls.has('hidden'));
  // ICE fails after media flowed: the call RESTARTS instead of dying
  // (backgrounding for screen-share consent starves ICE) — it ends
  // only if the restart does not recover in time.
  ctx.KSRI_ICE_RESTART_MS = 80;
  pcMedia.connectionState = 'failed';
  pcMedia.onconnectionstatechange();
  await sleep(10);
  check('ICE failed after connected restarts instead of ending', ctx.realCall !== null && pcMedia.restartCalls === 1);
  check('ICE restart sends a fresh offer', calls.some((c) => c[0] === 'updateCallOffer' && c[1] === 'call_123'));
  // Recovery: ICE connects again — the call survives, no end.
  pcMedia.connectionState = 'connected';
  pcMedia.onconnectionstatechange();
  check('ICE recovery after restart keeps the call up', ctx.realCall !== null && ctx.realCall.iceRestarting === false);
  await sleep(150);
  check('recovered call still up past the restart window', ctx.realCall !== null);
  // A second failure that never recovers ends the call plainly.
  pcMedia.connectionState = 'failed';
  pcMedia.onconnectionstatechange();
  await sleep(10);
  check('second ICE failure restarts again', ctx.realCall !== null && pcMedia.restartCalls === 2);
  await sleep(150);
  check('unrecovered ICE failure ends the call', ctx.realCall === null);
  check('unrecovered ICE failure says so plainly', (els['toast'].textContent || '').indexOf('Call could not connect') !== -1);
  delete ctx.KSRI_ICE_RESTART_MS;
  // Signalling-connected but ICE never connects: the timeout ends it.
  ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS = 60;
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('dead-ICE call shows Connected while waiting', ctx.realCall && ctx.realCall.connected === true && !els['call-screen']._cls.has('hidden'));
  await sleep(150);
  check('dead-ICE call ends after the media timeout', ctx.realCall === null);
  check('dead-ICE call says so plainly', (els['toast'].textContent || '').indexOf('Call could not connect') !== -1);
  // ICE fails before any answer (not yet connected): ends at once, as before.
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  const pcEarly = ctx.realCall.pc;
  pcEarly.connectionState = 'failed';
  pcEarly.onconnectionstatechange();
  check('ICE failed before answer ends the call at once', ctx.realCall === null);
  // Callee side: accept, answer the offer, ICE connects, media flows.
  ctx._incomingCb([{ _id: 'call_14', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  ctx.acceptRealCall('call_14', 'voice');
  await sleep(20);
  ctx._callDocCb({ _id: 'call_14', from: 'u2', to: 'u1', type: 'voice', status: 'ringing', offer: { type: 'offer', sdp: 'fake-offer' } });
  await sleep(20);
  check('callee call connected after accepting', ctx.realCall && ctx.realCall.connected === true);
  const pcCallee = ctx.realCall.pc;
  pcCallee.connectionState = 'connected';
  pcCallee.onconnectionstatechange();
  check('callee ICE connected marks media-connected', ctx.realCall && ctx.realCall.mediaConnected === true);
  // Callee side: a re-offer (ICE restart from the caller) is answered
  // as an update, and the call stays up (no timer reset, no re-ring).
  ctx._callDocCb({ _id: 'call_14', from: 'u2', to: 'u1', type: 'voice', status: 'ringing', offer: { type: 'offer', sdp: 'fake-offer-2' } });
  await sleep(20);
  check('callee answers an ICE-restart re-offer', calls.some((c) => c[0] === 'updateCallAnswer' && c[1] === 'call_14' && c[3] === 'fake-answer'));
  check('re-offer keeps the call up', ctx.realCall !== null && ctx.realCall.connected === true);
  ctx.endRealCall();
  await sleep(10);
  delete ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS;

  // ---- Ringing is not a media failure: the caller rings up to 45s ----
  // The media timeout must never run while the call is still ringing:
  // a call unanswered for 15s used to die with "Call could not connect".
  ctx.KSRI_RING_TIMEOUT_MS = 60;
  ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS = 5000;
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  check('ringing call still up while waiting for an answer', ctx.realCall !== null && ctx.realCall.connected === false);
  await sleep(150);
  check('unanswered call ends after the ring timeout', ctx.realCall === null);
  check('unanswered call says No answer plainly', (els['toast'].textContent || '').indexOf('No answer') !== -1);
  check('unanswered call logged as missed', ctx.state.calls[0].duration === 'Missed');
  // Answer before the ring timeout: the ring timer clears and the call
  // stays up (the media window restarts on answer instead).
  ctx.KSRI_RING_TIMEOUT_MS = 200;
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('answered call clears the ring timer', ctx.realCall && ctx.realCall.connected === true);
  await sleep(300);
  check('answered call still up past the old ring timeout', ctx.realCall !== null);
  ctx.endRealCall();
  await sleep(10);
  delete ctx.KSRI_RING_TIMEOUT_MS;
  delete ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS;

  // ---- Real screen sharing in a live 1:1 video call (Task 2) ----
  // getDisplayMedia returns a screen stream; the screen track must
  // REPLACE the camera track on the peer connection's video sender.
  const screenTrack = { kind: 'video', stop() { screenTrack.stopped = true; }, onended: null };
  const screenStream = { getVideoTracks: () => [screenTrack], getTracks: () => [screenTrack] };
  let gdmCalls = 0;
  ctx.navigator.mediaDevices.getDisplayMedia = () => { gdmCalls++; return Promise.resolve(screenStream); };
  ctx.startCall('Friend', 'video');
  await sleep(20);
  check('real video call created for sharing', calls.some((c) => c[0] === 'createCall' && c[1] === 'u2' && c[2] === 'video'));
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('video call connected before sharing', ctx.realCall && ctx.realCall.connected === true);
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  check('share replaced the camera track on the sender', videoSender.replaced[0] === screenTrack);
  check('call marked as sharing the screen', ctx.realCall && ctx.realCall.sharingScreen === true);
  check('local preview shows the shared screen', els['local-video'].srcObject === screenStream);
  // Stop: the camera track comes back on the same sender.
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  check('stop restored the camera track', videoSender.replaced[1] === fakeTrack);
  check('call no longer sharing', ctx.realCall && ctx.realCall.sharingScreen === false);
  check('local preview back to the camera', els['local-video'].srcObject === fakeStream);
  // Share again, then end the call: the screen tracks must stop too.
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  ctx.endRealCall();
  await sleep(10);
  check('ending the call stops the screen track', screenTrack.stopped === true);
  // Voice calls have no video sender: Share says so plainly and
  // never opens the picker.
  const gdmBefore = gdmCalls;
  ctx.startCall('Friend', 'voice');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  check('voice-call share explains it needs a video call', (els['toast'].textContent || '').indexOf('Start a video call to share your screen') !== -1);
  check('voice-call share never opened the picker', gdmCalls === gdmBefore);
  ctx.endRealCall();
  await sleep(10);

  // ---- Camera flip in a live 1:1 video call ----
  // Front -> back: the new camera track replaces the old one on the
  // peer connection's video sender, the old track stops, and the
  // call records which camera is live. Then flip back.
  const backTrack = { kind: 'video', enabled: true, stopped: false, stop() { backTrack.stopped = true; } };
  const frontTrack2 = { kind: 'video', enabled: true, stopped: false, stop() { frontTrack2.stopped = true; } };
  let gumCalls = 0;
  const flipStreams = [
    { getVideoTracks: () => [backTrack], getTracks: () => [backTrack] },
    { getVideoTracks: () => [frontTrack2], getTracks: () => [frontTrack2] }
  ];
  // The old camera track must record its stop: the shared fakeTrack
  // has a no-op stop, so arm it here.
  fakeTrack.stopped = false;
  fakeTrack.stop = function () { fakeTrack.stopped = true; };
  ctx.startCall('Friend', 'video');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('video call screen has a Flip button', (els['call-screen'].innerHTML || '').indexOf('flipRealCallCamera') !== -1);
  // Only the FLIP opens a new camera: the call itself starts on the
  // default getUserMedia (fakeStream / fakeTrack), so install the
  // flip stub after the call is up.
  ctx.navigator.mediaDevices.getUserMedia = () => Promise.resolve(flipStreams[gumCalls++]);
  ctx.flipRealCallCamera();
  await sleep(10);
  check('flip replaced the camera track on the sender', videoSender.replaced[videoSender.replaced.length - 1] === backTrack);
  check('flip stopped the old camera track', fakeTrack.stopped === true);
  check('flip records the back camera', ctx.realCall && ctx.realCall.facingMode === 'environment');
  check('flip says Back camera plainly', (els['toast'].textContent || '').indexOf('Back camera') !== -1);
  ctx.flipRealCallCamera();
  await sleep(10);
  check('flip back replaced with the front track', videoSender.replaced[videoSender.replaced.length - 1] === frontTrack2);
  check('flip back records the front camera', ctx.realCall && ctx.realCall.facingMode === 'user');
  // One camera only: the exact facingMode request fails and the flip
  // says so plainly instead of hanging or killing the call.
  ctx.navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('not found'), { name: 'OverconstrainedError' }));
  ctx.flipRealCallCamera();
  await sleep(10);
  check('one-camera phone says so plainly', (els['toast'].textContent || '').indexOf('only one camera') !== -1);
  check('failed flip leaves the call up', !!ctx.realCall && ctx.realCall.connected === true);
  // Restore the default camera stub for the tests below.
  ctx.navigator.mediaDevices.getUserMedia = () => Promise.resolve(fakeStream);
  ctx.endRealCall();
  await sleep(10);

  // ---- Native screen sharing (MediaProjection plugin) ----
  // No plugin on this device: Share must say so plainly and never
  // pretend to share (the old "unavailable" behaviour, unchanged).
  delete ctx.navigator.mediaDevices.getDisplayMedia;
  check('no plugin -> screen sharing unsupported', ctx.getShareSupport().supported === false);
  ctx.startCall('Friend', 'video');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  ctx.startRealScreenShare();
  await sleep(10);
  check('no plugin -> share toasts the plain reason', (els['toast'].textContent || '').indexOf('not available') !== -1);
  check('no plugin -> call is not sharing', ctx.realCall && ctx.realCall.sharingScreen === false);
  ctx.endRealCall();
  await sleep(10);
  // With the plugin: consent -> frames -> canvas track replaces the
  // camera track; stopping the track releases the native capture.
  const canvasDraws = [];
  const canvasTrack = {
    kind: 'video', stopped: false,
    requestFrameCalls: 0,
    requestFrame() { this.requestFrameCalls++; },
    stop() { this.stopped = true; }
  };
  const fakeCanvasStream = {
    getTracks: () => [canvasTrack],
    getVideoTracks: () => [canvasTrack],
    requestFrameCalls: 0,
    requestFrame() { this.requestFrameCalls++; }
  };
  let captureStreamFps = null;
  const fakeCanvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage: (img, x, y, w, h) => { canvasDraws.push([img, w, h]); } }),
    captureStream: (fps) => { captureStreamFps = fps; return fakeCanvasStream; }
  };
  const stOrigCreateElement = ctx.document.createElement;
  ctx.document.createElement = (tag) => (tag === 'canvas' ? fakeCanvas : stOrigCreateElement(tag));
  ctx.Image = function () { this._src = ''; this.onload = null; };
  Object.defineProperty(ctx.Image.prototype, 'src', {
    set(v) { this._src = v; const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); },
    get() { return this._src; }
  });
  const nativePlugin = {
    startCaptureCalls: [],
    stopCaptureCalls: 0,
    listeners: {},
    startCapture: (opts) => { nativePlugin.startCaptureCalls.push(opts); return Promise.resolve({ width: 640, height: 360 }); },
    stopCapture: () => { nativePlugin.stopCaptureCalls++; return Promise.resolve(); },
    addListener: (event, cb) => {
      nativePlugin.listeners[event] = nativePlugin.listeners[event] || [];
      nativePlugin.listeners[event].push(cb);
      return Promise.resolve({ remove: () => {
        const arr = nativePlugin.listeners[event] || [];
        const i = arr.indexOf(cb); if (i !== -1) arr.splice(i, 1);
      } });
    }
  };
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {},
    registerPlugin: (name) => (name === 'KsriScreenShare' ? nativePlugin : null)
  };
  // The web picker is back too: the native path must win over it.
  ctx.navigator.mediaDevices.getDisplayMedia = () => { gdmCalls++; return Promise.resolve(screenStream); };
  check('plugin present -> screen sharing supported', ctx.getShareSupport().supported === true);
  check('plugin present -> native support flagged', ctx.getShareSupport().native === true);
  const gdmBeforeNative = gdmCalls;
  const replacedBefore = videoSender.replaced.length;
  ctx.startCall('Friend', 'video');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  // A new call gets a fresh sender carrying the camera track; the
  // harness reuses one fake sender, and the web section above left
  // it pointing at the (stopped) shared screen after ending its call
  // mid-share — reset it, as a real new peer connection would have.
  videoSender.track = fakeTrack;
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  check('native share asked the plugin (640px, 12fps)', nativePlugin.startCaptureCalls.length === 1 && nativePlugin.startCaptureCalls[0].maxWidth === 640 && nativePlugin.startCaptureCalls[0].fps === 12);
  check('native share did not use the web picker', gdmCalls === gdmBeforeNative);
  check('native share replaced the camera track with the canvas track', videoSender.replaced[replacedBefore] === canvasTrack);
  check('native call marked as sharing', ctx.realCall && ctx.realCall.sharingScreen === true);
  check('local preview shows the canvas stream', els['local-video'].srcObject === fakeCanvasStream);
  // A frame from the plugin paints onto the canvas. The canvas is
  // captured at a timed 12fps (captureStream(0) froze the share:
  // it needs requestFrame, which lives on the track, not the
  // stream — 2026-12-16), and the paint nudges track.requestFrame.
  check('canvas captured at timed 12fps, not requestFrame-only 0', captureStreamFps === 12);
  nativePlugin.listeners.screenFrame[0]({ data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' });
  await sleep(10);
  check('plugin frame painted onto the canvas', canvasDraws.length === 1 && canvasDraws[0][1] === 640 && canvasDraws[0][2] === 360);
  check('painted frame nudged track.requestFrame (spec location)', canvasTrack.requestFrameCalls === 1);
  // Stop: camera comes back AND the native capture is released.
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  check('native stop restored the camera track', videoSender.replaced[replacedBefore + 1] === fakeTrack);
  check('native stop released the plugin', nativePlugin.stopCaptureCalls === 1);
  check('native stop unsubscribed the frame listener', (nativePlugin.listeners.screenFrame || []).length === 0);
  check('native call no longer sharing', ctx.realCall && ctx.realCall.sharingScreen === false);
  check('local preview back to the camera', els['local-video'].srcObject === fakeStream);
  // Share again, then end the call: the native capture must stop too.
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  const track2 = videoSender.replaced[videoSender.replaced.length - 1];
  ctx.endRealCall();
  await sleep(10);
  check('ending the call stops the native screen track', track2.stopped === true);
  check('ending the call released the plugin again', nativePlugin.stopCaptureCalls === 2);
  check('call ended while sharing', ctx.realCall === null);
  // Consent declined: a plain "cancelled", no sharing, no service.
  nativePlugin.startCapture = () => Promise.reject(new Error('Screen capture was cancelled.'));
  ctx.startCall('Friend', 'video');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  ctx.toggleRealCallScreenShare();
  await sleep(10);
  check('cancelled consent says so plainly', (els['toast'].textContent || '').indexOf('Screen sharing was cancelled') !== -1);
  check('cancelled consent never starts sharing', ctx.realCall && ctx.realCall.sharingScreen === false);
  ctx.endRealCall();
  await sleep(10);
  // Clean up the stubs so later sections see the web as before.
  delete ctx.Capacitor;
  ctx.nativeScreenSharePluginCache = null;
  ctx.document.createElement = stOrigCreateElement;
  delete ctx.Image;

  // ---- Photo compression + attach (item 7) ----
  // Size is measured on the STORED string, not decoded bytes:
  // Firestore's limit counts the base64 string, so a photo that
  // "fit" at 900,000 decoded bytes was really a ~1,200,000-character
  // string Firestore refused ("longer than 1048487 bytes").
  check('estimateDataUrlBytes counts the stored string', ctx.estimateDataUrlBytes('data:image/jpeg;base64,' + 'A'.repeat(1200)) === 1223);
  check('1.2M-char photo string measures over budget', ctx.estimateDataUrlBytes('data:image/jpeg;base64,' + 'A'.repeat(1200000)) > 900000);
  check('scaledDimensions caps the long side', (() => { const d = ctx.scaledDimensions(4000, 3000, 1280); return d.width === 1280 && d.height === 960; })());
  check('nextCompressionQuality steps down', ctx.nextCompressionQuality(0.9) === 0.75 && ctx.nextCompressionQuality(0.4) === null);
  // Small photo: preview opens, Send sends it straight through to
  // Firestore as an image message.
  const sentBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').length;
  ctx.attachPhoto({ target: { files: [{ _dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(100) }], value: 'x' } });
  check('small photo opens a preview with a view-once toggle', (els['modal-card'].innerHTML || '').indexOf('Send photo?') !== -1 && (els['modal-card'].innerHTML || '').indexOf('viewonce-toggle') !== -1);
  ctx.sendMediaPreview();
  await sleep(10);
  check('small photo sent as image message', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').length === sentBefore + 1);
  // Huge photo, no canvas in this harness: refused with a plain sentence.
  ctx.attachPhoto({ target: { files: [{ _dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(2000000) }], value: 'x' } });
  await sleep(10);
  check('oversize photo refused plainly', (els['toast'].textContent || '').indexOf('still too large after compression') !== -1);
  check('oversize photo not sent', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').length === sentBefore + 1);

  // ---- Save a shared photo (item 6) ----
  ctx.getChat('dm_u1_u2').messages.push({ id: 'img1', from: 'u2', text: '📷 Photo', time: Date.now(), type: 'image', dataUrl: 'data:image/jpeg;base64,AAAA', ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  check('image message shows a Save button', (els['messages'].innerHTML || '').indexOf('Save photo') !== -1);
  // ---- Message entrance motion ----
  // Opening a chat does not animate old messages; only a message
  // added since the last render slides in, and a re-render with
  // nothing new does not replay it.
  ctx.renderMessages();
  check('opening a chat does not animate old messages', (els['messages'].innerHTML || '').indexOf('msg-new') === -1);
  ctx.getChat('dm_u1_u2').messages.push({ id: 'm-motion', from: 'u2', text: 'Hello with motion', time: Date.now(), ticks: 1 });
  ctx.renderMessages();
  check('a new message animates in', (els['messages'].innerHTML || '').indexOf('msg-new') !== -1);
  ctx.renderMessages();
  check('re-render does not re-animate', (els['messages'].innerHTML || '').indexOf('msg-new') === -1);
  // The message menu's buttons must be complete handlers — the
  // liquid-glass icon swap dropped the closing ')' on 7 of them
  // (Copy/Translate/Forward/... went dead the same way the Accept
  // button did).
  ctx.openMessageMenu('m-motion');
  check('message menu Copy is a complete handler', (els['modal-card'].innerHTML || '').indexOf("copyMessage('m-motion')") !== -1);
  check('message menu Forward is a complete handler', (els['modal-card'].innerHTML || '').indexOf("forwardMessage('m-motion')") !== -1);
  check('message menu Translate is a complete handler', (els['modal-card'].innerHTML || '').indexOf("translateMessage('m-motion')") !== -1);
  ctx.closeModal();
  // Web (no Capacitor here): anchor download.
  ctx.saveSharedPhoto('img1');
  check('web save downloads the photo', els['toast'].textContent === 'Photo downloaded');
  // Native: stub Capacitor Filesystem + Share.
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      Filesystem: { writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
      Share: { share: (o) => { calls.push(['shareFiles', o.files[0]]); return Promise.resolve(); } }
    }
  };
  ctx.saveSharedPhoto('img1');
  await sleep(10);
  check('native save writes to cache', calls.some((c) => c[0] === 'fsWriteFile' && c[1].indexOf('ksri-photo-') === 0 && c[2] === 'CACHE'));
  check('native save opens the share sheet', calls.some((c) => c[0] === 'shareFiles' && c[1].indexOf('file:///cache/ksri-photo-') === 0));
  check('native save toast guides the user', els['toast'].textContent === 'Photo shared — pick Photos or Files to save it');
  delete ctx.Capacitor;

  // ---- File attachments: attach any file, Storage for large files ----
  // Small PDF: sent inline as a data URL inside the message, like a photo.
  const fileBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length;
  ctx.attachFile({ target: { files: [{ name: 'notes.pdf', size: 2000, type: 'application/pdf', _dataUrl: 'data:application/pdf;base64,JVBERi0=' }], value: 'x' } });
  await sleep(10);
  check('small pdf sent inline as file message', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length === fileBefore + 1 && calls.some((c) => c[0] === 'sendChatMessage' && c[3] === 'file' && c[4] === 'notes.pdf'));
  // A small video is sent as a video message (ported from the old
  // demo harness, now through Firestore like every other send).
  const videoBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'video').length;
  ctx.attachFile({ target: { files: [{ name: 'clip.mp4', size: 1000, type: 'video/mp4', _dataUrl: 'data:video/mp4;base64,AAAA' }], value: 'x' } });
  check('small video opens a preview', (els['modal-card'].innerHTML || '').indexOf('Send video?') !== -1);
  ctx.sendMediaPreview();
  await sleep(10);
  check('small video sent as video message', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'video').length === videoBefore + 1 && calls.some((c) => c[0] === 'sendChatMessage' && c[3] === 'video' && c[4] === 'clip.mp4'));
  // Large PDF: big files no longer go to Storage — they go direct
  // (P2P), and only when the peer is online. The peer is offline
  // here (no presence heartbeat in the harness), so the send is
  // refused plainly with the offline wording and nothing is
  // uploaded or sent.
  const upBefore = calls.filter((c) => c[0] === 'uploadChatFile').length;
  const trBefore = calls.filter((c) => c[0] === 'createTransfer').length;
  ctx.attachFile({ target: { files: [{ name: 'big-report.pdf', size: 3000000, type: 'application/pdf' }], value: 'x' } });
  await sleep(20);
  check('large pdf to an offline peer refused plainly', (els['toast'].textContent || '').indexOf('is offline — direct transfer needs them online') !== -1);
  check('large pdf to an offline peer not sent direct', calls.filter((c) => c[0] === 'createTransfer').length === trBefore);
  check('large pdf to an offline peer not uploaded to Storage', calls.filter((c) => c[0] === 'uploadChatFile').length === upBefore);
  check('large pdf to an offline peer not sent as file message', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length === fileBefore + 1);
  // Over 500 MB: refused plainly, nothing uploaded or sent.
  ctx.attachFile({ target: { files: [{ name: 'huge.zip', size: 600 * 1024 * 1024, type: 'application/zip' }], value: 'x' } });
  await sleep(10);
  check('oversize file refused plainly', (els['toast'].textContent || '').indexOf('500 MB') !== -1);
  check('oversize file not uploaded', calls.filter((c) => c[0] === 'uploadChatFile').length === upBefore);
  check('oversize file not sent direct', calls.filter((c) => c[0] === 'createTransfer').length === trBefore);
  // A large file in a NON-real chat (Notes to Self) cannot go to
  // Storage: refused plainly with the connection wording, nothing
  // uploaded or sent (ported from the old demo harness's large-file
  // refusal, adapted to the new wording).
  const localUpBefore = calls.filter((c) => c[0] === 'uploadChatFile').length;
  const localFileBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length;
  ctx.currentChatId = 'c-notes';
  ctx.attachFile({ target: { files: [{ name: 'big-notes.pdf', size: 3000000, type: 'application/pdf' }], value: 'x' } });
  await sleep(10);
  check('large file in a local chat refused plainly', (els['toast'].textContent || '').indexOf('That file is too large to send inline — check your connection and try again.') !== -1);
  check('large file in a local chat not uploaded', calls.filter((c) => c[0] === 'uploadChatFile').length === localUpBefore);
  check('large file in a local chat not sent', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length === localFileBefore);
  ctx.currentChatId = 'dm_u1_u2';
  // ---- Large file (Storage path, dormant): live progress bubble, then the real message ----
  // The Storage upload is no longer routed from the picker (direct
  // transfer is), but the code stays for a future Blaze decision —
  // exercise it directly with a deferred fake so the pending bubble
  // can be inspected mid-upload, then let it finish.
  const savedUpload = ctx.KsriFirebase.uploadChatFile;
  let capturedProgress = null;
  let resolveUpload = null;
  ctx.KsriFirebase.uploadChatFile = (chatId, file, fileId, onProgress) => {
    calls.push(['uploadChatFile', chatId, file.name, fileId]);
    capturedProgress = onProgress;
    return new Promise((r) => { resolveUpload = r; });
  };
  const progFileBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length;
  ctx.uploadBigFile(ctx.getChat('dm_u1_u2'),
    { fileName: 'big-deck.pptx', fileSize: 3000000, fileType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', fileKind: 'slide' },
    { name: 'big-deck.pptx', size: 3000000, type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  await sleep(20);
  check('upload shows a pending bubble with a progress bar at 0%', (els['messages'].innerHTML || '').indexOf('upload-progress') !== -1 && (els['messages'].innerHTML || '').indexOf('Uploading… 0%') !== -1 && (els['messages'].innerHTML || '').indexOf('big-deck.pptx') !== -1);
  check('pending bubble has no Save button yet', (els['messages'].innerHTML || '').indexOf('Save file') === -1);
  check('progress callback is wired', typeof capturedProgress === 'function');
  capturedProgress(42);
  await sleep(10);
  check('progress callback updates the bubble to 42%', (els['messages'].innerHTML || '').indexOf('Uploading… 42%') !== -1);
  check('no file message sent while the upload is pending', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'file').length === progFileBefore);
  resolveUpload('https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/' + encodeURIComponent('chat-files/dm_u1_u2/f9/big-deck.pptx'));
  await sleep(20);
  check('pending bubble is gone once the upload finishes', (els['messages'].innerHTML || '').indexOf('upload-progress') === -1);
  check('finished upload sends the file message', calls.some((c) => c[0] === 'sendChatMessage' && c[3] === 'file' && c[4] === 'big-deck.pptx'));
  ctx.KsriFirebase.uploadChatFile = savedUpload;
  // A received audio file renders an inline player, not just a card.
  ctx.getChat('dm_u1_u2').messages.push({ id: 'aud1', from: 'u2', senderId: 'u2', text: '📎 song.mp3', time: Date.now(), type: 'file', fileName: 'song.mp3', fileSize: 4096, fileKind: 'audio', fileUrl: 'https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/chat-files%2Fdm_u1_u2%2Ff1%2Fsong.mp3?alt=media&token=x', ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  check('audio file message shows an inline player', (els['messages'].innerHTML || '').indexOf('<audio') !== -1 && (els['messages'].innerHTML || '').indexOf('song.mp3') !== -1 && (els['messages'].innerHTML || '').indexOf('Save file') !== -1);
  // A received file message renders a card with name, human size and Save.
  ctx.getChat('dm_u1_u2').messages.push({ id: 'file1', from: 'u2', senderId: 'u2', text: '📎 report.pdf', time: Date.now(), type: 'file', fileName: 'report.pdf', fileSize: 2048, fileKind: 'pdf', fileUrl: 'https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/chat-files%2Fdm_u1_u2%2Ff1%2Freport.pdf?alt=media&token=x', ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  check('file message shows name, size and Save', (els['messages'].innerHTML || '').indexOf('report.pdf') !== -1 && (els['messages'].innerHTML || '').indexOf('2 KB') !== -1 && (els['messages'].innerHTML || '').indexOf('Save file') !== -1);
  // A video message renders a player, not a plain link.
  ctx.getChat('dm_u1_u2').messages.push({ id: 'vid1', from: 'u2', senderId: 'u2', text: '🎥 Video', time: Date.now(), type: 'video', dataUrl: 'data:video/mp4;base64,AAAA', ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  check('video message shows a player', (els['messages'].innerHTML || '').indexOf('<video') !== -1);
  // A small inline video plays from its data URL.
  check('small inline video plays from its data URL', (els['messages'].innerHTML || '').indexOf('src="data:video/mp4;base64,AAAA"') !== -1);
  // A video message with no playable source says so plainly.
  ctx.getChat('dm_u1_u2').messages.push({ id: 'vid2', from: 'u2', senderId: 'u2', text: '🎥 Video', time: Date.now(), type: 'video', ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  check('video message with no source says Video unavailable', (els['messages'].innerHTML || '').indexOf('Video unavailable') !== -1);

  // ---- Auto-save attachments into Documents/Ksri (native) ----
  // Ported from the old demo harness: auto-save defaults on.
  check('auto-save toggle defaults on', ctx.autoSaveOn() === true);
  const autoChat = ctx.getChat('dm_u1_u2');
  autoChat.messages.push({ id: 'file2', from: 'u2', senderId: 'u2', text: '📎 auto.pdf', time: Date.now(), type: 'file', fileName: 'auto.pdf', fileSize: 100, fileKind: 'pdf', dataUrl: 'data:application/pdf;base64,JVBERi0=', ticks: 2, starred: false, reactions: {} });
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { Filesystem: { writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///documents/' + o.path }); } } }
  };
  const autoBefore = calls.filter((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/auto.pdf').length;
  ctx.autoSaveNewAttachments(autoChat);
  await sleep(20);
  check('auto-save writes received file to Documents/Ksri', calls.some((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/auto.pdf' && c[2] === 'DOCUMENTS'));
  check('auto-save marks the message saved', autoChat.messages.find((m) => m.id === 'file2')._autoSaved === true);
  ctx.autoSaveNewAttachments(autoChat);
  await sleep(20);
  check('auto-save never saves the same file twice', calls.filter((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/auto.pdf').length === autoBefore + 1);
  ctx.renderMessages();
  check('saved file shows a Saved indicator', (els['messages'].innerHTML || '').indexOf('✓ Saved') !== -1);
  // Toggle off: a new file is not auto-saved.
  ctx.toggleAutoSaveAttachments();
  check('auto-save toggle turns off', ctx.state.settings.autoSaveAttachments === false);
  autoChat.messages.push({ id: 'file3', from: 'u2', senderId: 'u2', text: '📎 second.pdf', time: Date.now(), type: 'file', fileName: 'second.pdf', fileSize: 100, fileKind: 'pdf', dataUrl: 'data:application/pdf;base64,JVBERi0=', ticks: 2, starred: false, reactions: {} });
  ctx.autoSaveNewAttachments(autoChat);
  await sleep(20);
  check('auto-save off skips new files', calls.filter((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/second.pdf').length === 0);
  ctx.toggleAutoSaveAttachments();
  check('auto-save toggle turns back on', ctx.state.settings.autoSaveAttachments === true);
  // Web (no Capacitor): no silent save.
  delete ctx.Capacitor;
  ctx.autoSaveNewAttachments(autoChat);
  await sleep(20);
  check('web mode never silently auto-saves', calls.filter((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/second.pdf').length === 0);

  // ---- Late-restored session (items 1+8) ----
  ctx.logout();
  ctx.ksriConfirmYes();
  check('signed out, auth screen shown', !els['auth-screen']._cls.has('hidden'));
  // The session restores late (after boot decided): the auth event must
  // bring the user straight back in, not leave them on sign-in.
  ctx.KsriFirebase.user = fakeUser;
  ctx.window.dispatchEvent(new ctx.CustomEvent('ksri-firebase-auth', { detail: { uid: 'u1' } }));
  await sleep(20);
  check('late auth event enters the app', !els['app-screen']._cls.has('hidden'));
  check('late auth does not show sign-in', els['auth-screen']._cls.has('hidden'));

  // (Email password sign-in is gone with demo mode; its wrong-
  // password behaviour has no equivalent. Google error paths are
  // covered in the section below.)

  // ---- Sign in with Google, no password (Task 1) ----
  // Web popup path (the fake stands in for signInWithPopup).
  ctx.logout();
  ctx.ksriConfirmYes();
  ctx.signInWithGoogleFlow();
  await sleep(20);
  check('google popup sign-in called', calls.some((c) => c[0] === 'signInWithGoogle'));
  check('returning google user enters app directly', !els['app-screen']._cls.has('hidden'));
  check('returning google user skips profile step', els['step-profile']._cls.has('hidden'));
  // New Google user: profile setup with the Google name prefilled.
  ctx.logout();
  ctx.ksriConfirmYes();
  googleNewUser = true;
  els['profile-name'].value = ''; // fresh profile screen (an earlier test typed a name here)
  ctx.signInWithGoogleFlow();
  await sleep(20);
  check('new google user sees profile setup', !els['step-profile']._cls.has('hidden'));
  check('new google user name prefilled from Google', els['profile-name'].value === 'G User');
  ctx.finishRegistration();
  await sleep(20);
  check('new google user profile stores the google email', calls.some((c) => c[0] === 'upsertUserProfile' && c[1] === 'G User' && c[2] === 'guser@gmail.com'));
  check('new google user enters app after setup', !els['app-screen']._cls.has('hidden'));
  googleNewUser = false;
  // Native path: the plugin's ID token is bridged into the JS SDK.
  ctx.logout();
  ctx.ksriConfirmYes();
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { FirebaseAuthentication: { signInWithGoogle: () => Promise.resolve({ credential: { idToken: 'native-tok-1' } }) } }
  };
  ctx.signInWithGoogleFlow();
  await sleep(20);
  check('native google id token bridged', calls.some((c) => c[0] === 'signInWithGoogleCredential' && c[1] === 'native-tok-1'));
  check('native google user enters app', !els['app-screen']._cls.has('hidden'));
  // Native plugin missing (older APK): plain sentence, no sign-in.
  ctx.logout();
  ctx.ksriConfirmYes();
  ctx.Capacitor = { isNativePlatform: () => true };
  ctx.signInWithGoogleFlow();
  await sleep(20);
  check('missing native plugin explains plainly', (els['id-error'].textContent || '').indexOf('not set up in this build yet') !== -1);
  check('missing native plugin does not sign in', !ctx.KsriFirebase.user);
  // Native cancel: plain sentence.
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { FirebaseAuthentication: { signInWithGoogle: () => Promise.reject(new Error('The user canceled the sign-in flow')) } }
  };
  ctx.signInWithGoogleFlow();
  await sleep(20);
  check('cancelled google sign-in says so plainly', els['id-error'].textContent === 'Google sign-in was cancelled.');
  delete ctx.Capacitor;

  // ---- Real group calls (mesh voice/video conference) ----
  // Signed in as u2 (the middle uid): u1 is below me so I offer to
  // u1, u3 is above me so u3 offers to me — both sides of the
  // offerer rule are exercised in one call.
  ctx.KsriFirebase.user = { uid: 'u2', email: 'returning@ksri.app' };
  ctx.enterAfterSignIn();
  await sleep(20);
  check('group tests signed in as u2', ctx.KsriFirebase.user && ctx.KsriFirebase.user.uid === 'u2');
  check('group tests app screen shown', !els['app-screen']._cls.has('hidden'));
  const groupChat = { id: 'g1', name: 'Test Group', isGroup: true, real: true, participants: ['u1', 'u2', 'u3'], color: '#25D366', messages: [] };
  ctx.state.chats.push(groupChat);
  ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS = 200;
  ctx.KSRI_RING_TIMEOUT_MS = 5000;
  const groupDoc = (members) => ({ status: 'ringing', hostUid: 'u2', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members });
  // Host: start a voice conference from the real group.
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  check('group call creates a Firestore groupCalls doc', calls.some((c) => c[0] === 'createGroupCall' && c[1] === 'Test Group' && c[2] === 'voice' && c[3] === 3));
  check('group call screen shows the group and ringing', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Test Group') !== -1 && (els['call-screen'].innerHTML || '').indexOf('Ringing') !== -1);
  check('group call count shows who is in', (els['group-call-count'].textContent || '') === '1 of 3 in the call');
  check('group call screen shows a tile per member', (els['group-tiles'].innerHTML || '').indexOf('group-tile-name') !== -1);
  check('group tiles name the members', (els['group-tiles'].innerHTML || '').indexOf('Test User') !== -1 && (els['group-tiles'].innerHTML || '').indexOf('Third') !== -1);
  check('group tiles use 3-member equal grid', els['group-tiles']._cls.has('tiles-3'));
  check('host rings back while waiting', ctx.ringtoneKind === 'ringback');
  check('no peer connections before anyone joins', !!ctx.realGroupCall && Object.keys(ctx.realGroupCall.peers).length === 0);
  // u3 declines: no peer, tile says Declined, the call carries on.
  ctx._groupCallCb(groupDoc({ u1: 'ringing', u2: 'joined', u3: 'declined' }));
  await sleep(10);
  check('declined member gets no peer connection', !ctx.realGroupCall.peers['u3']);
  check('declined member tile says Declined', (els['group-tiles'].innerHTML || '').indexOf('Declined') !== -1);
  check('call continues after a decline', ctx.realGroupCall !== null && !els['call-screen']._cls.has('hidden'));
  check('no pair offer to a declined member', !calls.some((c) => c[0] === 'createGroupPair' && c[4] === 'u3'));
  // u1 joins: I am the larger uid, so I offer to u1.
  ctx._groupCallCb(groupDoc({ u1: 'joined', u2: 'joined', u3: 'declined' }));
  await sleep(20);
  check('group count updates when a member joins', (els['group-call-count'].textContent || '') === '2 of 3 in the call');
  check('host offers to the joined member (larger uid offers)', calls.some((c) => c[0] === 'createGroupPair' && c[1] === 'gcall_1' && c[2] === 'pair_u1_u2' && c[3] === 'u2' && c[4] === 'u1' && c[5] === 'offer'));
  check('one peer connection per joined member', !!ctx.realGroupCall.peers['u1'] && Object.keys(ctx.realGroupCall.peers).length === 1);
  const pcU1 = ctx.realGroupCall.peers['u1'].pc;
  check('group peer connection carries STUN and no dead relays', (pcU1.config.iceServers || []).some((s) => s.urls === 'stun:stun.l.google.com:19302') && !(pcU1.config.iceServers || []).some((s) => /openrelay|matrix/.test(s.urls || '')));
  check('group peer connection carries the local tracks', pcU1.tracks.length >= 1);
  // u1 answers the offer; the pair's ICE candidate arrives too.
  ctx._groupPairsCb([{ _id: 'pair_u1_u2', from: 'u2', to: 'u1', offer: { type: 'offer', sdp: 'fake-offer' }, answer: { type: 'answer', sdp: 'fake-answer' } }]);
  await sleep(10);
  check('pair answer sets the remote description', pcU1.remoteDescription && pcU1.remoteDescription.sdp === 'fake-answer');
  ctx._groupPairCandCb['pair_u1_u2']([{ _id: 'cand1', from: 'u1', candidate: { candidate: 'fake-candidate' } }]);
  await sleep(10);
  check('pair ICE candidate reaches the peer connection', pcU1.ice.length === 1);
  // Remote media is explicitly played, not just attached.
  pcU1.ontrack({ streams: [remoteStream] });
  check('group remote audio attached on track', els['group-tile-audio-u1'].srcObject === remoteStream);
  check('group remote audio plays at full volume unmuted', els['group-tile-audio-u1'].volume === 1 && els['group-tile-audio-u1'].muted === false && els['group-tile-audio-u1'].playCalls >= 1);
  // Re-rendering the tiles re-attaches the remote stream with a play.
  const groupPlayBefore = els['group-tile-audio-u1'].playCalls;
  ctx.renderGroupCallScreen();
  check('group tile re-render replays the remote audio', els['group-tile-audio-u1'].srcObject === remoteStream && els['group-tile-audio-u1'].playCalls > groupPlayBefore);
  // ICE connects: the call is up and the ringback stops.
  pcU1.connectionState = 'connected';
  pcU1.onconnectionstatechange();
  check('group peer connected on ICE', ctx.realGroupCall.peers['u1'].connected === true);
  check('group call connected on first peer', ctx.realGroupCall.connected === true);
  check('ringback stops when the first peer connects', ctx.ringtoneKind === null);
  // u1 leaves: their pc closes, their tile disappears, the rest continue.
  ctx._groupCallCb(groupDoc({ u1: 'left', u2: 'joined', u3: 'declined' }));
  await sleep(10);
  check('leaving member peer connection closed', pcU1.closed === true);
  check('leaving member removed from peers', !ctx.realGroupCall.peers['u1']);
  check('leaving member tile disappears', (els['group-tiles'].innerHTML || '').indexOf('group-tile-audio-u1') === -1);
  check('group tiles reflow to 2-member grid when a member leaves', els['group-tiles']._cls.has('tiles-2') && !els['group-tiles']._cls.has('tiles-3'));
  check('call continues for the rest after a member leaves', ctx.realGroupCall !== null);
  // Host ends: Firestore signalled, screen hidden, history logged.
  const groupHistoryBefore = ctx.state.calls.length;
  ctx.endGroupCall();
  await sleep(10);
  check('host end signals Firestore', calls.some((c) => c[0] === 'endGroupCall' && c[1] === 'gcall_1'));
  check('host end closes the call', ctx.realGroupCall === null);
  check('group call screen hidden after host end', els['call-screen']._cls.has('hidden'));
  check('group call logged in history', ctx.state.calls.length === groupHistoryBefore + 1 && ctx.state.calls[0].name === 'Test Group');

  // Video conference: u3 joins (larger uid) — u3 offers, I answer.
  ctx.startRealGroupCall(groupChat, 'video');
  await sleep(20);
  const videoDoc = (members) => ({ status: 'ringing', hostUid: 'u2', groupChatId: 'g1', groupName: 'Test Group', type: 'video', participants: ['u1', 'u2', 'u3'], members });
  ctx._groupCallCb(videoDoc({ u1: 'ringing', u2: 'joined', u3: 'joined' }));
  await sleep(10);
  check('larger member offers first (I do not offer to u3)', !calls.some((c) => c[0] === 'createGroupPair' && c[2] === 'pair_u2_u3'));
  // A joined member whose pair is not set up yet still shows a real
  // status: the non-offerer creates its peer at once, so the tile
  // says Connecting… instead of rendering blank.
  check('joined member with no pair yet shows Connecting, not a blank tile', (els['group-tiles'].innerHTML || '').indexOf('Connecting…') !== -1);
  check('joined member gets a peer while the pair is set up', !!ctx.realGroupCall.peers['u3'] && ctx.realGroupCall.peers['u3'].failed === false);
  ctx._groupPairsCb([{ _id: 'pair_u2_u3', from: 'u3', to: 'u2', offer: { type: 'offer', sdp: 'fake-offer-3' }, answer: null }]);
  await sleep(20);
  check('offer addressed to me is answered', calls.some((c) => c[0] === 'answerGroupPair' && c[1] === 'gcall_1' && c[2] === 'pair_u2_u3' && c[3] === 'answer'));
  const pcV = ctx.realGroupCall.peers['u3'].pc;
  check('offer sets the remote description', pcV.remoteDescription && pcV.remoteDescription.sdp === 'fake-offer-3');
  check('video group call shows video tiles', (els['group-tiles'].innerHTML || '').indexOf('group-tile-video-u3') !== -1);
  check('video group tiles use 3-member equal grid', els['group-tiles']._cls.has('tiles-3') && !els['group-tiles']._cls.has('tiles-2'));
  pcV.ontrack({ streams: [remoteStream] });
  check('video group remote tile attached on track', els['group-tile-video-u3'].srcObject === remoteStream);
  check('video group remote tile plays', els['group-tile-video-u3'].playCalls >= 1);
  check('video group local preview attached', els['group-local-video'].srcObject !== null);
  // The peer connects before the float, so the float is tested on a
  // genuinely connected group call.
  pcV.connectionState = 'connected';
  pcV.onconnectionstatechange();
  check('video group peer connected on ICE', ctx.realGroupCall.peers['u3'].connected === true);
  // A pairs-listener error must never hide silently: the old rules
  // denied the pairs list query, so no answerer ever saw an offer
  // and every pair failed with no message at all.
  ctx._groupPairsCb([], new Error('Missing or insufficient permissions.'));
  await sleep(10);
  check('pairs listener error toasts plainly', (els['toast'].textContent || '').indexOf('Group call setup failed') !== -1);
  // Floating a group video call: the float shows a connected peer's video.
  const groupVideoStream = { getTracks: () => [{ kind: 'video' }], getVideoTracks: () => [{ kind: 'video' }], getAudioTracks: () => [] };
  pcV.ontrack({ streams: [groupVideoStream] });
  ctx.floatCall();
  check('group video float shows the peer video', els['float-call-video'].srcObject === groupVideoStream);
  check('group float does not end the group call', ctx.realGroupCall !== null && ctx.realGroupCall.connected === true);
  ctx.restoreCallFloat();
  check('restoring a group call brings the tiles back', !els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden'));
  ctx.floatCall();
  ctx.endCallFromFloat();
  await sleep(10);
  check('ending a floated group call ends it', ctx.realGroupCall === null && els['call-float']._cls.has('hidden'));
  ctx.endGroupCall();
  await sleep(10);

  // Layout helper: every count maps to its equal-share grid (1 fills
  // the screen, 2 halves, 3-4 a 2x2 grid, 5 a balanced 2x3 grid).
  const layoutProbe = ctx.document.createElement('div');
  [[1, 'tiles-1'], [2, 'tiles-2'], [3, 'tiles-3'], [4, 'tiles-4'], [5, 'tiles-5']].forEach(([n, cls]) => {
    ctx.layoutGroupTiles(layoutProbe, n);
    check('layout class ' + cls + ' for ' + n + ' member' + (n > 1 ? 's' : ''), layoutProbe._cls.has(cls));
  });
  ctx.layoutGroupTiles(layoutProbe, 9);
  check('layout class clamps above 5 members', layoutProbe._cls.has('tiles-5'));

  // One member joining is enough: the host does NOT end the call
  // after 45s with nobody in (60ms here) — the call stays open and
  // only the ringback stops, so anyone can still join late.
  ctx.KSRI_RING_TIMEOUT_MS = 60;
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  check('second group call ringing', ctx.realGroupCall !== null);
  check('second group call rings back while waiting', ctx.ringtoneKind === 'ringback');
  const toastBefore = els['toast'].textContent || '';
  const endCallsBefore = calls.filter((c) => c[0] === 'endGroupCall').length;
  await sleep(150);
  check('unanswered group call stays open past the ring timeout', ctx.realGroupCall !== null && !els['call-screen']._cls.has('hidden'));
  check('unanswered group call stops the ringback after the ring timeout', ctx.ringtoneKind === null);
  check('unanswered group call does not end the Firestore doc', calls.filter((c) => c[0] === 'endGroupCall').length === endCallsBefore);
  check('unanswered group call says nothing about No answer', (els['toast'].textContent || '').indexOf('Nobody joined') === -1 && toastBefore.indexOf('Nobody joined') === -1);
  // A member joining late — after the 45s — lands as joined, and
  // their tile shows Connecting…, never a blank tile.
  ctx._groupCallCb(groupDoc({ u1: 'ringing', u2: 'joined', u3: 'joined' }));
  await sleep(20);
  check('late member joins a call past the ring timeout', ctx.realGroupCall !== null && ctx.realGroupCall.members['u3'] === 'joined');
  check('late member tile shows Connecting, not a blank tile', (els['group-tiles'].innerHTML || '').indexOf('Connecting…') !== -1);
  check('late member counts in the call', (els['group-call-count'].textContent || '') === '2 of 3 in the call');
  ctx.endGroupCall();
  await sleep(10);
  delete ctx.KSRI_RING_TIMEOUT_MS;

  // Incoming: prompt, join the mesh, host ends for everyone.
  const incGroupDoc = (id, members) => ({ _id: id, hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', status: 'ringing', participants: ['u1', 'u2', 'u3'], members });
  ctx.KSRI_INCOMING_RING_TIMEOUT_MS = 60;
  ctx._incomingGroupCb([incGroupDoc('gcall_9', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  check('incoming group call prompt shown', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  check('incoming group call rings', ctx.ringtoneKind === 'incoming');
  // The prompt does not auto-decline after 45s (60ms here): it stays
  // up with a live Join button, and only the ringtone stops.
  await sleep(150);
  check('incoming group prompt stays past the ring timeout', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  check('incoming group prompt stops the ringtone after the ring timeout', ctx.ringtoneKind === null);
  delete ctx.KSRI_INCOMING_RING_TIMEOUT_MS;
  ctx.acceptGroupCall();
  await sleep(20);
  check('joining marks me joined in Firestore', calls.some((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_9' && c[2] === 'u2' && c[3] === 'joined'));
  check('joining shows the group call screen', ctx.realGroupCall !== null && ctx.realGroupCall.groupCallId === 'gcall_9' && !els['call-screen']._cls.has('hidden'));
  check('joining stops the incoming ring', ctx.ringtoneKind === null);
  ctx._groupCallCb({ status: 'ringing', hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'ringing' } });
  await sleep(20);
  check('joiner offers to the host (larger uid offers)', calls.some((c) => c[0] === 'createGroupPair' && c[1] === 'gcall_9' && c[2] === 'pair_u1_u2' && c[3] === 'u2' && c[4] === 'u1'));
  ctx._groupCallCb({ status: 'ended', hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'ringing' } });
  await sleep(10);
  check('host ending ends the call for a member too', ctx.realGroupCall === null);
  check('member call screen hidden after host end', els['call-screen']._cls.has('hidden'));
  // Joining confirms the 'joined' write: a failed write retries, and
  // a write that never lands says so plainly instead of opening a
  // dead call screen (the 2026-12-06 Family retest: the screen
  // opened but the host kept seeing "Ringing…").
  ctx.KSRI_JOIN_RETRY_MS = 5;
  // First try lands at once: exactly one write, screen opens.
  ctx._incomingGroupCb([incGroupDoc('gcall_13', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  ctx.acceptGroupCall();
  await sleep(20);
  check('first-try join writes joined exactly once', calls.filter((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_13' && c[3] === 'joined').length === 1);
  check('first-try join opens the call screen', ctx.realGroupCall !== null && ctx.realGroupCall.groupCallId === 'gcall_13');
  ctx._groupCallCb({ status: 'ended', hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'ringing' } });
  await sleep(10);
  check('first-try join ends cleanly on host end', ctx.realGroupCall === null);
  // Two failed writes, then success: the join still lands.
  ctx._groupMemberFailures = 2;
  ctx._incomingGroupCb([incGroupDoc('gcall_14', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  ctx.acceptGroupCall();
  await sleep(100);
  check('join retries a failed write and still joins', ctx.realGroupCall !== null && ctx.realGroupCall.groupCallId === 'gcall_14');
  check('retried join wrote joined three times', calls.filter((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_14' && c[3] === 'joined').length === 3);
  check('retried join shows the group call screen', !els['call-screen']._cls.has('hidden'));
  ctx._groupCallCb({ status: 'ended', hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'ringing' } });
  await sleep(10);
  check('retried join ends cleanly on host end', ctx.realGroupCall === null);
  // Every attempt fails: plain error, no call screen, media stopped.
  fakeTrack.stopped = false;
  fakeTrack.stop = function () { fakeTrack.stopped = true; };
  ctx._groupMemberFailures = 10;
  ctx._incomingGroupCb([incGroupDoc('gcall_15', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  ctx.acceptGroupCall();
  await sleep(100);
  check('join that never lands shows the real error', (els['toast'].textContent || '').indexOf('Could not join the call:') !== -1);
  check('failed join error is plain, not a Firebase code', (els['toast'].textContent || '').indexOf('You do not have access to that chat yet.') !== -1);
  check('failed join opens no call screen', ctx.realGroupCall === null && els['call-screen']._cls.has('hidden'));
  check('failed join stops the media tracks', fakeTrack.stopped === true);
  check('failed join tried the write three times', calls.filter((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_15' && c[3] === 'joined').length === 3);
  fakeTrack.stop = function () {};
  delete ctx._groupMemberFailures;
  delete ctx.KSRI_JOIN_RETRY_MS;
  // Decline: prompt, decline signals Firestore, ring stops, missed.
  ctx._incomingGroupCb([incGroupDoc('gcall_10', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  check('second incoming group prompt shown', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  ctx.declineGroupCall();
  check('decline marks me declined in Firestore', calls.some((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_10' && c[2] === 'u2' && c[3] === 'declined'));
  check('declined group call stops the ring', ctx.ringtoneKind === null);
  check('declined group call dismissed', els['call-screen']._cls.has('hidden'));
  check('declined group call logged as missed', ctx.state.calls[0].dir === 'missed');
  // Caller hangs up before we answer: prompt dismissed, ring stopped, Missed.
  ctx._incomingGroupCb([incGroupDoc('gcall_11', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  check('third incoming group prompt shown', !els['call-screen']._cls.has('hidden'));
  ctx._incomingGroupCb([]);
  await sleep(10);
  check('group caller hangup dismisses the prompt', els['call-screen']._cls.has('hidden'));
  check('group caller hangup stops the ring', ctx.ringtoneKind === null);
  check('group caller hangup logged as missed', ctx.state.calls[0].dir === 'missed');
  // Unanswered for 45s (shortened here): the ring stops, but the
  // prompt stays up with a live Join — no auto-decline, no Missed
  // yet. The member can still join late; Decline is their choice.
  ctx.KSRI_INCOMING_RING_TIMEOUT_MS = 60;
  ctx._incomingGroupCb([incGroupDoc('gcall_12', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  check('timeout test incoming group rings', ctx.ringtoneKind === 'incoming');
  await sleep(150);
  check('unanswered incoming group stops ringing', ctx.ringtoneKind === null);
  check('unanswered incoming group prompt stays up', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  check('unanswered incoming group is not auto-declined', !calls.some((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_12' && c[2] === 'u2' && c[3] === 'declined'));
  // ... and joining late still works from the same prompt.
  ctx.acceptGroupCall();
  await sleep(20);
  check('unanswered incoming group can still be joined late', ctx.realGroupCall !== null && ctx.realGroupCall.groupCallId === 'gcall_12');
  ctx._groupCallCb({ status: 'ended', hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'ringing' } });
  await sleep(10);
  check('late-joined call ends cleanly on host end', ctx.realGroupCall === null);
  delete ctx.KSRI_INCOMING_RING_TIMEOUT_MS;
  // Phantom group-call guard (2026-12-16): a dead host leaves the
  // doc 'ringing' with me still 'ringing' forever — an old doc
  // must not prompt or ring; a fresh one still does.
  ctx._incomingGroupCb([Object.assign(incGroupDoc('gcall_stale', { u1: 'joined', u2: 'ringing', u3: 'ringing' }), { createdAt: { toMillis: () => Date.now() - 2 * 60 * 60 * 1000 } })]);
  await sleep(10);
  check('stale group ringing doc does not prompt', els['call-screen']._cls.has('hidden'));
  check('stale group ringing doc does not ring', ctx.ringtoneKind === null);
  ctx._incomingGroupCb([Object.assign(incGroupDoc('gcall_fresh', { u1: 'joined', u2: 'ringing', u3: 'ringing' }), { createdAt: { toMillis: () => Date.now() } })]);
  await sleep(10);
  check('fresh group ringing doc still prompts', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  ctx.declineGroupCall();
  await sleep(10);
  check('fresh group prompt declines cleanly', els['call-screen']._cls.has('hidden'));

  // ---- Stuck-call recovery (2026-12-18: "Video Calls are not
  // going" — toast "You are already in a call", no visible call) ----
  const stuckDm = ctx.getChat('dm_u1_u2');
  const createCallCount = () => calls.filter((c) => c[0] === 'createCall').length;
  const modalHtml = () => els['modal-card'].innerHTML || '';
  // Genuine live call, screen hidden: tapping call offers Return /
  // End instead of a dead-end toast.
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  const liveCall = ctx.realCall;
  els['call-screen']._cls.add('hidden');
  ctx.startRealCall(stuckDm, 'video');
  await sleep(20);
  check('genuine in-call tap offers Return to call', modalHtml().indexOf('returnToActiveCall()') !== -1 && modalHtml().indexOf('Return to call') !== -1);
  check('genuine in-call tap offers End call & call', modalHtml().indexOf('endActiveCallAndRetry()') !== -1);
  check('genuine in-call tap is not a dead-end toast', (els['toast'].textContent || '').indexOf('already in a call') === -1);
  ctx.returnToActiveCall();
  check('Return to call brings the live call screen back', ctx.realCall === liveCall && !els['call-screen']._cls.has('hidden'));
  els['call-screen']._cls.add('hidden');
  const createsBeforeEndRetry = createCallCount();
  ctx.startRealCall(stuckDm, 'video');
  await sleep(20);
  ctx.endActiveCallAndRetry();
  await sleep(30);
  check('End call & call ends the old call and places the new one', ctx.realCall !== null && ctx.realCall !== liveCall && ctx.realCall.type === 'video' && createCallCount() === createsBeforeEndRetry + 1);
  ctx.endRealCall();
  await sleep(10);
  // Firestore doc ended / deleted / stale-ringing: local state
  // yields and the tapped call is placed by itself.
  for (const [label, docData] of [
    ['ended doc', { status: 'ended' }],
    ['deleted doc', null],
    ['stale ringing doc', { status: 'ringing', createdAt: Date.now() - 200000 }]
  ]) {
    ctx.startRealCall(stuckDm, 'voice');
    await sleep(20);
    // The stale-ringing shape is an unanswered call whose doc never
    // moved; ended/deleted shapes had connected first.
    if (label !== 'stale ringing doc') {
      ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
      await sleep(10);
    }
    const staleCall = ctx.realCall;
    els['call-screen']._cls.add('hidden');
    ctx._callDocData = docData;
    const createsBefore = createCallCount();
    ctx.startRealCall(stuckDm, 'video');
    await sleep(30);
    check(label + ': stale state recovers and places the new call', ctx.realCall !== null && ctx.realCall !== staleCall && ctx.realCall.type === 'video' && createCallCount() === createsBefore + 1);
    check(label + ': stale peer connection closed', staleCall.pc.closed === true);
    delete ctx._callDocData;
    ctx.endRealCall();
    await sleep(10);
  }
  // ICE stuck at 'disconnected' after media flowed: bounded grace,
  // then the next call tap recovers instead of blocking forever.
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  ctx._callDocCb({ status: 'connected', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  ctx.realCall.pc.connectionState = 'connected';
  ctx.realCall.pc.onconnectionstatechange();
  ctx.realCall.pc.connectionState = 'disconnected';
  ctx.realCall.pc.onconnectionstatechange();
  check('disconnected after media gets a grace window, not an instant end', ctx.realCall !== null && !!ctx.realCall.disconnectedSince);
  ctx.realCall.disconnectedSince = Date.now() - 60000;
  els['call-screen']._cls.add('hidden');
  ctx.startRealCall(stuckDm, 'video');
  await sleep(30);
  check('disconnected past grace recovers on call tap', ctx.realCall !== null && ctx.realCall.type === 'video');
  ctx.endRealCall();
  await sleep(10);
  // Double-tap during setup + stalled Firestore write ack (the
  // force-stop-surviving shape): setup completes locally with a
  // visible ringing call even though `written` never resolves, and
  // the second tap gets Return/End, never a competing call.
  let releaseWritten = null;
  ctx._callWrittenGate = new Promise((r) => { releaseWritten = r; });
  const createsBeforeDouble = createCallCount();
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  check('setup shows ringing call before write ack resolves', ctx.realCall !== null && ctx.realCall.callId === 'call_123' && ctx.realCall.phase === 'ringing' && !els['call-screen']._cls.has('hidden'));
  check('stalled write ack does not hold the setup reservation', ctx.callSetupReservation === null);
  ctx.startRealCall(stuckDm, 'video');
  await sleep(20);
  check('double-tap during setup creates no second call', createCallCount() === createsBeforeDouble + 1);
  check('double-tap during setup offers Return/End', modalHtml().indexOf('Return to call') !== -1);
  ctx.returnToActiveCall();
  releaseWritten();
  delete ctx._callWrittenGate;
  await sleep(20);
  check('call survives the late write ack', ctx.realCall !== null && ctx.realCall.callId === 'call_123');
  ctx.endRealCall();
  await sleep(10);
  // Write failure (blocked/rules) still ends the call plainly.
  const permErr = new Error('Missing or insufficient permissions'); permErr.code = 'permission-denied';
  ctx._callWrittenError = permErr;
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(30);
  check('call-doc write failure ends the call plainly', ctx.realCall === null && (els['toast'].textContent || '').indexOf('server refused the call setup') !== -1 && (els['toast'].textContent || '').indexOf('blocked') === -1);
  delete ctx._callWrittenError;
  // Media that never settles: setup screen is visible from the
  // first tap with a working End, and the reservation deadline
  // cleans up even without a tap.
  ctx.KSRI_CALL_SETUP_TIMEOUT_MS = 60;
  ctx.KSRI_CALL_WATCHDOG_MS = 20;
  const savedGum = ctx.navigator.mediaDevices.getUserMedia;
  let releaseMedia = null;
  ctx.navigator.mediaDevices.getUserMedia = () => new Promise((r) => { releaseMedia = r; });
  const createsBeforeHang = createCallCount();
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(10);
  check('setup screen visible while media pending', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('cancelCallSetupFromScreen()') !== -1);
  await sleep(160);
  check('hung media setup times out and clears state', ctx.realCall === null && ctx.callSetupReservation === null && els['call-screen']._cls.has('hidden'));
  releaseMedia(fakeStream);
  await sleep(20);
  check('late media resolution creates no ghost call', ctx.realCall === null && createCallCount() === createsBeforeHang);
  // Setup screen End cancels a pending setup immediately.
  let releaseMedia2 = null;
  ctx.navigator.mediaDevices.getUserMedia = () => new Promise((r) => { releaseMedia2 = r; });
  ctx.startRealCall(stuckDm, 'video');
  await sleep(10);
  ctx.cancelCallSetupFromScreen();
  check('setup screen End cancels pending setup', ctx.callSetupReservation === null && els['call-screen']._cls.has('hidden'));
  releaseMedia2(fakeStream);
  await sleep(20);
  check('cancelled setup creates no call', ctx.realCall === null && createCallCount() === createsBeforeHang);
  ctx.navigator.mediaDevices.getUserMedia = savedGum;
  // Accept with no offer ever arriving: connecting deadline ends it.
  ctx._incomingCb([{ _id: 'call_77', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(10);
  ctx.acceptRealCall('call_77', 'voice');
  await sleep(20);
  check('accept shows Connecting', ctx.realCall !== null && ctx.realCall.phase === 'connecting');
  await sleep(160);
  check('connecting with no offer times out and clears state', ctx.realCall === null && els['call-screen']._cls.has('hidden'));
  delete ctx.KSRI_CALL_SETUP_TIMEOUT_MS;
  delete ctx.KSRI_CALL_WATCHDOG_MS;
  // Group doc deleted under a live group call: local state yields,
  // and a 1:1 call works straight after.
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  check('group call up before doc deletion', ctx.realGroupCall !== null);
  ctx._groupCallCb(null);
  await sleep(10);
  check('deleted group doc ends the local group call', ctx.realGroupCall === null && els['call-screen']._cls.has('hidden'));
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  check('1:1 call works after group doc deletion', ctx.realCall !== null);
  ctx.endRealCall();
  await sleep(10);
  // Group doc ended in Firestore while local state lingers: tapping
  // a 1:1 call reconciles and places it.
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  els['call-screen']._cls.add('hidden');
  ctx._groupCallDocData = { status: 'ended' };
  ctx.startRealCall(stuckDm, 'video');
  await sleep(30);
  check('ended group doc reconciles on 1:1 tap', ctx.realGroupCall === null && ctx.realCall !== null && ctx.realCall.type === 'video');
  delete ctx._groupCallDocData;
  ctx.endRealCall();
  await sleep(10);
  // Cross-kind genuine calls: group after 1:1 and 1:1 after group
  // both offer End & call, and the retry lands.
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  check('group tap during 1:1 offers Return/End', modalHtml().indexOf('Return to call') !== -1 && ctx.realGroupCall === null);
  ctx.endActiveCallAndRetry();
  await sleep(30);
  check('End & call lands the group call', ctx.realGroupCall !== null && ctx.realCall === null);
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  check('1:1 tap during group offers Return/End', modalHtml().indexOf('Return to call') !== -1 && ctx.realCall === null);
  ctx.endActiveCallAndRetry();
  await sleep(30);
  check('End & call lands the 1:1 call', ctx.realCall !== null && ctx.realGroupCall === null);
  ctx.endRealCall();
  await sleep(10);
  // Incoming calls are not swallowed/declined by stale state.
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  ctx.realCall.pc.connectionState = 'closed';
  ctx._incomingCb([{ _id: 'call_88', from: 'u2', to: 'u1', type: 'voice', status: 'ringing' }]);
  await sleep(30);
  check('incoming prompt shows after stale state reconciles', ctx.realCall === null && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
  ctx.declineRealCall('call_88');
  await sleep(10);
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  ctx.realCall.pc.connectionState = 'closed';
  const groupDeclinesBefore = calls.filter((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_88' && c[3] === 'declined').length;
  ctx._incomingGroupCb([incGroupDoc('gcall_88', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(30);
  check('incoming group prompt shows after stale state reconciles', ctx.realCall === null && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  check('stale state does not decline the group invite', calls.filter((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_88' && c[3] === 'declined').length === groupDeclinesBefore);
  ctx.declineGroupCall();
  await sleep(10);
  // PiP: a poll with no plugin must drop body.pip, not strand it.
  const bodyCls = new Set(['pip']);
  const savedBody = ctx.document.body;
  ctx.document.body = { classList: { add: (c) => bodyCls.add(c), remove: (c) => bodyCls.delete(c), toggle: () => {}, contains: (c) => bodyCls.has(c) }, appendChild: () => {}, removeChild: () => {} };
  ctx.startPipPoll();
  check('PiP poll failure removes body.pip', !bodyCls.has('pip'));
  bodyCls.add('pip');
  ctx.exitPipMode();
  check('exitPipMode removes body.pip', !bodyCls.has('pip'));
  ctx.document.body = savedBody;
  // Group setup also survives a stalled write ack.
  let releaseGroupWritten = null;
  ctx._groupWrittenGate = new Promise((r) => { releaseGroupWritten = r; });
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  check('group setup completes before write ack resolves', ctx.realGroupCall !== null && ctx.realGroupCall.groupCallId === 'gcall_1' && ctx.callSetupReservation === null && !els['call-screen']._cls.has('hidden'));
  releaseGroupWritten();
  delete ctx._groupWrittenGate;
  ctx.endGroupCall();
  await sleep(10);

  // A local group (no real members) keeps the simulated call.
  const demoGroup = { id: 'gd', name: 'Local Group', isGroup: true, real: false, color: '#AB47BC', messages: [] };
  ctx.state.chats.push(demoGroup);
  const groupCallsTotal = calls.filter((c) => c[0] === 'createGroupCall').length;
  ctx.startCall('Local Group', 'voice');
  await sleep(20);
  check('local group call stays simulated (no Firestore group call)', calls.filter((c) => c[0] === 'createGroupCall').length === groupCallsTotal);
  ctx.endCall('Local Group', 'voice');
  await sleep(10);
  ctx.startChatGroupCall('gd', 'voice');
  await sleep(20);
  check('startChatGroupCall on a local group stays simulated', calls.filter((c) => c[0] === 'createGroupCall').length === groupCallsTotal && !els['call-screen']._cls.has('hidden'));
  ctx.endCall('Local Group', 'voice');
  await sleep(10);
  // Calls tab: real groups are listed with a group-call button.
  ctx.startCallPrompt(false);
  check('call prompt lists the real group', (els['modal-card'].innerHTML || '').indexOf('Test Group') !== -1 && (els['modal-card'].innerHTML || '').indexOf("startChatGroupCall('g1'") !== -1);
  ctx.closeModal();
  // startChatGroupCall on the real group starts a real call.
  ctx.startChatGroupCall('g1', 'voice');
  await sleep(20);
  check('startChatGroupCall starts a real group call', ctx.realGroupCall !== null && ctx.realGroupCall.groupCallId === 'gcall_1');
  ctx.endGroupCall();
  await sleep(10);
  // Header 👥 button offers a voice or video conference.
  ctx.currentChatId = 'g1';
  ctx.startChatGroupCallPrompt();
  check('header group-call button offers voice and video', (els['modal-card'].innerHTML || '').indexOf('Voice conference') !== -1 && (els['modal-card'].innerHTML || '').indexOf('Video conference') !== -1);
  ctx.closeModal();
  delete ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS;

  // ---- Real group calls: retry, longer timeout, grace, honest count ----
  // Signed in as u2; u1 is below me (I offer to u1), u3 above (u3 offers
  // to me). The retry is offerer-driven, so the u1 pair exercises it.
  ctx.KSRI_RING_TIMEOUT_MS = 5000;
  const retryDoc = (members) => ({ status: 'ringing', hostUid: 'u2', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', participants: ['u1', 'u2', 'u3'], members });
  const pairOffers = (pairId) => calls.filter((c) => c[0] === 'createGroupPair' && c[2] === pairId);

  // (a) A slow pair gets the group budget, not the 1:1 one: the 1:1
  // timeout is 30ms here, the group timeout 100ms. The peer must NOT
  // be failed at 45ms, and must connect when media arrives then.
  ctx.KSRI_GROUP_MEDIA_TIMEOUT_MS = 100;
  ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS = 30;
  ctx.KSRI_GROUP_ICE_GRACE_MS = 40;
  const offersA0 = pairOffers('pair_u1_u2').length;
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  ctx._groupCallCb(retryDoc({ u1: 'joined', u2: 'joined', u3: 'ringing' }));
  await sleep(20);
  check('slow group pair offered at attempt 1', pairOffers('pair_u1_u2').length === offersA0 + 1 && pairOffers('pair_u1_u2').slice(-1)[0][6] === 1);
  const slowPc = ctx.realGroupCall.peers['u1'].pc;
  await sleep(25);
  check('slow group pair not failed at the 1:1 timeout mark', ctx.realGroupCall.peers['u1'].failed === false);
  slowPc.ontrack({ streams: [remoteStream] });
  slowPc.connectionState = 'connected';
  slowPc.onconnectionstatechange();
  check('slow group pair connects inside the group budget', ctx.realGroupCall.peers['u1'].connected === true);
  ctx.endGroupCall();
  await sleep(10);

  // (b)-(e) One failure gets exactly one retry; a second failure
  // stays failed; the count excludes the failed peer; a late
  // connection clears the failure. Longer budgets here so the
  // timeouts never race the steps.
  ctx.KSRI_GROUP_MEDIA_TIMEOUT_MS = 500;
  const offersB0 = pairOffers('pair_u1_u2').length;
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  ctx._groupCallCb(retryDoc({ u1: 'joined', u2: 'joined', u3: 'joined' }));
  await sleep(20);
  check('retry call offers to u1 at attempt 1', pairOffers('pair_u1_u2').length === offersB0 + 1);
  // u3 offers to me: I answer, so its peer exists but never connects
  // (its 500ms timeout never fires during these steps). The pair doc
  // carries the `parties` list the new listener delivers (the rule
  // and the query match on it); the answer must still flow.
  ctx._groupPairsCb([{ _id: 'pair_u2_u3', from: 'u3', to: 'u2', parties: ['u3', 'u2'], offer: { type: 'offer', sdp: 'fake-offer-3' }, answer: null, attempt: 1 }]);
  await sleep(20);
  check('retry call answers u3 offer with attempt 1', calls.some((c) => c[0] === 'answerGroupPair' && c[2] === 'pair_u2_u3' && c[4] === 1));
  check('pair doc carrying parties is answered (new listener shape)', calls.some((c) => c[0] === 'answerGroupPair' && c[1] === 'gcall_1' && c[2] === 'pair_u2_u3' && c[3] === 'answer'));
  const pcB1 = ctx.realGroupCall.peers['u1'].pc;
  // (b) ICE fails once: a fresh pc and a fresh offer at attempt 2.
  pcB1.connectionState = 'failed';
  pcB1.onconnectionstatechange();
  await sleep(20);
  check('failed group peer retries exactly once', pairOffers('pair_u1_u2').length === offersB0 + 2 && pairOffers('pair_u1_u2').slice(-1)[0][6] === 2);
  check('retry closes the dead peer connection', pcB1.closed === true);
  check('retry opens a fresh peer connection', !!ctx.realGroupCall.peers['u1'] && ctx.realGroupCall.peers['u1'].pc !== pcB1);
  check('retry counts once per peer', ctx.realGroupCall.peers['u1'].retries === 1);
  check('retried peer is not failed while connecting', ctx.realGroupCall.peers['u1'].failed === false);
  // The answer to the retry sets the remote description on the new pc.
  const pcB2 = ctx.realGroupCall.peers['u1'].pc;
  ctx._groupPairsCb([{ _id: 'pair_u1_u2', from: 'u2', to: 'u1', offer: { type: 'offer', sdp: 'fake-offer-2' }, answer: { type: 'answer', sdp: 'fake-answer-2' }, attempt: 2, answerAttempt: 2 }]);
  await sleep(10);
  check('retry answer sets the remote description', pcB2.remoteDescription && pcB2.remoteDescription.sdp === 'fake-answer-2');
  pcB2.ontrack({ streams: [remoteStream] });
  pcB2.connectionState = 'connected';
  pcB2.onconnectionstatechange();
  check('retried group peer connects', ctx.realGroupCall.peers['u1'].connected === true);
  // (c) A second failure stays failed: no third offer.
  pcB2.connectionState = 'failed';
  pcB2.onconnectionstatechange();
  await sleep(10);
  check('second failure does not retry again', pairOffers('pair_u1_u2').length === offersB0 + 2);
  check('twice-failed peer tile says Couldn\'t connect', (els['group-tiles'].innerHTML || '').indexOf('Couldn&#39;t connect') !== -1);
  // (e) The count excludes the failed peer (u1), but still counts the
  // still-connecting u3: 2 of 3, not 3 of 3.
  check('group count excludes a failed peer', (els['group-call-count'].textContent || '') === '2 of 3 in the call');
  // (d) A late connection clears the failure and shows the video.
  pcB2.ontrack({ streams: [remoteStream] });
  pcB2.connectionState = 'connected';
  pcB2.onconnectionstatechange();
  check('late connection clears the failed label', ctx.realGroupCall.peers['u1'].failed === false && ctx.realGroupCall.peers['u1'].connected === true);
  check('late connection shows the remote media again', els['group-tile-audio-u1'].srcObject === remoteStream);
  check('group count is honest again after the late connection', (els['group-call-count'].textContent || '') === '3 of 3 in the call');
  ctx.endGroupCall();
  await sleep(10);

  // Grace, path 1: a transient 'disconnected' restarts ICE, whose
  // renegotiation re-offers at once as the single retry.
  const offersC0 = pairOffers('pair_u1_u2').length;
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  ctx._groupCallCb(retryDoc({ u1: 'joined', u2: 'joined', u3: 'ringing' }));
  await sleep(20);
  const pcC = ctx.realGroupCall.peers['u1'].pc;
  pcC.connectionState = 'disconnected';
  pcC.onconnectionstatechange();
  await sleep(10);
  check('transient disconnect tries an ICE restart', pcC.restartCalls === 1);
  check('restart renegotiation retries the pair', pairOffers('pair_u1_u2').length === offersC0 + 2 && pairOffers('pair_u1_u2').slice(-1)[0][6] === 2);
  check('restart retry does not mark the peer failed', ctx.realGroupCall.peers['u1'].failed === false);
  ctx.endGroupCall();
  await sleep(10);

  // Grace, path 2: when the restart fires no renegotiation, the
  // grace timer still carries the pair to the retry — it is not
  // failed at once, and the retry fires once the grace expires.
  const offersD0 = pairOffers('pair_u1_u2').length;
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  ctx._groupCallCb(retryDoc({ u1: 'joined', u2: 'joined', u3: 'ringing' }));
  await sleep(20);
  const pcD = ctx.realGroupCall.peers['u1'].pc;
  pcD.onnegotiationneeded = function () { /* restart fires no renegotiation here */ };
  pcD.connectionState = 'disconnected';
  pcD.onconnectionstatechange();
  check('grace does not fail a transient disconnect at once', ctx.realGroupCall.peers['u1'].failed === false);
  check('grace still tries an ICE restart', pcD.restartCalls === 1);
  await sleep(60);
  check('still-dead pair retries after the grace', pairOffers('pair_u1_u2').length === offersD0 + 2 && pairOffers('pair_u1_u2').slice(-1)[0][6] === 2);
  check('grace retry opens a fresh peer connection', !!ctx.realGroupCall.peers['u1'] && ctx.realGroupCall.peers['u1'].pc !== pcD);
  ctx.endGroupCall();
  await sleep(10);
  delete ctx.KSRI_GROUP_MEDIA_TIMEOUT_MS;
  delete ctx.KSRI_GROUP_ICE_GRACE_MS;
  delete ctx.KSRI_MEDIA_CONNECT_TIMEOUT_MS;
  delete ctx.KSRI_RING_TIMEOUT_MS;

  // ---- Real status sync ----
  // Signed in as u2 here, DM peer is u1. Entering the app subscribes
  // to statuses of my DM contacts + me.
  check('status listener subscribes to my DM contacts + me', calls.some((c) => c[0] === 'listenToStatuses' && c[1] === 'u1,u2'));
  // A peer status arrives live: it appears without reopening.
  ctx.realUserCache['u1'] = { uid: 'u1', displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user', online: true, lastSeen: Date.now() };
  const peerStatusDoc = (id, text) => ({ _id: id, userId: 'u1', text, dataUrl: null, createdAt: { toMillis: () => Date.now() }, expiresAt: { toMillis: () => Date.now() + 3600000 } });
  ctx._statusesCb([peerStatusDoc('st_peer', 'PEER-STATUS-SYNCED')]);
  check('peer status appears without reopening', ctx.state.statuses.some((s) => s.id === 'st_peer' && s.text === 'PEER-STATUS-SYNCED' && s.mine === false && s.real === true));
  check('peer status lists in the Status tab', (els['status-list'].innerHTML || '').indexOf('PEER-STATUS-SYNCED') !== -1);
  // An expired doc in the snapshot never lands (the rules block it too).
  ctx._statusesCb([
    peerStatusDoc('st_peer', 'PEER-STATUS-SYNCED'),
    { _id: 'st_old', userId: 'u1', text: 'EXPIRED-STATUS-XYZ', dataUrl: null, createdAt: { toMillis: () => Date.now() - 25 * 60 * 60 * 1000 }, expiresAt: { toMillis: () => Date.now() - 60 * 60 * 1000 } }
  ]);
  check('expired status never lands', !ctx.state.statuses.some((s) => s.id === 'st_old'));
  // Viewing the synced peer status keeps the reply row.
  ctx.closeStatusViewer();
  ctx.viewStatus('st_peer');
  check('viewing a synced peer status keeps the reply row', (els['status-viewer'].innerHTML || '').indexOf('status-reply-input') !== -1);
  ctx.closeStatusViewer();
  // Replying to a status sends a real DM, not a local echo.
  // (a) DM exists: the reply goes through Firestore, nothing is
  // pushed locally, the viewer closes and the DM opens.
  var dmChat = ctx.getChat('dm_u1_u2');
  ctx.viewStatus('st_peer');
  ctx.document.getElementById('status-reply-input').value = 'Nice status!';
  ctx.replyToStatus('st_peer');
  await sleep(10);
  check('status reply sends through Firestore to the DM', calls.some(function (c) { return c[0] === 'sendChatMessage' && c[1] === 'dm_u1_u2' && c[2] === '↪ Replied to status: Nice status!'; }));
  check('status reply pushes nothing locally', !dmChat.messages.some(function (m) { return (m.text || '').indexOf('↪ Replied to status:') === 0; }));
  check('status reply closes the viewer', els['status-viewer']._cls.has('hidden'));
  check('status reply opens the DM', ctx.currentChatId === 'dm_u1_u2');
  // (b) No DM yet: the real DM is created first, then the reply sends.
  // The original chat object is restored afterwards so later checks
  // see the DM exactly as before.
  var chatsBefore = ctx.state.chats.slice();
  ctx.state.chats = ctx.state.chats.filter(function (c) { return c.id !== 'dm_u1_u2'; });
  var ensureBefore = calls.filter(function (c) { return c[0] === 'ensureDM' && c[1] === 'u1'; }).length;
  ctx.viewStatus('st_peer');
  ctx.document.getElementById('status-reply-input').value = 'Second reply!';
  ctx.replyToStatus('st_peer');
  await sleep(10);
  check('status reply without a DM creates it first', calls.filter(function (c) { return c[0] === 'ensureDM' && c[1] === 'u1'; }).length === ensureBefore + 1);
  check('status reply sends after the DM is created', calls.some(function (c) { return c[0] === 'sendChatMessage' && c[1] === 'dm_u1_u2' && c[2] === '↪ Replied to status: Second reply!'; }));
  ctx.state.chats = chatsBefore;
  // (d) Empty reply text sends nothing.
  var sentBeforeEmpty = calls.filter(function (c) { return c[0] === 'sendChatMessage'; }).length;
  ctx.viewStatus('st_peer');
  ctx.document.getElementById('status-reply-input').value = '   ';
  ctx.replyToStatus('st_peer');
  await sleep(10);
  check('empty status reply sends nothing', calls.filter(function (c) { return c[0] === 'sendChatMessage'; }).length === sentBeforeEmpty);
  ctx.closeStatusViewer();
  // (c) Local-mode reply still pushes locally (a non-real status).
  ctx.state.statuses.push({ id: 'local1', user: 'Notes to Self 📝', color: '#667781', text: 'LOCAL-STATUS-XYZ', image: null, time: Date.now(), viewed: false, mine: false });
  ctx.viewStatus('local1');
  var notesChat = ctx.getChat('c-notes');
  var sentBeforeLocal = calls.filter(function (c) { return c[0] === 'sendChatMessage'; }).length;
  ctx.document.getElementById('status-reply-input').value = 'Local hello';
  ctx.replyToStatus('local1');
  check('local status reply pushes locally', notesChat.messages.some(function (m) { return m.text === '↪ Replied to status: Local hello'; }));
  check('local status reply does not touch Firestore', calls.filter(function (c) { return c[0] === 'sendChatMessage'; }).length === sentBeforeLocal);
  check('local status reply toasts the recipient', (els['toast'].textContent || '').indexOf('Reply sent to') === 0);
  ctx.closeStatusViewer();
  ctx.state.statuses = ctx.state.statuses.filter(function (s) { return s.id !== 'local1'; });
  // Nobody hides: flip the peer profile live — the status disappears
  // without the statuses listener re-firing.
  ctx._profileCb['u1']({ uid: 'u1', displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user', statusVisibility: 'Nobody' });
  check('live Nobody flip hides the peer status', !ctx.state.statuses.some((s) => s.id === 'st_peer'));
  // My contacts: a DM contact sees it, a non-contact does not.
  ctx.realUserCache['u1'].statusVisibility = 'My contacts';
  ctx._statusesCb([peerStatusDoc('st_peer', 'PEER-STATUS-SYNCED')]);
  check('My contacts shows the status to a DM contact', ctx.state.statuses.some((s) => s.id === 'st_peer'));
  ctx.realUserCache['u3'] = { uid: 'u3', displayName: 'Third', phone: '+917777777777', email: '', avatarColor: '#AB47BC', bio: '', statusVisibility: 'My contacts' };
  ctx._statusesCb([
    peerStatusDoc('st_peer', 'PEER-STATUS-SYNCED'),
    { _id: 'st_u3', userId: 'u3', text: 'THIRD-STATUS-XYZ', dataUrl: null, createdAt: { toMillis: () => Date.now() }, expiresAt: { toMillis: () => Date.now() + 3600000 } }
  ]);
  check('My contacts hides a non-contact', !ctx.state.statuses.some((s) => s.id === 'st_u3'));
  ctx.realUserCache['u1'].statusVisibility = 'Everyone';
  // My own synced status: tapping My Status opens the viewer on it.
  ctx.state.statuses = ctx.state.statuses.filter(function (s) { return !s.mine; });
  ctx._statusesCb([
    peerStatusDoc('st_peer', 'PEER-STATUS-SYNCED'),
    { _id: 'st_mine', userId: 'u2', text: 'MY-SYNCED-STATUS', dataUrl: null, createdAt: { toMillis: () => Date.now() }, expiresAt: { toMillis: () => Date.now() + 3600000 } }
  ]);
  check('my own synced status merges as mine', ctx.state.statuses.some((s) => s.id === 'st_mine' && s.mine === true && s.real === true));
  ctx.closeStatusViewer();
  ctx.openMyStatus();
  var syncedViewerHtml = els['status-viewer'].innerHTML || '';
  check('my synced status opens in the viewer', !els['status-viewer']._cls.has('hidden') && syncedViewerHtml.indexOf('MY-SYNCED-STATUS') !== -1);
  check('my synced status offers Delete', syncedViewerHtml.indexOf("deleteMyStatus('st_mine')") !== -1);
  ctx.deleteMyStatus('st_mine');
  check('deleting my status tells Firestore', calls.some((c) => c[0] === 'deleteStatus' && c[1] === 'st_mine'));
  check('deleted status leaves the list', !ctx.state.statuses.some((s) => s.id === 'st_mine'));
  // Posting goes to Firestore (no local duplicate); a photo posts
  // its compressed inline data URL. (The stub DOM only creates an
  // element on getElementById, so fetch the inputs first.)
  ctx.document.getElementById('status-text').value = 'POSTED-VIA-FIREBASE';
  ctx.document.getElementById('status-photo').files = [];
  ctx.saveMyStatus();
  await sleep(10);
  check('posting a status writes to Firestore', calls.some((c) => c[0] === 'postStatus' && c[1] === 'POSTED-VIA-FIREBASE' && c[2] === null));
  check('posting does not duplicate locally', !ctx.state.statuses.some((s) => s.text === 'POSTED-VIA-FIREBASE'));
  ctx.document.getElementById('status-text').value = '';
  ctx.document.getElementById('status-photo').files = [{ _dataUrl: 'data:image/jpeg;base64,' + 'x'.repeat(100) }];
  ctx.saveMyStatus();
  await sleep(10);
  check('photo status posts the inline photo', calls.some((c) => c[0] === 'postStatus' && (c[2] || '').indexOf('data:image/jpeg') === 0));
  // Status privacy: the Privacy modal has a Status row; saving syncs
  // it to the profile doc so other phones enforce it.
  ctx.openPrivacy();
  check('privacy modal has a Status row', (els['modal-card'].innerHTML || '').indexOf('privacy-status') !== -1);
  ctx.document.getElementById('privacy-lastseen').value = 'Everyone';
  ctx.document.getElementById('privacy-photo').value = 'Everyone';
  ctx.document.getElementById('privacy-status').value = 'Nobody';
  ctx.savePrivacy();
  check('status visibility saved locally', ctx.state.settings.statusVisibility === 'Nobody');
  check('status visibility syncs to the profile', calls.some((c) => c[0] === 'upsertUserProfile' && c[3] === 'Nobody'));
  ctx.state.settings.statusVisibility = 'Everyone';

  // ---- Video call look ----
  ctx.showRealCallScreen({ type: 'video', peerName: 'Friend', chatId: null, localStream: null, remoteStream: null }, 'Calling…');
  check('video call screen is full-bleed mode', els['call-screen']._cls.has('video-on'));
  check('video call rings the avatar', els['call-screen']._cls.has('ringing'));
  check('video call header sits over the video', (els['call-screen'].innerHTML || '').indexOf('call-top') !== -1);
  check('video call has floating local video', (els['call-screen'].innerHTML || '').indexOf('call-video-local') !== -1);
  ctx.showRealCallScreen({ type: 'video', peerName: 'Friend', chatId: null, localStream: null, remoteStream: null }, 'Connected');
  check('connected call stops the ringing pulse', !els['call-screen']._cls.has('ringing'));
  ctx.showRealCallScreen({ type: 'voice', peerName: 'Friend', chatId: null, localStream: null, remoteStream: null }, 'Calling…');
  check('voice call is not full-bleed', !els['call-screen']._cls.has('video-on'));
  check('voice call has no remote video', (els['call-screen'].innerHTML || '').indexOf('remote-video') === -1);
  ctx.stopCallRinging();
  check('stopCallRinging clears the pulse', !els['call-screen']._cls.has('ringing'));

  // ---- Presence ----
  check('online with a fresh heartbeat', ctx.isProfileOnline({ online: true, lastSeen: Date.now() }) === true);
  check('five-minute heartbeat window is still online', ctx.isProfileOnline({ online: true, lastSeen: Date.now() - 300000 }) === true);
  check('heartbeat older than six minutes is not online', ctx.isProfileOnline({ online: true, lastSeen: Date.now() - 361000 }) === false);
  check('online:false is not online', ctx.isProfileOnline({ online: false, lastSeen: Date.now() }) === false);
  check('presence text says online', ctx.presenceText({ online: true, lastSeen: Date.now() }) === 'online');
  check('presence text says last seen when stale', ctx.presenceText({ online: true, lastSeen: Date.now() - 3600000 }).indexOf('last seen') === 0);
  check('presence accepts a Firestore Timestamp', ctx.isProfileOnline({ online: true, lastSeen: { toMillis: function () { return Date.now(); } } }) === true);
  // ---- Zip / storage errors ----
  check('storage error maps to a plain sentence', (ctx.storageSetupMessage('storage/unknown') || '').indexOf('file storage is not set up yet') !== -1);
  check('other errors pass through', ctx.storageSetupMessage('permission denied') === null);
  // ---- Group membership: non-admin sees no add/remove ----
  // Sign in as u1; the group's admin is u2 (first participant).
  ctx.KsriFirebase.user = { uid: 'u1', email: 'returning@ksri.app' };
  ctx.upsertRealChat({ _id: 'g2', participants: ['u2', 'u1', 'u3'], type: 'group', name: 'Other Group', lastMessage: '', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  ctx.openChatInfoFor('g2');
  infoHtml = els['modal-card'].innerHTML || '';
  check('non-admin group info has no Add member', infoHtml.indexOf('Add member') === -1);
  check('non-admin group info has no Remove', infoHtml.indexOf('Remove') === -1);
  ctx.closeModal();

  // ---- Profile sync: dead listener retries, missing doc is honest ----
  ctx.subscribeToProfile('u3');
  await sleep(5);
  check('profile listener marks the uid seen', ctx.profileSeen && ctx.profileSeen['u3'] === true);
  var subsBefore = calls.filter((c) => c[0] === 'listenToUserProfile' && c[1] === 'u3').length;
  ctx._profileCb['u3'](null, new Error('permission-denied'));
  check('listener error drops the dead subscription', !ctx.profileUnsubs['u3']);
  ctx.subscribeToProfile('u3');
  check('errored profile re-subscribes on the next render', calls.filter((c) => c[0] === 'listenToUserProfile' && c[1] === 'u3').length === subsBefore + 1);
  // Missing profile doc: the profile view says so instead of loading forever.
  ctx.upsertRealChat({ _id: 'dm_u1_u9', participants: ['u1', 'u9'], type: 'dm', lastMessage: '', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  delete ctx.realUserCache['u9'];
  ctx.profileSeen['u9'] = true;
  ctx.openChatInfoFor('dm_u1_u9');
  infoHtml = els['modal-card'].innerHTML || '';
  check('missing profile says it is not set up yet', infoHtml.indexOf('has not set up their profile yet') !== -1);
  ctx.closeModal();
  // ---- Voice note duration ----
  check('fmtDur formats seconds', ctx.fmtDur(12) === '0:12' && ctx.fmtDur(75) === '1:15' && ctx.fmtDur(0) === '0:00');
  check('voiceSecsOf reads the stored field', ctx.voiceSecsOf({ voiceSecs: 12 }) === 12);
  check('voiceSecsOf reads the (12s) text for older notes', ctx.voiceSecsOf({ text: '🎙️ Voice message (12s)' }) === 12);
  check('voiceSecsOf is null without a duration', ctx.voiceSecsOf({ text: 'hello' }) === null);
  // A voice message renders its stored duration (the player reads 00:00).
  ctx.currentChatId = 'dm_u1_u2';
  var vChat = ctx.getChat('dm_u1_u2');
  vChat.messages.push({ id: 'vm1', from: 'me', text: '🎙️ Voice message (12s)', time: Date.now(), type: 'voice', dataUrl: 'data:audio/webm;base64,AAA', voiceSecs: 12, ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  check('voice message shows its real duration', (els['messages'].innerHTML || '').indexOf('0:12') !== -1);
  // ---- Native Google restore: no plugin here, so it resolves false ----
  check('tryRestoreNativeGoogle is a function', typeof ctx.tryRestoreNativeGoogle === 'function');
  check('tryRestoreNativeGoogle resolves false without a native plugin', (await ctx.tryRestoreNativeGoogle()) === false);

  // ---- Android back button ----
  // With no handler the system back button finishes the activity and
  // the app screen just disappears. The App plugin hands it to JS.
  var backCalls = [];
  ctx.Capacitor = { isNativePlatform: function () { return true; }, Plugins: { App: { addListener: function (ev, fn) { backCalls.push(['addListener', ev]); ctx._backCb = fn; return Promise.resolve({ remove: function () {} }); }, exitApp: function () { backCalls.push(['exitApp']); } } } };
  ctx.setupBackButton();
  check('back button listener registered on the App plugin', backCalls.some(function (c) { return c[0] === 'addListener' && c[1] === 'backButton'; }));
  // Modal open -> back closes it.
  ctx.openModal('<p>hi</p>');
  check('modal opens for the back test', !els['modal']._cls.has('hidden'));
  ctx._backCb();
  check('back closes an open modal', els['modal']._cls.has('hidden'));
  // Chat open -> back returns to the chat list.
  els['chat-screen']._cls.delete('hidden');
  els['app-screen']._cls.add('hidden');
  ctx.currentChatId = 'dm_u1_u2';
  ctx._backCb();
  check('back from a chat returns to the chat list', els['chat-screen']._cls.has('hidden') && !els['app-screen']._cls.has('hidden') && ctx.currentChatId === null);
  // Main screen -> first press warns, second press within 2s exits.
  ctx._backCb();
  check('first back press on the main screen does not exit', !backCalls.some(function (c) { return c[0] === 'exitApp'; }));
  check('first back press asks to press again', (els['toast'].textContent || '').indexOf('Press back again to exit') !== -1);
  ctx._backCb();
  check('second back press within 2s exits the app', backCalls.some(function (c) { return c[0] === 'exitApp'; }));
  // A call in progress -> back is ignored, never hangs up by accident.
  var exitCount = backCalls.filter(function (c) { return c[0] === 'exitApp'; }).length;
  ctx.realCall = { type: 'voice' };
  ctx._backCb();
  check('back during a call does nothing', backCalls.filter(function (c) { return c[0] === 'exitApp'; }).length === exitCount);
  ctx.realCall = null;

  // ---- Floating chat window ----
  ctx.openFloatingChat('dm_u1_u2');
  check('floating window opens for a chat', !els['float-window']._cls.has('hidden') && ctx.floatChatId === 'dm_u1_u2');
  check('floating window shows the chat name', (els['float-title'].textContent || '') === ctx.getChat('dm_u1_u2').name);
  check('floating window renders the chat messages', (els['float-messages'].innerHTML || '').indexOf('day-chip') !== -1);
  // Send from the window: a real chat goes through Firestore.
  els['float-input'].value = 'float hello';
  ctx.sendFloatMessage();
  check('sending from the floating window uses Firestore for a real chat', calls.some(function (c) { return c[0] === 'sendChatMessage' && c[1] === 'dm_u1_u2' && c[2] === 'float hello'; }));
  // A local chat sends locally and shows in the window.
  ctx.closeFloatingChat();
  ctx.openFloatingChat('c-notes');
  els['float-input'].value = 'float hello local';
  ctx.sendFloatMessage();
  check('sending from the floating window adds the message (local)', ctx.getChat('c-notes').messages.some(function (m) { return m.text === 'float hello local' && m.from === 'me'; }));
  check('floating window shows the sent message', (els['float-messages'].innerHTML || '').indexOf('float hello local') !== -1);
  // Drag it: pointerdown on the header, then a pointermove.
  ctx.floatDragStart({ clientX: 300, clientY: 200, preventDefault: function () {} });
  (listeners['pointermove'] || []).forEach(function (fn) { fn({ clientX: 320, clientY: 230 }); });
  check('dragging moves the floating window', els['float-window'].style.left === '20px' && els['float-window'].style.top === '30px');
  (listeners['pointerup'] || []).forEach(function (fn) { fn({}); });
  // Minimise to a bubble, then restore.
  ctx.minimizeFloatingChat();
  check('minimise hides the window and shows a bubble', els['float-window']._cls.has('hidden') && !els['float-bubble']._cls.has('hidden'));
  ctx.restoreFloatingChat();
  check('restore brings the window back', !els['float-window']._cls.has('hidden') && els['float-bubble']._cls.has('hidden'));
  // Back closes the floating window first.
  ctx.handleBackButton();
  check('back closes the floating window', els['float-window']._cls.has('hidden') && ctx.floatChatId === null);

  // ---- My status: tapping it views your posted status ----
  // No status of your own yet -> the composer opens.
  ctx.state.statuses = ctx.state.statuses.filter(function (s) { return !s.mine; });
  ctx.closeModal();
  ctx.openMyStatus();
  check('my status with none posted opens the composer', !els['modal']._cls.has('hidden') && (els['modal-card'].innerHTML || '').indexOf('status-text') !== -1);
  ctx.closeModal();
  // Post one (as saveMyStatus would), then tap again -> the viewer
  // shows YOUR status, with no reply row and a Post another button.
  ctx.state.statuses.unshift({ id: 'mine1', user: 'You', color: '#BC6C4A', text: 'MY-STATUS-TEXT', image: null, time: Date.now(), viewed: false, mine: true });
  ctx.closeStatusViewer();
  ctx.openMyStatus();
  var myViewerHtml = els['status-viewer'].innerHTML || '';
  check('my status with one posted opens the viewer on it', !els['status-viewer']._cls.has('hidden') && myViewerHtml.indexOf('MY-STATUS-TEXT') !== -1);
  check('viewing your own status has no reply row', myViewerHtml.indexOf('status-reply-input') === -1);
  check('viewing your own status offers Post another', myViewerHtml.indexOf('Post another status') !== -1);
  check('viewing your own status does not open the composer', (els['modal-card'].innerHTML || '') === '');
  // The Post another button's path: close viewer, open composer.
  ctx.closeStatusViewer();
  ctx.openStatusComposer();
  check('post another opens the composer', (els['modal-card'].innerHTML || '').indexOf('status-text') !== -1);
  ctx.closeModal();
  // Other people's statuses still show the reply row (seed one: the
  // fresh seed has no statuses of its own, so add a peer status).
  ctx.state.statuses.push({ id: 'other1', user: 'Friend', color: '#29B6F6', text: 'OTHER-STATUS-TEXT', image: null, time: Date.now(), viewed: false, mine: false });
  ctx.closeStatusViewer();
  ctx.viewStatus(ctx.state.statuses.find(function (s) { return !s.mine; }).id);
  check('viewing someone else keeps the reply row', (els['status-viewer'].innerHTML || '').indexOf('status-reply-input') !== -1);
  ctx.closeStatusViewer();
  // 24h expiry: an update older than a day is pruned on render.
  ctx.state.statuses.push({ id: 'old1', user: 'Old Friend', color: '#29B6F6', text: 'OLD-STATUS-XYZ', image: null, time: Date.now() - 25 * 60 * 60 * 1000, viewed: false, mine: false });
  ctx.state.statuses.push({ id: 'oldmine', user: 'You', color: '#BC6C4A', text: 'OLD-MINE-XYZ', image: null, time: Date.now() - 25 * 60 * 60 * 1000, viewed: false, mine: true });
  ctx.renderStatus();
  check('a status older than 24h is pruned', !ctx.state.statuses.some(function (s) { return s.id === 'old1' || s.id === 'oldmine'; }));
  check('a fresh status survives the prune', ctx.state.statuses.some(function (s) { return s.id === 'mine1'; }));
  check('a pruned status no longer lists', (els['status-list'].innerHTML || '').indexOf('OLD-STATUS-XYZ') === -1);

  // ---- Direct (P2P) file transfer ----
  // A 3 MB video goes direct when the peer is online: transfer doc +
  // chat message first, then the offer, then chunks over a data
  // channel looped back to a receiving peer connection. Both sides
  // run in this one context, so the sender state is captured before
  // the receiver's accept overwrites the shared transfer map entry.
  ctx.openChat('dm_u1_u2');
  const p2pChat = ctx.getChat('dm_u1_u2');
  // NOTE: by this point in the harness the signed-in user is u2, so
  // the DM peer is u1 (otherUid), not u2 — drive everything off the
  // chat's own otherUid instead of a hardcoded uid.
  const p2pPeerUid = p2pChat.otherUid;
  // The peer looks online: presence needs online:true + fresh lastSeen.
  const markPeerOnline = () => { ctx.realUserCache[p2pPeerUid] = { uid: p2pPeerUid, displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user', online: true, lastSeen: Date.now() }; };
  markPeerOnline();
  check('peer shows online with a fresh presence heartbeat', ctx.chatIsOnline(p2pChat) === true);
  // Fake file: slice() returns ArrayBuffers of the requested range.
  // The second chunk waits for the test to release it, so progress
  // can be inspected mid-transfer.
  let releaseSecond = null;
  function makeP2pFile(name, size, type) {
    return {
      name, size, type,
      slice: (s, e) => {
        if (s === 16384 && !releaseSecond) {
          return { arrayBuffer: () => new Promise((r) => { releaseSecond = () => r(new Uint8Array(e - s).buffer); }) };
        }
        return { arrayBuffer: () => Promise.resolve(new Uint8Array(e - s).buffer) };
      }
    };
  }
  const p2pFile = makeP2pFile('big-video.mp4', 3000000, 'video/mp4');
  ctx.attachFile({ target: { files: [p2pFile], value: 'x' } });
  ctx.sendMediaPreview();
  await sleep(30);
  check('online peer: big file starts a direct transfer', calls.some((c) => c[0] === 'createTransfer' && c[1] === p2pPeerUid && c[2] === 'dm_u1_u2' && c[3] === 'big-video.mp4'));
  check('online peer: big file is NOT uploaded to Storage', !calls.some((c) => c[0] === 'uploadChatFile' && c[2] === 'big-video.mp4'));
  check('sender writes the chat message first with the transfer id', calls.some((c) => c[0] === 'sendChatMessage' && c[5] === 'tr_1' && c[4] === 'big-video.mp4'));
  check('sender creates the offer after the transfer doc', calls.some((c) => c[0] === 'updateTransferOffer' && c[1] === 'tr_1' && c[2] === 'offer'));
  const senderT = ctx.p2pTransfers['tr_1'];
  const senderDocCb = ctx._transferDocCb;
  check('sender holds a peer connection with a data channel', !!senderT && !!senderT.pc && !!senderT.dc && senderT.dc.label === 'ksri-file');
  // The message echo arrives: fire the stored messages callback with
  // the p2p message so progress has a row to stamp onto.
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-p2p1', senderId: ctx.myUid(), text: 'big-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'video', fileName: 'big-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: 'tr_1', p2pStatus: 'sending' }
  ]);
  await sleep(10);
  check('sender message echo carries the transfer id', !!p2pChat.messages.find((m) => m.p2pTransferId === 'tr_1'));
  // Receiver side: the offer arrives, the prompt shows Accept.
  ctx.startIncomingTransferListener();
  ctx._incomingTransferCb([{ _id: 'tr_1', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'big-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer' } }]);
  await sleep(10);
  check('incoming transfer prompt shows file + Accept', (els['modal-card'].innerHTML || '').indexOf('big-video.mp4') !== -1 && (els['modal-card'].innerHTML || '').indexOf("acceptTransfer('tr_1')") !== -1);
  check('incoming transfer prompt sits above the call screen', els['modal']._cls.has('modal-above-call'));
  // The receiver's copy of the file is saved to Documents/Ksri.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { Filesystem: { writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///x' }); } } } };
  ctx.acceptTransfer('tr_1');
  await sleep(20);
  check('accept answers with an SDP answer', calls.some((c) => c[0] === 'answerTransfer' && c[1] === 'tr_1' && c[2] === 'answer'));
  const receiverT = ctx.p2pTransfers['tr_1'];
  check('receiver holds its own peer connection', !!receiverT && receiverT.role === 'receiver' && !!receiverT.pc);
  // The answer reaches the sender: remote description set, expiry cleared.
  senderDocCb({ status: 'accepted', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('sender applies the answer', senderT.pc.remoteDescription && senderT.pc.remoteDescription.type === 'answer');
  // Loop the two data channels together and open the sender's.
  const recvDc = new FakeDC('ksri-file');
  senderT.dc.peer = recvDc; recvDc.peer = senderT.dc;
  receiverT.pc.ondatachannel({ channel: recvDc });
  // Backpressure: a full buffer holds the sender at the header.
  senderT.dc.bufferedAmount = 5 * 1024 * 1024;
  senderT.dc.readyState = 'open';
  senderT.dc.onopen();
  await sleep(30);
  check('backpressure holds the sender at the header', senderT.dc.sent.length === 1 && senderT.sentBytes === 0);
  senderT.dc.bufferedAmount = 0;
  senderT.dc.onbufferedamountlow();
  await sleep(30);
  check('first chunk sent after the buffer drains', senderT.dc.sent.length === 2 && senderT.sentBytes === 16384);
  const p2pMsg = p2pChat.messages.find((m) => m.p2pTransferId === 'tr_1');
  check('progress bubble shows live % mid-transfer', !!p2pMsg && p2pMsg.pendingUpload === true && p2pMsg.uploadPct === 1 && (els['messages'].innerHTML || '').indexOf('upload-progress') !== -1);
  check('video bubble shows progress, not "Video unavailable", while arriving', (els['messages'].innerHTML || '').indexOf('Video unavailable') === -1);
  // Let the rest flow: the gated second chunk releases, then the
  // transfer runs to completion on both sides.
  releaseSecond();
  await sleep(150);
  check('receiver got every byte', receiverT.received === 3000000);
  check('receiver saved the file to Documents/Ksri', calls.some((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/big-video.mp4' && c[2] === 'DOCUMENTS'));
  check('transfer marked done', calls.some((c) => c[0] === 'endTransfer' && c[1] === 'tr_1' && c[2] === 'done'));
  check('sender marks the message delivered', calls.some((c) => c[0] === 'updateMessageFields' && c[2] === 'm-p2p1' && c[3] && c[3].p2pStatus === 'delivered'));
  check('received file plays in the chat from its blob', (els['messages'].innerHTML || '').indexOf('<video') !== -1 && (els['messages'].innerHTML || '').indexOf('blob:fake-3000000') !== -1);
  check('received P2P video bubble plays from the blob URL', (els['messages'].innerHTML || '').indexOf('src="blob:fake-3000000"') !== -1);
  check('received P2P video bubble offers Save video', (els['messages'].innerHTML || '').indexOf('Save video') !== -1);
  check('received file shows the Saved mark', (els['messages'].innerHTML || '').indexOf('Saved to Ksri folder') !== -1);
  check('transfer toast confirms the save', els['toast'].textContent === 'File received — saved to Documents/Ksri');
  delete ctx.Capacitor;
  // Receiver declines a fresh offer: the prompt closes, Firestore told.
  ctx._incomingTransferCb([{ _id: 'tr_9', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'song.mp3', fileSize: 4096, fileType: 'audio/mp3', fileKind: 'audio', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer' } }]);
  await sleep(10);
  ctx.declineTransfer('tr_9');
  await sleep(10);
  check('decline signals Firestore', calls.some((c) => c[0] === 'declineTransfer' && c[1] === 'tr_9'));
  check('decline closes the prompt', els['modal']._cls.has('hidden'));
  // Sender side: the peer declines — a plain toast, transfer cleaned up.
  markPeerOnline();
  ctx.attachFile({ target: { files: [makeP2pFile('declined.pdf', 3000000, 'application/pdf')], value: 'x' } });
  await sleep(30);
  const senderDocCb2 = ctx._transferDocCb;
  senderDocCb2({ status: 'declined' });
  await sleep(10);
  check('peer declining tells the sender plainly', els['toast'].textContent === 'They declined the file.');
  check('declined transfer is cleaned up', !ctx.p2pTransfers['tr_2']);
  // Sender side: no answer in 60s — expired, plainly.
  ctx.KSRI_TRANSFER_OFFER_TIMEOUT_MS = 60;
  markPeerOnline();
  ctx.attachFile({ target: { files: [makeP2pFile('unanswered.pdf', 3000000, 'application/pdf')], value: 'x' } });
  await sleep(150);
  check('unanswered transfer expires', calls.some((c) => c[0] === 'endTransfer' && c[1] === 'tr_3' && c[2] === 'expired'));
  check('expiry tells the sender plainly', (els['toast'].textContent || '').indexOf('No answer') !== -1);
  delete ctx.KSRI_TRANSFER_OFFER_TIMEOUT_MS;
  // ---- Accept waits for the sender's offer ----
  // The sender writes the transfer doc first and attaches the offer
  // in a second write, so the invite can arrive offer-less. Accept
  // used to fall through to createAnswer on a fresh 'stable' peer
  // connection, which throws ("cannot create an answer in a state
  // other than have-remote-offer") — every big file (APK/ZIP) failed.
  ctx.KSRI_TRANSFER_OFFER_WAIT_MS = 50;
  // The shown invite refreshes when its snapshot updates: fire the
  // same transfer again, now carrying the offer, and Accept answers
  // at once from the refreshed doc.
  ctx._incomingTransferCb([{ _id: 'tr_refresh', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'refresh.apk', fileSize: 13000000, fileType: 'application/vnd.android.package-archive', fileKind: 'file', status: 'offered' }]);
  await sleep(10);
  ctx._incomingTransferCb([{ _id: 'tr_refresh', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'refresh.apk', fileSize: 13000000, fileType: 'application/vnd.android.package-archive', fileKind: 'file', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer-refresh' } }]);
  await sleep(10);
  ctx.acceptTransfer('tr_refresh');
  await sleep(20);
  check('refreshed invite answers at once from the new offer', calls.some((c) => c[0] === 'answerTransfer' && c[1] === 'tr_refresh' && c[2] === 'answer'));
  check('refreshed invite applies the refreshed offer', ctx.p2pTransfers['tr_refresh'] && ctx.p2pTransfers['tr_refresh'].pc.remoteDescription && ctx.p2pTransfers['tr_refresh'].pc.remoteDescription.sdp === 'fake-offer-refresh');
  ctx._transferDocCbs['tr_refresh']({ status: 'done' });
  await sleep(10);
  check('refreshed receiver transfer is cleaned up', !ctx.p2pTransfers['tr_refresh']);
  // Accept with no offer on the snapshot waits instead of answering.
  ctx._incomingTransferCb([{ _id: 'tr_wait_offer', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'late-offer.apk', fileSize: 13000000, fileType: 'application/vnd.android.package-archive', fileKind: 'file', status: 'offered' }]);
  await sleep(10);
  ctx.acceptTransfer('tr_wait_offer');
  await sleep(20);
  check('accept with no offer does not answer immediately', !calls.some((c) => c[0] === 'answerTransfer' && c[1] === 'tr_wait_offer'));
  check('accept with no offer keeps the transfer waiting', !!ctx.p2pTransfers['tr_wait_offer'] && !ctx.p2pTransfers['tr_wait_offer'].ended);
  // The offer lands on the live doc: the wait ends and it answers.
  ctx._transferDocCbs['tr_wait_offer']({ status: 'offered', offer: { type: 'offer', sdp: 'fake-offer-late' } });
  await sleep(20);
  check('accept answers once the late offer arrives', calls.some((c) => c[0] === 'answerTransfer' && c[1] === 'tr_wait_offer' && c[2] === 'answer'));
  check('late offer is applied as the remote description', ctx.p2pTransfers['tr_wait_offer'] && ctx.p2pTransfers['tr_wait_offer'].pc.remoteDescription && ctx.p2pTransfers['tr_wait_offer'].pc.remoteDescription.sdp === 'fake-offer-late');
  ctx._transferDocCbs['tr_wait_offer']({ status: 'done' });
  await sleep(10);
  check('late-offer receiver transfer is cleaned up', !ctx.p2pTransfers['tr_wait_offer']);
  // The offer never arrives: the wait times out plainly.
  ctx._incomingTransferCb([{ _id: 'tr_wait_timeout', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'never-offer.zip', fileSize: 9000000, fileType: 'application/zip', fileKind: 'file', status: 'offered' }]);
  await sleep(10);
  ctx.acceptTransfer('tr_wait_timeout');
  await sleep(120);
  check('offer wait times out plainly', (els['toast'].textContent || '').indexOf("The sender's offer never arrived") !== -1);
  check('offer wait timeout answers nothing', !calls.some((c) => c[0] === 'answerTransfer' && c[1] === 'tr_wait_timeout'));
  check('offer wait timeout cleans the transfer up', !ctx.p2pTransfers['tr_wait_timeout']);
  // The normal offer-present path still answers at once, no delay.
  ctx._incomingTransferCb([{ _id: 'tr_direct', from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'direct.apk', fileSize: 13000000, fileType: 'application/vnd.android.package-archive', fileKind: 'file', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer-direct' } }]);
  await sleep(10);
  ctx.acceptTransfer('tr_direct');
  await sleep(20);
  check('offer-present accept answers at once', calls.some((c) => c[0] === 'answerTransfer' && c[1] === 'tr_direct' && c[2] === 'answer'));
  ctx._transferDocCbs['tr_direct']({ status: 'done' });
  await sleep(10);
  check('direct receiver transfer is cleaned up', !ctx.p2pTransfers['tr_direct']);
  delete ctx.KSRI_TRANSFER_OFFER_WAIT_MS;
  // ---- Group P2P fan-out + resume ----
  // A big file in a real group starts one transfer per ONLINE
  // member, writes ONE message for the whole send, and names the
  // offline member plainly. Member uids are gp* so they can never
  // collide with the signed-in user.
  const me = ctx.myUid();
  ctx.state.chats.push({ id: 'g-real', name: 'Family', color: '#BC6C4A', real: true, isGroup: true, participants: [me, 'gp1', 'gp2', 'gp3'], messages: [], unread: 0 });
  ctx.realUserCache['gp1'] = { uid: 'gp1', displayName: 'Chandu', online: true, lastSeen: Date.now() };
  ctx.realUserCache['gp2'] = { uid: 'gp2', displayName: 'Reenuu', online: true, lastSeen: Date.now() };
  ctx.realUserCache['gp3'] = { uid: 'gp3', displayName: 'Asha', online: false, lastSeen: Date.now() - 999999 };
  ctx.openChat('g-real');
  // Opening the group now subscribes member profiles (scoping);
  // the fake listener fires immediately with a generic profile,
  // so re-seed the members' real presence after it has fired.
  ctx.realUserCache['gp1'] = { uid: 'gp1', displayName: 'Chandu', online: true, lastSeen: Date.now() };
  ctx.realUserCache['gp2'] = { uid: 'gp2', displayName: 'Reenuu', online: true, lastSeen: Date.now() };
  ctx.realUserCache['gp3'] = { uid: 'gp3', displayName: 'Asha', online: false, lastSeen: Date.now() - 999999 };
  // Fresh gate for this file: the 1:1 test already released its own.
  let releaseGroupSecond = null;
  function makeGroupFile(name, size, type) {
    return {
      name, size, type,
      slice: (s, e) => {
        if (s === 16384 && !releaseGroupSecond) {
          return { arrayBuffer: () => new Promise((r) => { releaseGroupSecond = () => r(new Uint8Array(e - s).buffer); }) };
        }
        return { arrayBuffer: () => Promise.resolve(new Uint8Array(e - s).buffer) };
      }
    };
  }
  const groupFile = makeGroupFile('group-video.mp4', 1000000, 'video/mp4');
  const groupMsgBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[4] === 'group-video.mp4').length;
  ctx.attachFile({ target: { files: [groupFile], value: 'x' } });
  ctx.sendMediaPreview();
  await sleep(30);
  check('group send names the offline member plainly', (els['toast'].textContent || '').indexOf('Asha is offline') !== -1 && (els['toast'].textContent || '').indexOf("they'll miss this file") !== -1);
  check('group send starts one transfer per online member', calls.filter((c) => c[0] === 'createTransfer' && c[2] === 'g-real').length === 2 && calls.some((c) => c[0] === 'createTransfer' && c[1] === 'gp1') && calls.some((c) => c[0] === 'createTransfer' && c[1] === 'gp2'));
  check('group send skips the offline member', !calls.some((c) => c[0] === 'createTransfer' && c[1] === 'gp3'));
  check('group send writes the message once', calls.filter((c) => c[0] === 'sendChatMessage' && c[4] === 'group-video.mp4').length === groupMsgBefore + 1);
  const gs = Object.values(ctx.p2pGroupSends).find((g) => g.chatId === 'g-real');
  check('group send tracks both online members', !!gs && gs.onlineCount === 2 && !!gs.members['gp1'] && !!gs.members['gp2'] && !gs.members['gp3']);
  check('group transfers carry the fan-out group id', calls.some((c) => c[0] === 'createTransfer' && c[1] === 'gp1' && c[4] === gs.groupId) && calls.some((c) => c[0] === 'createTransfer' && c[1] === 'gp2' && c[4] === gs.groupId));
  // The message echo arrives: one message tagged with the group id.
  const gChat = ctx.getChat('g-real');
  ctx._messagesCb([
    { _id: 'm-g1', senderId: ctx.myUid(), text: 'group-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'group-video.mp4', fileSize: 1000000, fileType: 'video/mp4', fileKind: 'video', p2pGroupId: gs.groupId, p2pStatus: 'sending' }
  ]);
  await sleep(10);
  const gMsg = gChat.messages.find((m) => m.p2pGroupId === gs.groupId);
  check('group message echo carries the group id', !!gMsg);
  // gp2 (Reenuu) declines: plain toast, gp1 unaffected.
  const gp2Tr = gs.members['gp2'].transferId;
  ctx._transferDocCbs[gp2Tr]({ status: 'declined' });
  await sleep(10);
  check('group member declining tells the sender plainly', els['toast'].textContent === 'Reenuu declined the file.');
  check('decline leaves the other member sending', !!ctx.p2pTransfers[gs.members['gp1'].transferId] && gs.members['gp1'].status === 'sending' && gs.members['gp2'].status === 'declined');
  // gp1 (Chandu) accepts: the answer applies, chunks flow to the gate.
  const gp1Tr = gs.members['gp1'].transferId;
  const senderTg = ctx.p2pTransfers[gp1Tr];
  ctx._transferDocCbs[gp1Tr]({ status: 'accepted', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  check('group sender applies the member answer', senderTg.pc.remoteDescription && senderTg.pc.remoteDescription.type === 'answer');
  senderTg.dc.readyState = 'open';
  senderTg.dc.onopen();
  await sleep(30);
  check('group progress shows per-member count + overall %', !!gMsg && gMsg.pendingUpload === true && gMsg.uploadPct === 2 && gMsg.p2pGroupLabel === 'Sending to 0 of 2… ' && (els['messages'].innerHTML || '').indexOf('Sending to 0 of 2…') !== -1);
  // Let it finish: the accepting member completes, the bubble closes.
  releaseGroupSecond();
  await sleep(150);
  check('group transfer marked done for the accepting member', calls.some((c) => c[0] === 'endTransfer' && c[1] === gp1Tr && c[2] === 'done'));
  check('group send closes the bubble when all members are terminal', gMsg.pendingUpload === false && gMsg.uploadPct === 100);
  check('group send says plainly how many got it', els['toast'].textContent === 'File sent to 1 of 2');

  // ---- Resume: a transfer that breaks mid-way ----
  // A 3 MB video to the 1:1 peer stalls at the 1,507,328-byte gate
  // (~50%); both sides drop, the receiver keeps the partial, and a
  // re-send of the same file resumes from the reported offset and
  // lands whole.
  ctx.openChat('dm_u1_u2');
  markPeerOnline();
  const RESUME_GATE = 92 * 16384; // 1507328
  let releaseResumeGate = null;
  const slicedRanges = [];
  function makeResumeFile(name, size, type) {
    return {
      name, size, type,
      slice: (s, e) => {
        slicedRanges.push([s, e]);
        if (s === RESUME_GATE && !releaseResumeGate) {
          return { arrayBuffer: () => new Promise((r) => { releaseResumeGate = () => r(new Uint8Array(e - s).buffer); }) };
        }
        return { arrayBuffer: () => Promise.resolve(new Uint8Array(e - s).buffer) };
      }
    };
  }
  const resumeFile = makeResumeFile('resume-video.mp4', 3000000, 'video/mp4');
  const trBeforeResume = calls.filter((c) => c[0] === 'createTransfer').length;
  ctx.attachFile({ target: { files: [resumeFile], value: 'x' } });
  ctx.sendMediaPreview();
  await sleep(30);
  const resumeTr1 = 'tr_' + (trBeforeResume + 1);
  check('resume send starts a fresh transfer', calls.some((c) => c[0] === 'createTransfer' && c[1] === p2pPeerUid && c[2] === 'dm_u1_u2' && c[3] === 'resume-video.mp4'));
  const senderR1 = ctx.p2pTransfers[resumeTr1];
  const senderDocCbR1 = ctx._transferDocCbs[resumeTr1];
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-p2p1', senderId: ctx.myUid(), text: 'big-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'big-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: 'tr_1', p2pStatus: 'sending' },
    { _id: 'm-res1', senderId: ctx.myUid(), text: 'resume-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'resume-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: resumeTr1, p2pStatus: 'sending' }
  ]);
  await sleep(10);
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { Filesystem: { writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///x' }); } } } };
  ctx._incomingTransferCb([{ _id: resumeTr1, from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'resume-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer' } }]);
  await sleep(10);
  ctx.acceptTransfer(resumeTr1);
  await sleep(20);
  const receiverR1 = ctx.p2pTransfers[resumeTr1];
  senderDocCbR1({ status: 'accepted', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  const recvDcR1 = new FakeDC('ksri-file');
  senderR1.dc.peer = recvDcR1; recvDcR1.peer = senderR1.dc;
  receiverR1.pc.ondatachannel({ channel: recvDcR1 });
  senderR1.dc.readyState = 'open';
  senderR1.dc.onopen();
  await sleep(50);
  check('transfer stalls at ~50% with the gate held', receiverR1.received === RESUME_GATE && senderR1.sentBytes === RESUME_GATE);
  // The connection breaks on both sides: the receiver keeps the partial.
  senderR1.dc.close();
  recvDcR1.close();
  await sleep(20);
  const partialKey = p2pPeerUid + '\nresume-video.mp4\n3000000';
  check('broken transfer stashes the partial for this session', !!ctx.p2pPartialReceives[partialKey] && ctx.p2pPartialReceives[partialKey].receivedBytes === RESUME_GATE);
  // Re-send the same file: the receiver reports the offset, the
  // sender seeks there, and the file lands whole.
  const slicesBeforeResend = slicedRanges.length;
  ctx.attachFile({ target: { files: [resumeFile], value: 'x' } });
  ctx.sendMediaPreview();
  await sleep(30);
  const resumeTr2 = 'tr_' + (trBeforeResume + 2);
  check('re-send starts a second fresh transfer', calls.some((c) => c[0] === 'createTransfer' && c[1] === p2pPeerUid && c[2] === 'dm_u1_u2' && c[3] === 'resume-video.mp4'));
  const senderR2 = ctx.p2pTransfers[resumeTr2];
  const senderDocCbR2 = ctx._transferDocCbs[resumeTr2];
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-p2p1', senderId: ctx.myUid(), text: 'big-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'big-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: 'tr_1', p2pStatus: 'sending' },
    { _id: 'm-res1', senderId: ctx.myUid(), text: 'resume-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'resume-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: resumeTr1, p2pStatus: 'sending' },
    { _id: 'm-res2', senderId: ctx.myUid(), text: 'resume-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'resume-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: resumeTr2, p2pStatus: 'sending' }
  ]);
  await sleep(10);
  ctx._incomingTransferCb([{ _id: resumeTr2, from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'resume-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer' } }]);
  await sleep(10);
  check('re-send prompt says it resumes from ~50%', (els['modal-card'].innerHTML || '').indexOf('resumes from 50%') !== -1);
  ctx.acceptTransfer(resumeTr2);
  await sleep(20);
  check('re-send answer reports the bytes already held', calls.some((c) => c[0] === 'answerTransfer' && c[1] === resumeTr2 && c[3] === RESUME_GATE));
  const receiverR2 = ctx.p2pTransfers[resumeTr2];
  check('receiver resumes with the stashed chunks', receiverR2.received === RESUME_GATE && receiverR2.chunks.length === 92);
  check('partial leaves the stash once adopted', !ctx.p2pPartialReceives[partialKey]);
  senderDocCbR2({ status: 'accepted', answer: { type: 'answer', sdp: 'fake-answer' }, resumeFrom: RESUME_GATE });
  await sleep(10);
  check('sender seeks to the reported offset', senderR2.sentBytes === RESUME_GATE);
  const recvDcR2 = new FakeDC('ksri-file');
  senderR2.dc.peer = recvDcR2; recvDcR2.peer = senderR2.dc;
  receiverR2.pc.ondatachannel({ channel: recvDcR2 });
  senderR2.dc.readyState = 'open';
  senderR2.dc.onopen();
  await sleep(150);
  check('resumed header carries the offset', JSON.parse(senderR2.dc.sent[0]).resumeFrom === RESUME_GATE);
  check('sender re-slices from the offset, never from zero', slicedRanges.slice(slicesBeforeResend).length > 0 && slicedRanges.slice(slicesBeforeResend)[0][0] === RESUME_GATE);
  check('resumed receiver got every byte', receiverR2.received === 3000000);
  check('resumed file is whole (all chunks add up)', receiverR2.chunks.reduce((n, b) => n + (b.byteLength || 0), 0) === 3000000);
  check('resumed transfer marked done', calls.some((c) => c[0] === 'endTransfer' && c[1] === resumeTr2 && c[2] === 'done'));
  check('resumed file saved to Documents/Ksri', calls.some((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/resume-video.mp4' && c[2] === 'DOCUMENTS'));
  check('resumed file plays whole in the chat', (els['messages'].innerHTML || '').indexOf('blob:fake-3000000') !== -1);
  delete ctx.Capacitor;
  ctx.currentChatId = 'dm_u1_u2';
  ctx.currentChatId = 'dm_u1_u2';

  // ---- View-once photos and videos ----
  const voChat = ctx.getChat('dm_u1_u2');
  ctx.openChat('dm_u1_u2');
  await sleep(10);
  // The signed-in user changed mid-harness (group-call section signs
  // in as u2), so the DM's stored otherUid now equals myUid() — the
  // true peer for an INCOMING message is the other participant.
  const voPeerUid = ctx.myUid() === 'u1' ? 'u2' : 'u1';
  const voToggleEl = () => ctx.document.getElementById('viewonce-toggle');
  // (1) SEND a view-once photo: preview -> toggle on -> Send.
  ctx.attachPhoto({ target: { files: [{ _dataUrl: 'data:image/jpeg;base64,' + 'B'.repeat(100) }], value: 'x' } });
  check('view-once photo preview shows the toggle', (els['modal-card'].innerHTML || '').indexOf('Send photo?') !== -1 && (els['modal-card'].innerHTML || '').indexOf('viewonce-toggle') !== -1);
  check('view-once toggle starts off', !voToggleEl()._cls.has('on'));
  ctx.toggleMediaPreviewViewOnce();
  check('view-once toggle flips on', voToggleEl()._cls.has('on'));
  const voPhotoBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').length;
  ctx.sendMediaPreview();
  await sleep(10);
  const voPhotoCall = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').pop();
  check('view-once photo sent as image message', calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').length === voPhotoBefore + 1);
  check('view-once photo carries the flag + unopened state', !!voPhotoCall && !!voPhotoCall[7] && voPhotoCall[7].viewOnce === true && voPhotoCall[7].viewOnceState === 'unopened');
  check('view-once photo toast says so', els['toast'].textContent === 'View-once photo sent');
  // Toggle off by default: a plain photo sends without the flag.
  ctx.attachPhoto({ target: { files: [{ _dataUrl: 'data:image/jpeg;base64,' + 'C'.repeat(100) }], value: 'x' } });
  ctx.sendMediaPreview();
  await sleep(10);
  const plainPhotoCall = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').pop();
  check('plain photo sends without the view-once flag', !!plainPhotoCall && !!plainPhotoCall[7] && !plainPhotoCall[7].viewOnce);
  // (2) RECEIVE a view-once photo: placeholder, no thumbnail, no save.
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-vo1', senderId: voPeerUid, text: 'Photo', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'image', dataUrl: 'data:image/jpeg;base64,AAAA', viewOnce: true, viewOnceState: 'unopened' }
  ]);
  await sleep(10);
  check('unopened view-once photo renders a tap placeholder, no thumbnail', (els['messages'].innerHTML || '').indexOf('Tap to view once') !== -1 && (els['messages'].innerHTML || '').indexOf('<img') === -1);
  check('view-once photo has no Save button', (els['messages'].innerHTML || '').indexOf('Save photo') === -1);
  const voMsg = voChat.messages.find((m) => m.id === 'm-vo1');
  check('listener maps the view-once fields', !!voMsg && voMsg.viewOnce === true && voMsg.viewOnceState === 'unopened');
  check('view-once is not an auto-save attachment', ctx.attachmentOf(voMsg) === false);
  ctx.openMessageMenu('m-vo1');
  check('message menu hides Save for view-once', (els['modal-card'].innerHTML || '').indexOf('Save photo') === -1);
  ctx.closeModal();
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { Filesystem: { writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///documents/' + o.path }); } } } };
  const voSaveBefore = calls.filter((c) => c[0] === 'fsWriteFile').length;
  ctx.autoSaveNewAttachments(voChat);
  await sleep(20);
  check('auto-save skips view-once media', calls.filter((c) => c[0] === 'fsWriteFile').length === voSaveBefore);
  // save() strips the media from localStorage; the in-memory copy keeps it.
  ctx.starMessage('m-vo1');
  await sleep(10);
  const stored = JSON.parse(store['ksri_v1'] || '{}');
  const storedChat = (stored.chats || []).find((c) => c.id === 'dm_u1_u2');
  const storedVo = storedChat && (storedChat.messages || []).find((m) => m.id === 'm-vo1');
  check('localStorage copy has no view-once media', !!storedVo && !('dataUrl' in storedVo) && storedVo.viewOnce === true);
  check('in-memory copy keeps the media for the viewer', !!voChat.messages.find((m) => m.id === 'm-vo1' && m.dataUrl));
  delete ctx.Capacitor;
  // (3) VIEW it once: full-screen viewer, spent on close.
  ctx.openViewOnce('m-vo1');
  check('viewer opens full-screen with the photo', els['modal']._cls.has('modal-viewonce') && (els['modal-card'].innerHTML || '').indexOf('data:image/jpeg;base64,AAAA') !== -1 && (els['modal-card'].innerHTML || '').indexOf('<img') !== -1);
  ctx.closeModal();
  await sleep(10);
  check('closing the viewer marks it viewed in Firestore', calls.some((c) => c[0] === 'markViewOnceViewed' && c[1] === 'dm_u1_u2' && c[2] === 'm-vo1'));
  const voViewed = voChat.messages.find((m) => m.id === 'm-vo1');
  check('viewed message drops its media locally', !!voViewed && voViewed.viewOnceState === 'viewed' && !voViewed.dataUrl);
  ctx.renderMessages();
  check('viewed message shows "Viewed once", no media', (els['messages'].innerHTML || '').indexOf('Viewed once') !== -1 && (els['messages'].innerHTML || '').indexOf('<img') === -1 && (els['messages'].innerHTML || '').indexOf('Tap to view once') === -1);
  // The other phone's copy flips when the live listener delivers the viewed doc.
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-vo1', senderId: voPeerUid, text: 'Photo', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'image', viewOnce: true, viewOnceState: 'viewed' }
  ]);
  await sleep(10);
  check('listener echo flips the copy to "Viewed once"', (els['messages'].innerHTML || '').indexOf('Viewed once') !== -1);
  ctx.openViewOnce('m-vo1');
  check('viewed message does not reopen', !els['modal']._cls.has('modal-viewonce'));
  // (4) View-once VIDEO via P2P when the peer is online.
  markPeerOnline();
  ctx.attachFile({ target: { files: [makeP2pFile('vo-video.mp4', 3000000, 'video/mp4')], value: 'x' } });
  check('view-once video preview opens', (els['modal-card'].innerHTML || '').indexOf('Send video?') !== -1);
  ctx.toggleMediaPreviewViewOnce();
  ctx.sendMediaPreview();
  await sleep(30);
  const voTrCall = calls.filter((c) => c[0] === 'createTransfer').pop();
  check('view-once video starts a direct transfer', !!voTrCall && !!voTrCall[5] && voTrCall[5].viewOnce === true);
  const voTrIds = Object.keys(ctx.p2pTransfers);
  check('view-once video transfer is tracked', voTrIds.length === 1);
  const voTrId = voTrIds[0];
  const voVideoCall = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'video').pop();
  check('view-once video message carries the flag + transfer id', !!voVideoCall && !!voVideoCall[7] && voVideoCall[7].viewOnce === true && voVideoCall[7].viewOnceState === 'unopened' && !!voVideoCall[7].p2pTransferId);
  const voSenderT = ctx.p2pTransfers[voTrId];
  const voSenderDocCb = ctx._transferDocCb;
  check('view-once sender holds a peer connection with a data channel', !!voSenderT && !!voSenderT.pc && !!voSenderT.dc && voSenderT.dc.label === 'ksri-file');
  // Message echo: while it is still sending, the sender sees the
  // view-once progress, not a player.
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-vovideo', senderId: ctx.myUid(), text: 'vo-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'video', fileName: 'vo-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: voTrId, p2pStatus: 'sending', viewOnce: true, viewOnceState: 'unopened' }
  ]);
  await sleep(10);
  check('sender sees view-once video progress while sending, no player', (els['messages'].innerHTML || '').indexOf('View-once video') !== -1 && (els['messages'].innerHTML || '').indexOf('Uploading…') !== -1 && (els['messages'].innerHTML || '').indexOf('<video') === -1);
  // Receiver: the prompt says view-once and promises no save.
  ctx.startIncomingTransferListener();
  ctx._incomingTransferCb([{ _id: voTrId, from: p2pPeerUid, to: ctx.myUid(), chatId: 'dm_u1_u2', fileName: 'vo-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', status: 'offered', offer: { type: 'offer', sdp: 'fake-offer' }, viewOnce: true }]);
  await sleep(10);
  check('view-once transfer prompt says view-once, no Documents/Ksri promise', (els['modal-card'].innerHTML || '').indexOf('view-once video') !== -1 && (els['modal-card'].innerHTML || '').indexOf('Documents/Ksri') === -1);
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { Filesystem: { writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///documents/' + o.path }); } } } };
  ctx.acceptTransfer(voTrId);
  await sleep(20);
  const voReceiverT = ctx.p2pTransfers[voTrId];
  check('view-once receiver holds its own peer connection', !!voReceiverT && voReceiverT.role === 'receiver' && !!voReceiverT.pc);
  voSenderDocCb({ status: 'accepted', answer: { type: 'answer', sdp: 'fake-answer' } });
  await sleep(10);
  const voRecvDc = new FakeDC('ksri-file');
  voSenderT.dc.peer = voRecvDc; voRecvDc.peer = voSenderT.dc;
  voReceiverT.pc.ondatachannel({ channel: voRecvDc });
  voSenderT.dc.bufferedAmount = 0;
  voSenderT.dc.readyState = 'open';
  voSenderT.dc.onopen();
  await sleep(150);
  check('view-once receiver got every byte', voReceiverT.received === 3000000);
  check('view-once video was never written to Documents/Ksri', !calls.some((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/vo-video.mp4'));
  check('view-once transfer marked done', calls.some((c) => c[0] === 'endTransfer' && c[1] === voTrId && c[2] === 'done'));
  // Once the send finished, the sender's copy is "View-once video — sent".
  ctx.renderMessages();
  check('sender sees "View-once video — sent" after the send', (els['messages'].innerHTML || '').indexOf('View-once video — sent') !== -1 && (els['messages'].innerHTML || '').indexOf('<video') === -1);
  delete ctx.Capacitor;
  // Receiver's copy: same message id, now from the peer — the
  // placeholder appears and the blob plays once in the viewer.
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-vovideo', senderId: voPeerUid, text: 'vo-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'video', fileName: 'vo-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: voTrId, p2pStatus: 'delivered', viewOnce: true, viewOnceState: 'unopened' }
  ]);
  await sleep(10);
  check('received view-once video shows the tap placeholder, no player', (els['messages'].innerHTML || '').indexOf('Tap to view once') !== -1 && (els['messages'].innerHTML || '').indexOf('<video') === -1);
  ctx.openViewOnce('m-vovideo');
  check('view-once video plays once from the received blob', (els['modal-card'].innerHTML || '').indexOf('<video') !== -1 && (els['modal-card'].innerHTML || '').indexOf('blob:fake-3000000') !== -1);
  const revokeBefore = calls.filter((c) => c[0] === 'revokeObjectURL' && c[1] === 'blob:fake-3000000').length;
  ctx.closeModal();
  await sleep(10);
  check('closing the viewer revokes the blob URL', calls.filter((c) => c[0] === 'revokeObjectURL' && c[1] === 'blob:fake-3000000').length === revokeBefore + 1);
  check('closing the viewer marks the video viewed', calls.some((c) => c[0] === 'markViewOnceViewed' && c[1] === 'dm_u1_u2' && c[2] === 'm-vovideo'));
  check('viewed video shows "Viewed once"', (els['messages'].innerHTML || '').indexOf('Viewed once') !== -1);
  // (5) View-once video to an offline peer is refused plainly.
  ctx.realUserCache[p2pPeerUid] = { uid: p2pPeerUid, displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user', online: false, lastSeen: Date.now() - 600000 };
  const trOffBefore = calls.filter((c) => c[0] === 'createTransfer').length;
  ctx.attachFile({ target: { files: [makeP2pFile('vo-offline.mp4', 3000000, 'video/mp4')], value: 'x' } });
  ctx.toggleMediaPreviewViewOnce();
  ctx.sendMediaPreview();
  await sleep(10);
  check('offline peer: view-once video refused plainly', (els['toast'].textContent || '').indexOf('View-once video needs them online right now.') !== -1);
  check('offline peer: view-once video starts no transfer', calls.filter((c) => c[0] === 'createTransfer').length === trOffBefore);
  // (6) View-once in a group is refused plainly.
  ctx.currentChatId = 'g-real';
  const grpSendBefore = calls.filter((c) => c[0] === 'sendChatMessage').length;
  ctx.attachPhoto({ target: { files: [{ _dataUrl: 'data:image/jpeg;base64,' + 'D'.repeat(100) }], value: 'x' } });
  ctx.toggleMediaPreviewViewOnce();
  ctx.sendMediaPreview();
  await sleep(10);
  check('group view-once refused plainly', (els['toast'].textContent || '').indexOf('View-once photos and videos work in 1:1 chats for now.') !== -1);
  check('group view-once sends nothing', calls.filter((c) => c[0] === 'sendChatMessage').length === grpSendBefore);
  ctx.sendPhoto(ctx.getChat('g-real'), 'data:image/jpeg;base64,AAAA', true);
  await sleep(10);
  check('sendPhoto refuses view-once in a group', calls.filter((c) => c[0] === 'sendChatMessage').length === grpSendBefore);
  ctx.closeModal();
  ctx.currentChatId = 'dm_u1_u2';

  // ---- Live location sharing ----
  // Fake Geolocation plugin (native path — the one the installed app
  // uses): permission granted, fixed position; watchPosition holds
  // the callback so the test can drive movement. The navigator fake
  // below stays for the web-fallback checks.
  let geoWatchCb = null;
  const fakeGeo = {
    checkPermissions: () => Promise.resolve({ location: 'granted', coarseLocation: 'granted' }),
    requestPermissions: () => Promise.resolve({ location: 'granted', coarseLocation: 'granted' }),
    getCurrentPosition: () => Promise.resolve({ coords: { latitude: 17.385, longitude: 78.4867, accuracy: 12 }, timestamp: Date.now() }),
    watchPosition: (opts, cb) => { geoWatchCb = cb; return Promise.resolve('watch-1'); },
    clearWatch: (opts) => { calls.push(['clearWatch', opts && opts.id]); return Promise.resolve(); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { Geolocation: fakeGeo } };
  let watchCb = null;
  ctx.navigator.geolocation = {
    getCurrentPosition: (ok, err) => { ok({ coords: { latitude: 17.385, longitude: 78.4867, accuracy: 12 } }); },
    watchPosition: (ok, err) => { watchCb = ok; return 7; },
    clearWatch: (id) => { calls.push(['clearWatch', id]); }
  };
  ctx.openChat('dm_u1_u2');
  ctx.openChatMenuFor('dm_u1_u2');
  check('chat menu offers Share live location', (els['modal-card'].innerHTML || '').indexOf('Share live location') !== -1);
  ctx.closeModal();
  ctx.openLiveLocationPicker('dm_u1_u2');
  check('location picker offers 15 min / 1 hr / 8 hrs', ['15 minutes', '1 hour', '8 hours'].every((d) => (els['modal-card'].innerHTML || '').indexOf(d) !== -1));
  ctx.closeModal();
  ctx.requestLiveLocation('dm_u1_u2', 15 * 60000);
  await sleep(10);
  check('start sharing writes the live location doc', calls.some((c) => c[0] === 'startLiveLocation' && c[1] === 'dm_u1_u2' && c[2] === 17.385 && c[3] === 78.4867 && c[4] === 15 * 60000));
  check('start sharing sends a live-location message', calls.some((c) => c[0] === 'sendChatMessage' && c[1] === 'dm_u1_u2' && c[3] === 'live-location'));
  check('sharing is active until the picked time', !!ctx.liveLocationActive && ctx.liveLocationActive.chatId === 'dm_u1_u2' && ctx.liveLocationActive.expiresAt > Date.now());
  check('start toasts the duration', (els['toast'].textContent || '').indexOf('Sharing live location for 15 minutes') !== -1);
  // Receiver side: the message echo + the live position arrive.
  ctx._messagesCb([
    { _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' },
    { _id: 'm-loc1', senderId: ctx.myUid(), text: '📍 Live location', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'live-location', liveLocationUid: ctx.myUid(), liveLocationUntil: ctx.liveLocationActive.expiresAt }
  ]);
  await sleep(10);
  ctx._liveLocCb([{ _id: 'dm_u1_u2_' + ctx.myUid(), chatId: 'dm_u1_u2', userId: ctx.myUid(), lat: 17.385, lng: 78.4867, accuracy: 12, expiresAt: ctx.liveLocationActive.expiresAt }]);
  await sleep(10);
  check('receiver bubble renders the live map', (els['messages'].innerHTML || '').indexOf('live-loc-map') !== -1 && (els['messages'].innerHTML || '').indexOf('staticmap.openstreetmap.de') !== -1);
  check('receiver bubble shows Live until', (els['messages'].innerHTML || '').indexOf('Live until') !== -1);
  check('sender bubble has a Stop button', (els['messages'].innerHTML || '').indexOf('Stop sharing') !== -1);
  check('map tap opens OpenStreetMap externally', (els['messages'].innerHTML || '').indexOf('openstreetmap.org') !== -1 && (els['messages'].innerHTML || '').indexOf('openExternalLink') !== -1);
  // Movement: a small move inside 10 s writes nothing; a 25 m+ move writes.
  const locUpdatesBefore = calls.filter((c) => c[0] === 'updateLiveLocation').length;
  geoWatchCb({ coords: { latitude: 17.3851, longitude: 78.4867, accuracy: 12 } });
  await sleep(10);
  check('tiny move inside the throttle writes nothing', calls.filter((c) => c[0] === 'updateLiveLocation').length === locUpdatesBefore);
  geoWatchCb({ coords: { latitude: 17.388, longitude: 78.4867, accuracy: 12 } });
  await sleep(10);
  check('significant move updates the location doc', calls.some((c) => c[0] === 'updateLiveLocation' && c[1] === 'dm_u1_u2' && c[2] === 17.388));
  // Stop: watch cleared via the plugin, doc deleted, bubble ends.
  ctx.stopLiveLocation();
  await sleep(10);
  check('stop clears the position watch', calls.some((c) => c[0] === 'clearWatch' && c[1] === 'watch-1'));
  check('stop deletes the live location doc', calls.some((c) => c[0] === 'stopLiveLocation' && c[1] === 'dm_u1_u2'));
  check('stop ends the share', !ctx.liveLocationActive);
  ctx._liveLocCb([]);
  await sleep(10);
  check('ended share renders Live location ended', (els['messages'].innerHTML || '').indexOf('Live location ended') !== -1);
  // Expiry: a 60 ms share ends itself.
  ctx.requestLiveLocation('dm_u1_u2', 60);
  await sleep(150);
  check('expiry deletes the live location doc', calls.filter((c) => c[0] === 'stopLiveLocation' && c[1] === 'dm_u1_u2').length >= 2);
  check('expiry ends the share', !ctx.liveLocationActive);
  check('expiry tells the sender plainly', (els['toast'].textContent || '').indexOf('Live location sharing ended') !== -1);
  // Permission denied (plugin path): exact guidance, no silent failure, no share.
  const startsBeforeDeny = calls.filter((c) => c[0] === 'startLiveLocation').length;
  fakeGeo.checkPermissions = () => Promise.resolve({ location: 'denied', coarseLocation: 'denied' });
  fakeGeo.requestPermissions = () => Promise.resolve({ location: 'denied', coarseLocation: 'denied' });
  ctx.requestLiveLocation('dm_u1_u2', 15 * 60000);
  await sleep(10);
  check('denied permission toasts the exact fix', (els['toast'].textContent || '').indexOf('Location permission is off') !== -1 && (els['toast'].textContent || '').indexOf('Settings') !== -1);
  check('denied permission starts no share', !ctx.liveLocationActive && calls.filter((c) => c[0] === 'startLiveLocation').length === startsBeforeDeny);
  fakeGeo.checkPermissions = () => Promise.resolve({ location: 'granted', coarseLocation: 'granted' });
  fakeGeo.requestPermissions = () => Promise.resolve({ location: 'granted', coarseLocation: 'granted' });
  // Web fallback: with no plugin the navigator path still shares.
  delete ctx.Capacitor.Plugins.Geolocation;
  const startsBeforeFallback = calls.filter((c) => c[0] === 'startLiveLocation').length;
  ctx.requestLiveLocation('dm_u1_u2', 15 * 60000);
  await sleep(10);
  check('no plugin falls back to navigator geolocation', calls.filter((c) => c[0] === 'startLiveLocation').length === startsBeforeFallback + 1 && !!ctx.liveLocationActive);
  check('fallback watch uses the navigator watch id', ctx.liveLocationActive.watchId === 7);
  ctx.stopLiveLocation();
  await sleep(10);
  check('fallback stop clears the navigator watch', calls.some((c) => c[0] === 'clearWatch' && c[1] === 7));
  ctx.Capacitor.Plugins.Geolocation = fakeGeo;

  // ---- APP LOCK (PIN + fingerprint) ----
  // Setup flow: a PIN must be set and confirmed before the lock turns on.
  ctx.state.settings.appLockPin = null;
  ctx.state.settings.appLockEnabled = false;
  ctx.state.settings.appLockBiometric = false;
  ctx.openAppLockSetup();
  ctx.document.getElementById('app-lock-new-pin').value = '1234';
  ctx.document.getElementById('app-lock-confirm-pin').value = '4321';
  ctx.saveAppLockPin();
  check('app lock: mismatched PINs do not set the lock', ctx.state.settings.appLockPin === null);
  ctx.document.getElementById('app-lock-confirm-pin').value = '1234';
  ctx.saveAppLockPin();
  check('app lock: matching PINs turn the lock on', ctx.state.settings.appLockEnabled === true && ctx.state.settings.appLockPin === '1234');
  check('app lock: setting a PIN locks immediately', !els['app-lock']._cls.has('hidden'));
  ctx.document.getElementById('app-lock-pin').value = '1234'; ctx.checkAppLockPin();
  check('app lock: correct PIN unlocks after setup', els['app-lock']._cls.has('hidden') && ctx.appLockUnlocked === true);

  // Lock overlay renders on boot (enterApp) when enabled.
  ctx.appLockUnlocked = false;
  ctx.enterApp();
  check('app lock: overlay renders on boot when enabled', !els['app-lock']._cls.has('hidden'));
  check('app lock: overlay hides content behind it', (els['app-lock'].innerHTML || '').indexOf('Ksri is locked') !== -1);
  // Wrong PIN stays locked; correct PIN enters the app.
  ctx.document.getElementById('app-lock-pin').value = '0000'; ctx.checkAppLockPin();
  check('app lock: wrong PIN stays locked', !els['app-lock']._cls.has('hidden') && ctx.appLockUnlocked === false);
  check('app lock: wrong PIN shows an inline error', (ctx.document.getElementById('app-lock-error').textContent || '').indexOf('Wrong PIN') !== -1);
  ctx.document.getElementById('app-lock-pin').value = '1234'; ctx.checkAppLockPin();
  check('app lock: correct PIN enters the app', els['app-lock']._cls.has('hidden') && ctx.appLockUnlocked === true);

  // Background return: after the grace period it re-locks, inside it it stays unlocked.
  ctx.KSRI_APP_LOCK_GRACE_MS = 50;
  ctx.appLockWentBackground();
  await sleep(80);
  ctx.appLockCameForeground();
  check('app lock: background return after grace re-locks', !els['app-lock']._cls.has('hidden') && ctx.appLockUnlocked === false);
  ctx.document.getElementById('app-lock-pin').value = '1234'; ctx.checkAppLockPin();
  ctx.KSRI_APP_LOCK_GRACE_MS = 5000;
  ctx.appLockWentBackground();
  ctx.appLockCameForeground();
  check('app lock: background return inside grace stays unlocked', els['app-lock']._cls.has('hidden') && ctx.appLockUnlocked === true);
  delete ctx.KSRI_APP_LOCK_GRACE_MS;

  // Toggle off disables the lock; toggle on with a PIN re-enables and re-locks.
  ctx.toggleAppLock();
  check('app lock: toggle off disables the lock', ctx.appLockEnabled() === false);
  ctx.appLockUnlocked = false; ctx.enterApp();
  check('app lock: toggle off shows no lock on entering', els['app-lock']._cls.has('hidden'));
  ctx.toggleAppLock();
  check('app lock: toggle on with a PIN re-enables the lock', ctx.appLockEnabled() === true);
  check('app lock: toggle on locks immediately', !els['app-lock']._cls.has('hidden'));
  ctx.document.getElementById('app-lock-pin').value = '1234'; ctx.checkAppLockPin();

  // Fingerprint: PIN is required before biometrics can be switched on.
  ctx.state.settings.appLockPin = null;
  ctx.state.settings.appLockBiometric = false;
  ctx.toggleAppLockBiometric();
  check('app lock: biometrics refuse without a PIN', (els['toast'].textContent || '').indexOf('Set an App Lock PIN first') !== -1 && ctx.state.settings.appLockBiometric === false);
  // Stub the free native plugin (same getCapacitorPlugin seam as the
  // other plugins): enabling proves the sensor once, and the lock
  // screen then offers it.
  ctx.state.settings.appLockPin = '1234';
  ctx.Capacitor = ctx.Capacitor || {};
  ctx.Capacitor.Plugins = Object.assign({}, ctx.Capacitor.Plugins, {
    NativeBiometric: {
      isAvailable: () => Promise.resolve({ isAvailable: true }),
      verifyIdentity: () => { calls.push(['verifyIdentity']); return Promise.resolve(); }
    }
  });
  ctx.toggleAppLockBiometric();
  await sleep(30);
  check('app lock: fingerprint enables after a sensor check', ctx.state.settings.appLockBiometric === true);
  check('app lock: enabling fingerprint proves the sensor once', calls.some((c) => c[0] === 'verifyIdentity'));
  const bioCallsBefore = calls.filter((c) => c[0] === 'verifyIdentity').length;
  ctx.lockAppNow();
  await sleep(30);
  check('app lock: lock screen offers the fingerprint once', calls.filter((c) => c[0] === 'verifyIdentity').length === bioCallsBefore + 1);
  check('app lock: fingerprint unlock opens the app', els['app-lock']._cls.has('hidden') && ctx.appLockUnlocked === true);
  // No biometrics enrolled: the switch refuses and the PIN stays the way in.
  ctx.toggleAppLockBiometric();
  check('app lock: fingerprint toggle off', ctx.state.settings.appLockBiometric === false);
  ctx.Capacitor.Plugins.NativeBiometric.isAvailable = () => Promise.resolve({ isAvailable: false });
  ctx.toggleAppLockBiometric();
  await sleep(30);
  check('app lock: fingerprint refuses when none is enrolled', ctx.state.settings.appLockBiometric === false && (els['toast'].textContent || '').indexOf('not set up') !== -1);

  // Forgot PIN signs out cleanly and clears the lock, so a fresh
  // sign-in starts unlocked.
  ctx.state.settings.appLockPin = '1234';
  ctx.state.settings.appLockEnabled = true;
  ctx.appLockUnlocked = false;
  ctx.showAppLock();
  check('app lock: forgot-PIN path starts from the lock screen', !els['app-lock']._cls.has('hidden'));
  ctx.forgotAppLockPin();
  check('app lock: forgot PIN asks for confirmation', !els['modal']._cls.has('hidden'));
  ctx.ksriConfirmYes();
  check('app lock: forgot PIN signs out of Firebase', calls.some((c) => c[0] === 'signOut'));
  check('app lock: forgot PIN clears the lock settings', ctx.state.settings.appLockEnabled === false && ctx.state.settings.appLockPin === null);
  check('app lock: forgot PIN hides the lock overlay', els['app-lock']._cls.has('hidden'));
  check('app lock: forgot PIN shows the sign-in screen', !els['auth-screen']._cls.has('hidden'));

  // ---- Translation is dictionary-only ----
  // The on-device translation models were removed with on-device AI:
  // the picker lists the same languages, but every translation comes
  // from the built-in dictionary and no pair is marked on-device.
  ctx.currentChatId = 'dm_u1_u2';
  const trChat = ctx.getChat('dm_u1_u2');
  trChat.messages.push({ id: 'm-tr1', from: 'u2', text: 'hello', time: Date.now(), ticks: 1 });
  trChat.messages.push({ id: 'm-tr2', from: 'u2', text: 'good morning', time: Date.now(), ticks: 1 });
  trChat.messages.push({ id: 'm-tr3', from: 'u2', text: 'नमस्ते', time: Date.now(), ticks: 1 });
  // Picker: English source offers hi/te/es, none marked on-device.
  ctx.translateMessage('m-tr1');
  check('translate picker lists hi/te/es with no on-device markers', (els['modal-card'].innerHTML || '').indexOf("doTranslate('m-tr1','hi')") !== -1 && (els['modal-card'].innerHTML || '').indexOf("doTranslate('m-tr1','te')") !== -1 && (els['modal-card'].innerHTML || '').indexOf("doTranslate('m-tr1','es')") !== -1 && (els['modal-card'].innerHTML || '').indexOf('(on-device)') === -1);
  // The dictionary answers directly: no plugin, no loading state.
  ctx.doTranslate('m-tr1', 'hi');
  check('translate dictionary answers en→hi', trChat.messages.find((x) => x.id === 'm-tr1').translated.text === 'नमस्ते');
  ctx.doTranslate('m-tr2', 'te');
  check('translate dictionary answers en→te', trChat.messages.find((x) => x.id === 'm-tr2').translated.text === 'శుభోదయం');
  // Picker lists only supported pairs: a Hindi message offers English only.
  ctx.translateMessage('m-tr3');
  check('translate picker for a Hindi message lists only English', (els['modal-card'].innerHTML || '').indexOf("doTranslate('m-tr3','en')") !== -1 && (els['modal-card'].innerHTML || '').indexOf("doTranslate('m-tr3','hi')") === -1 && (els['modal-card'].innerHTML || '').indexOf("doTranslate('m-tr3','te')") === -1);
  // hi→en: the dictionary says plainly it cannot do that direction.
  ctx.doTranslate('m-tr3', 'en');
  check('translate hi→en says plainly the dictionary cannot do it', (trChat.messages.find((x) => x.id === 'm-tr3').translated.text || '').indexOf('translation unavailable') !== -1);

  // ---- On-device AI removed: Ksri AI chat, Catch me up, model smart
  // replies, Whisper, captions, model manager (removed 2026-12-06) ----
  // Behavioural pins: the seed has no AI chat, the chat menu has no
  // Catch-me-up row, smart replies are the keywords only, a voice
  // note has no Transcribe button, and the source has no AI entry
  // points left (no CC button, no captions line, no model manager).
  check('ai removed: no Ksri AI chat in the seed', !ctx.getChat('c-ai'));
  ctx.openChatMenuFor('dm_u1_u2');
  check('ai removed: chat menu has no Catch me up row', (els['modal-card'].innerHTML || '').indexOf('Catch me up') === -1);
  ctx.closeModal();
  ctx.openChat('dm_u1_u2');
  ctx.renderSmartReplies();
  check('ai removed: smart replies are keyword-only', (els['smart-replies'].innerHTML || '').indexOf('Sure!') !== -1 && (els['smart-replies'].innerHTML || '').indexOf('AI:') === -1);
  const aiVoiceChat = ctx.getChat('dm_u1_u2');
  aiVoiceChat.messages.push({ id: 'm-ai-v', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', text: 'Voice message (3s)', time: Date.now(), voiceSecs: 3 });
  ctx.renderMessages();
  check('ai removed: voice note has no Transcribe button', (els['messages'].innerHTML || '').indexOf('Transcribe') === -1);
  const appJsReal = fs.readFileSync(path.join(root, 'www', 'app.js'), 'utf8');
  check('ai removed: no captions, CC button, model manager or AI entry points in app.js',
    appJsReal.indexOf('toggleLiveCaptions') === -1 && appJsReal.indexOf('call-captions') === -1 &&
    appJsReal.indexOf('openModelManager') === -1 && appJsReal.indexOf('generateAiText') === -1 &&
    appJsReal.indexOf('KsriModels') === -1 && appJsReal.indexOf('catchMeUp') === -1 &&
    appJsReal.indexOf('transcribeVoice') === -1 && appJsReal.indexOf('aiLlm') === -1);
  ctx.renderSettings();
  check('ai removed: Settings has no On-device AI models row', (els['settings-list'].innerHTML || '').indexOf('On-device AI models') === -1);

  // ---- VIDEO EDITOR integration (www/video-editor.js + app.js hooks) ----
  // The module is loaded by index.html before app.js on the phone; the
  // harness loads it here the same way, before driving the UI.
  run('www/video-editor.js');
  check('video editor: module loaded on window', !!(ctx.window.KsriVideoEditor && ctx.window.KsriVideoEditor.buildStoryboard));
  // Seed the DM with a photo, a clip, a view-once photo (never gathered)
  // and a text message.
  const veChat = ctx.getChat('dm_u1_u2');
  veChat.messages.push(ctx.msg('u2', 'Photo', 0, { type: 'image', dataUrl: 'data:image/jpeg;base64,/9j/AAAA' }));
  veChat.messages.push(ctx.msg('u2', 'Video', 0, { type: 'video', dataUrl: 'data:video/mp4;base64,AAAA', fileName: 'clip.mp4' }));
  veChat.messages.push(ctx.msg('u2', 'Photo', 0, { type: 'image', dataUrl: 'data:image/jpeg;base64,/9j/BBBB', viewOnce: true, viewOnceState: 'unopened' }));
  ctx.openChatMenuFor('dm_u1_u2');
  check('video editor: chat menu offers Create video from photos', (els['modal-card'].innerHTML || '').indexOf('Create video from photos') !== -1);
  ctx.closeModal();
  ctx.state.chats.push({ id: 'c-ve-empty', name: 'Empty', messages: [], unread: 0, disappearing: 'off' });
  ctx.openVideoEditor('c-ve-empty');
  check('video editor: empty chat toasts plainly instead of opening', (els['toast'].textContent || '').indexOf('No photos or clips in this chat yet') !== -1);
  ctx.openVideoEditor('dm_u1_u2');
  check('video editor: opener shows the instruction step', (els['modal-card'].innerHTML || '').indexOf('Create video') !== -1 && (els['modal-card'].innerHTML || '').indexOf('ve-instruction') !== -1);
  ctx.document.getElementById('ve-instruction').value = 'fast happy birthday story';
  ctx.buildVideoEditorStory();
  await sleep(50);
  check('video editor: storyboard opens with the chat photos, view-once excluded', (els['ve-editor'].innerHTML || '').indexOf('2 shot(s)') !== -1 && (els['ve-editor'].innerHTML || '').indexOf('1. Photo') !== -1 && (els['ve-editor'].innerHTML || '').indexOf('2. Clip') !== -1);
  ctx.videoEditorSetShot('shot_1', 'caption', 'Best day ever');
  check('video editor: caption edit lands in the storyboard', ctx.videoEditorState.editor.getStoryboard().shots[0].caption === 'Best day ever');
  ctx.videoEditorSetShot('shot_1', 'duration', '4');
  check('video editor: duration edit lands in the storyboard', ctx.videoEditorState.editor.getStoryboard().shots[0].durationMs === 4000);
  // Export with a fake native plugin + fake Filesystem, then send.
  const exportCalls = [];
  const fakeExport = {
    export: (args) => { exportCalls.push(['export', args.storyboard.shots.length, args.outputName]); return Promise.resolve({ fileName: 'ksri-story-1.mp4', path: '/storage/emulated/0/Documents/Ksri/ksri-story-1.mp4', uri: 'content://media/1', durationMs: 4000 }); },
    progress: () => Promise.resolve({ progress: 1, state: 'done' })
  };
  const fakeFsVe = {
    writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///cache/' + o.path }); },
    readFile: (o) => { calls.push(['fsReadFile', o.path, o.directory]); return Promise.resolve({ data: 'QUJD' }); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriVideoExport: fakeExport, Filesystem: fakeFsVe }, registerPlugin: (n) => (n === 'KsriVideoExport' ? fakeExport : n === 'Filesystem' ? fakeFsVe : null) };
  ctx.exportVideoEditor();
  await sleep(50);
  check('video editor: export calls the native plugin with the materialised storyboard', exportCalls.length === 1 && exportCalls[0][1] === 2 && (exportCalls[0][2] || '').indexOf('.mp4') !== -1);
  check('video editor: export offers Send to chat', (els['ve-editor'].innerHTML || '').indexOf('Send to chat') !== -1);
  ctx.sendVideoEditorExport();
  await sleep(50);
  check('video editor: send routes the exported MP4 through the existing file-send path', calls.some((c) => c[0] === 'sendChatMessage' && c[1] === 'dm_u1_u2' && c[2] === 'Video' && c[3] === 'video' && c[4] === 'ksri-story-1.mp4'));
  // No plugin (web): export refuses plainly, nothing is sent.
  ctx.openVideoEditor('dm_u1_u2');
  ctx.document.getElementById('ve-instruction').value = 'calm travel story';
  ctx.buildVideoEditorStory();
  await sleep(50);
  delete ctx.Capacitor;
  ctx.exportVideoEditor();
  await sleep(50);
  check('video editor: no-plugin export toasts plainly', (els['toast'].textContent || '').indexOf('needs the installed app') !== -1);
  // Export failure: a native message that already carries the
  // prefix is toasted exactly once, never doubled.
  const failExport = {
    export: () => Promise.reject(new Error('Export failed: Asset loader error')),
    progress: () => Promise.resolve({ progress: 0, state: 'error' })
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriVideoExport: failExport, Filesystem: fakeFsVe }, registerPlugin: (n) => (n === 'KsriVideoExport' ? failExport : n === 'Filesystem' ? fakeFsVe : null) };
  ctx.exportVideoEditor();
  await sleep(50);
  check('video editor: already-prefixed export failure toasts once, not twice', (els['toast'].textContent || '').indexOf('Export failed: Asset loader error') !== -1 && (els['toast'].textContent || '').indexOf('Export failed: Export failed:') === -1);
  // Export success with a skipped shot: the video still exports
  // and the toast says what was left out.
  const skipExport = {
    export: () => Promise.resolve({ fileName: 'ksri-story-1.mp4', path: '/storage/emulated/0/Documents/Ksri/ksri-story-1.mp4', uri: 'content://media/1', durationMs: 4000, skippedShots: [{ index: 1, kind: 'photo', reason: 'photo could not be decoded' }] }),
    progress: () => Promise.resolve({ progress: 1, state: 'done' })
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriVideoExport: skipExport, Filesystem: fakeFsVe }, registerPlugin: (n) => (n === 'KsriVideoExport' ? skipExport : n === 'Filesystem' ? fakeFsVe : null) };
  ctx.exportVideoEditor();
  await sleep(50);
  check('video editor: export with a skipped shot says what was left out', (els['toast'].textContent || '').indexOf('1 photo could not be read and was left out') !== -1);
  // A 0-byte staged cache file falls back to the data URL, which
  // the native side skips instead of failing inside Media3.
  const statZeroFs = {
    writeFile: (o) => { calls.push(['fsWriteFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///cache/' + o.path }); },
    readFile: (o) => Promise.resolve({ data: 'QUJD' }),
    stat: (o) => Promise.resolve({ size: 0 })
  };
  const captureExport = {
    export: (args) => { exportCalls.push(['export-stat0', args.storyboard.shots.map((s) => s.src)]); return Promise.resolve({ fileName: 'ksri-story-1.mp4', path: '/x.mp4', uri: 'content://media/1', durationMs: 4000 }); },
    progress: () => Promise.resolve({ progress: 1, state: 'done' })
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriVideoExport: captureExport, Filesystem: statZeroFs }, registerPlugin: (n) => (n === 'KsriVideoExport' ? captureExport : n === 'Filesystem' ? statZeroFs : null) };
  ctx.exportVideoEditor();
  await sleep(50);
  check('video editor: a 0-byte staged file falls back to the data URL', exportCalls.some((c) => c[0] === 'export-stat0' && (c[1][0] || '').indexOf('data:image/jpeg') === 0));

  // ---- English Learning hub (local content, no network) ----
  // The content module is loaded by the harness before app.js, the
  // same order as index.html — nothing here touches Firebase.
  check('learning: content loads from the local module', !!ctx.KSRI_LEARNING_CONTENT && ctx.KSRI_LEARNING_CONTENT.categories.length === 9);
  check('learning: nine categories in order', ctx.KSRI_LEARNING_CONTENT.categories.map((c) => c.id).join(',') === 'phrases,idioms,words,expressions,vocabulary-upgrade,conversations,etiquette,telugu,hindi');
  // (a) Today home renders the Learning entry.
  ctx.renderToday(0);
  check('learning: Today home renders the Learning entry', (els['today-section'].innerHTML || '').indexOf('English learning') !== -1 && (els['today-section'].innerHTML || '').indexOf('openLearningHub()') !== -1);
  // Settings row opens the same hub.
  ctx.renderSettings();
  check('learning: Settings has a Learning row', (els['settings-list'].innerHTML || '').indexOf('English learning') !== -1 && (els['settings-list'].innerHTML || '').indexOf('openLearningHub()') !== -1);
  // (b) Opening the hub lists all nine categories.
  ctx.openLearningHub();
  let hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: hub is shown', !els['learning-screen']._cls.has('hidden'));
  check('learning: hub lists all nine categories', ['Advanced Phrases', 'Idioms', 'Advanced Words', 'Advanced Expressions', 'Vocabulary Upgrade', 'Conversations', 'Meeting Etiquette', 'Telugu Letters', 'Hindi Letters'].every((t) => hubHtml.indexOf(t) !== -1));
  check('learning: hub shows the Vocabulary Upgrade ladder count', hubHtml.indexOf('515 ladders') !== -1);
  // (c) Each entry category renders its entries with meaning + example.
  ctx.showLearningCategory('phrases');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: phrases render with meaning + example', hubHtml.indexOf('To cut a long story short') !== -1 && hubHtml.indexOf('To summarise briefly') !== -1 && hubHtml.indexOf('we signed the contract yesterday') !== -1);
  ctx.showLearningCategory('idioms');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: idioms render with meaning + example', hubHtml.indexOf('Break the ice') !== -1 && hubHtml.indexOf('To ease tension') !== -1 && hubHtml.indexOf('joke about the weather') !== -1);
  ctx.showLearningCategory('words');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: advanced words render with meaning + example', hubHtml.indexOf('Meticulous') !== -1 && hubHtml.indexOf('Very careful and precise') !== -1 && hubHtml.indexOf('nothing is ever missed') !== -1);
  ctx.showLearningCategory('expressions');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: expressions render with meaning + example', hubHtml.indexOf('I couldn’t agree more.') !== -1 && hubHtml.indexOf('Strong agreement') !== -1);
  // Vocabulary Upgrade: 515 ladders in 8 themes, 515 words in each
  // of B1/B2/C1/C2, rendered with level labels under theme headers.
  const vuCat = ctx.KSRI_LEARNING_CONTENT.categories.filter((c) => c.id === 'vocabulary-upgrade')[0];
  const vuRows = [];
  (vuCat.themes || []).forEach((th) => (th.rows || []).forEach((r) => vuRows.push(r)));
  check('learning: vocabulary upgrade holds 515 ladders across 8 themes', !!vuCat && vuCat.kind === 'ladders' && vuCat.themes.length === 8 && vuRows.length === 515 && vuCat.themes.map((t) => t.rows.length).join(',') === '75,91,71,73,73,43,46,43');
  check('learning: vocabulary upgrade has 515 words in each of B1, B2, C1 and C2', [1, 2, 3, 4].every((col) => vuRows.length === 515 && new Set(vuRows.map((r) => r[col].toLowerCase())).size === 515));
  ctx.showLearningCategory('vocabulary-upgrade');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: vocabulary upgrade renders all 515 ladder rows', (hubHtml.match(/class="ladder-row"/g) || []).length === 515);
  check('learning: vocabulary upgrade renders its 8 theme headers', ['Thinking, opinion, saying and writing', 'Feelings, people, character and personal qualities', 'Work, study, business, money and achievement', 'Change, cause and effect, action, movement and process', 'Size and amount, quality, time, place, nature and everyday life', 'Science, technology, environment, health, food and travel', 'Society, law and government, arts and media, sport, home and transport', 'General verbs, adverbs, abstract ideas and everyday concepts'].every((t) => hubHtml.indexOf(t) !== -1));
  check('learning: a ladder reads A1 -> B1 -> B2 -> C1 -> C2 with level labels', hubHtml.indexOf('<i>A1</i>think') !== -1 && hubHtml.indexOf('<i>A1</i>think') < hubHtml.indexOf('<i>B1</i>believe') && hubHtml.indexOf('<i>B1</i>believe') < hubHtml.indexOf('<i>B2</i>consider') && hubHtml.indexOf('<i>B2</i>consider') < hubHtml.indexOf('<i>C1</i>contend') && hubHtml.indexOf('<i>C1</i>contend') < hubHtml.indexOf('<i>C2</i>postulate'));
  check('learning: ladder rows carry the level colours + long words', ['ladder-a1', 'ladder-b1', 'ladder-b2', 'ladder-c1', 'ladder-c2'].every((cls) => hubHtml.indexOf(cls) !== -1) && hubHtml.indexOf('apprehensive') !== -1);
  ctx.learningBack();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: back from Vocabulary Upgrade returns to the hub list', hubHtml.indexOf('Vocabulary Upgrade') !== -1 && hubHtml.indexOf('class="ladder-row"') === -1);
  ctx.showLearningCategory('etiquette');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: etiquette renders do’s and don’ts', hubHtml.indexOf('Join on time') !== -1 && hubHtml.indexOf('Don’t interrupt') !== -1);
  // (d) A conversation renders its full dialogue lines + transcript.
  ctx.showLearningCategory('conversations');
  ctx.showLearningConversation('business-meeting');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: conversation renders the full dialogue + transcript', hubHtml.indexOf('Transcript') !== -1 && hubHtml.indexOf('Priya') !== -1 && hubHtml.indexOf('kick off the new delivery-tracking project') !== -1 && hubHtml.indexOf('sign off within a day') !== -1 && hubHtml.indexOf('Listen') !== -1);
  ctx.showLearningConversation('video-conference');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: video conference dialogue renders', hubHtml.indexOf('share your screen') !== -1 && hubHtml.indexOf('switch my camera off') !== -1);
  ctx.showLearningConversation('review-meeting');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: review meeting dialogue renders', hubHtml.indexOf('daily updates') !== -1 && hubHtml.indexOf('clear next steps') !== -1);
  // (e) Listen with no speechSynthesis does nothing harmful.
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  check('learning: Listen without speechSynthesis toasts plainly, never crashes', (els['toast'].textContent || '').indexOf('Audio is not available') !== -1);
  // ---- Listen: native TTS plugin first, WebView engine second ----
  // (a) Fake native TTS plugin present: Listen calls the plugin
  // (not speechSynthesis) and Stop cancels it.
  const savedCapTts = ctx.Capacitor;
  const ttsCalls = [];
  let ttsResolve;
  const fakeTts = {
    speak: (o) => { ttsCalls.push(['speak', o.text, o.lang, o.rate]); return new Promise((res) => { ttsResolve = res; }); },
    stop: () => { ttsCalls.push(['stop']); return Promise.resolve(); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: fakeTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? fakeTts : null) };
  ctx.showLearningConversation('business-meeting');
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning tts: native plugin speaks first', ttsCalls.filter((c) => c[0] === 'speak').length === 1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Priya') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('kick off the new delivery-tracking project') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && ttsCalls.filter((c) => c[0] === 'speak')[0][3] === 1 && hubHtml.indexOf('Stop') !== -1 && (els['toast'].textContent || '') === '');
  check('learning tts: transcript still renders while the plugin speaks', hubHtml.indexOf('Transcript') !== -1 && hubHtml.indexOf('Priya') !== -1);
  // Tapping Listen again while speaking stops the plugin.
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning tts: Listen again stops the native speech', ttsCalls.some((c) => c[0] === 'stop') && hubHtml.indexOf('Listen') !== -1 && hubHtml.indexOf('Stop') === -1);
  // Resolving the stopped speak promise must NOT fall back to the WebView.
  ttsResolve();
  await sleep(10);
  check('learning tts: stopped native speech does not fall back to WebView', (els['toast'].textContent || '') === '');
  // A fresh Listen that finishes resets the button to Listen.
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  check('learning tts: second Listen speaks through the plugin again', ttsCalls.filter((c) => c[0] === 'speak').length === 2);
  for (let i = 0; i < 30; i++) { ttsResolve(); await sleep(5); if ((els['speech-bar'].innerHTML || '') === '') break; }
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning tts: native completion resets the button to Listen', hubHtml.indexOf('Listen') !== -1 && hubHtml.indexOf('Stop') === -1 && (els['toast'].textContent || '') === '');
  check('speech bar: hides when speech ends', (els['speech-bar'].innerHTML || '') === '');
  // Global speech controls: bar with Pause/Resume + Stop, chunk resume,
  // no overlap, navigation stops.
  ttsCalls.length = 0;
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  let barHtml = els['speech-bar'].innerHTML || '';
  check('speech bar: shows label + Pause + Stop while reading', barHtml.indexOf('Pause') !== -1 && barHtml.indexOf('Stop') !== -1 && barHtml.indexOf('Business Meeting') !== -1);
  const speaksBeforePause = ttsCalls.filter((c) => c[0] === 'speak').length;
  const chunkBeforePause = ttsCalls.filter((c) => c[0] === 'speak').slice(-1)[0][1];
  ctx.toggleSpeechPause();
  await sleep(10);
  barHtml = els['speech-bar'].innerHTML || '';
  check('speech bar: Pause stops the engine and offers Resume (restarts sentence, stated)', ttsCalls.some((c) => c[0] === 'stop') && barHtml.indexOf('Resume') !== -1 && barHtml.indexOf('Resume restarts this sentence') !== -1);
  ttsResolve();
  await sleep(10);
  check('speech bar: paused chunk promise does not advance speech', ttsCalls.filter((c) => c[0] === 'speak').length === speaksBeforePause);
  ctx.toggleSpeechPause();
  await sleep(10);
  barHtml = els['speech-bar'].innerHTML || '';
  check('speech bar: Resume re-speaks the current sentence chunk', ttsCalls.filter((c) => c[0] === 'speak').length === speaksBeforePause + 1 && ttsCalls.filter((c) => c[0] === 'speak').slice(-1)[0][1] === chunkBeforePause && barHtml.indexOf('Pause') !== -1);
  ctx.speakLearningText('A completely different sentence to read aloud now.', 'Other text');
  await sleep(10);
  barHtml = els['speech-bar'].innerHTML || '';
  check('speech bar: new Listen stops previous speech, never overlaps', barHtml.indexOf('Other text') !== -1 && ttsCalls.filter((c) => c[0] === 'speak').slice(-1)[0][1].indexOf('completely different') !== -1);
  ctx.learningBack();
  await sleep(10);
  check('speech bar: leaving the screen stops speech and hides the bar', (els['speech-bar'].innerHTML || '') === '');
  ctx.showLearningConversation('business-meeting');
  // A rejected plugin falls through to the WebView engine.
  const failTts = { speak: () => Promise.reject(new Error('not implemented')), stop: () => Promise.resolve() };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: failTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? failTts : null) };
  const synthCalls = [];
  ctx.SpeechSynthesisUtterance = function (text) { this.text = text; this.lang = ''; this.voice = null; this.onend = null; this.onerror = null; };
  ctx.speechSynthesis = {
    getVoices: () => [{ lang: 'en-GB', name: 'English GB' }, { lang: 'hi-IN', name: 'Hindi' }],
    speak: (u) => { synthCalls.push(['speak', u.lang, u.voice && u.voice.lang]); },
    cancel: () => { synthCalls.push(['cancel']); },
    addEventListener: () => {}
  };
  ctx.stopLearningSpeech();
  synthCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  check('learning tts: rejected plugin falls back to speechSynthesis with an English voice', synthCalls.filter((c) => c[0] === 'speak').length >= 1 && synthCalls.filter((c) => c[0] === 'speak')[0][1] === 'en-US' && synthCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-GB' && (els['toast'].textContent || '') === '');
  // (b) Plugin absent + speechSynthesis with voices: WebView speaks.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: {}, registerPlugin: () => null };
  ctx.stopLearningSpeech();
  synthCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  check('learning tts: no plugin + WebView voices uses speechSynthesis with an English voice', synthCalls.filter((c) => c[0] === 'speak').length >= 1 && synthCalls.filter((c) => c[0] === 'speak')[0][1] === 'en-US' && synthCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-GB' && (els['toast'].textContent || '') === '');
  // (c) Plugin absent + no voices after the wait: toast, no crash.
  ctx.stopLearningSpeech();
  ctx.speechSynthesis = {
    getVoices: () => [],
    speak: (u) => { synthCalls.push(['speak', u.lang]); },
    cancel: () => { synthCalls.push(['cancel']); },
    addEventListener: () => {}
  };
  ctx.KSRI_TTS_VOICES_WAIT_MS = 10;
  synthCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  await sleep(50);
  check('learning tts: no voices after the wait toasts plainly, never crashes', (els['toast'].textContent || '').indexOf('Audio is not available') !== -1 && synthCalls.filter((c) => c[0] === 'speak').length === 0);
  // Voices arriving late via voiceschanged are used, not missed.
  ctx.stopLearningSpeech();
  let lateVoices = [];
  let voicesCb = null;
  ctx.speechSynthesis = {
    getVoices: () => lateVoices,
    speak: (u) => { synthCalls.push(['speak', u.lang, u.voice && u.voice.lang]); },
    cancel: () => {},
    addEventListener: (type, fn) => { if (type === 'voiceschanged') voicesCb = fn; }
  };
  ctx.KSRI_TTS_VOICES_WAIT_MS = 200;
  synthCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  await sleep(10);
  lateVoices = [{ lang: 'en-US', name: 'English US' }];
  if (voicesCb) voicesCb();
  await sleep(10);
  check('learning tts: voices arriving late via voiceschanged are used', synthCalls.filter((c) => c[0] === 'speak').length >= 1 && synthCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && (els['toast'].textContent || '') === '');
  // (d) Neither engine: toast, no crash, transcript still renders.
  ctx.stopLearningSpeech();
  delete ctx.speechSynthesis;
  delete ctx.SpeechSynthesisUtterance;
  delete ctx.KSRI_TTS_VOICES_WAIT_MS;
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: {}, registerPlugin: () => null };
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('business-meeting');
  // Re-render: stopLearningSpeech alone does not refresh the view,
  // and the toast path returns before any render.
  ctx.showLearningConversation('business-meeting');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning tts: neither engine toasts plainly, never crashes', (els['toast'].textContent || '').indexOf('Audio is not available') !== -1);
  check('learning tts: transcript still renders with no audio engine', hubHtml.indexOf('Transcript') !== -1 && hubHtml.indexOf('Priya') !== -1 && hubHtml.indexOf('Listen') !== -1);
  // Restore the pre-TTS-check state for the checks that follow.
  ctx.Capacitor = savedCapTts;
  // Script categories: levels in order, letters with transliteration + example.
  ctx.showLearningCategory('telugu');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Telugu levels render in order', hubHtml.indexOf('Level 1') !== -1 && hubHtml.indexOf('Level 1') < hubHtml.indexOf('Level 2') && hubHtml.indexOf('Level 2') < hubHtml.indexOf('Level 3') && hubHtml.indexOf('Level 3') < hubHtml.indexOf('Level 4') && hubHtml.indexOf('Level 4') < hubHtml.indexOf('Level 5'));
  ctx.showLearningLevel('telugu', 'telugu-vowels');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Telugu vowels render with transliteration + example word', hubHtml.indexOf('అ') !== -1 && hubHtml.indexOf('amma') !== -1 && hubHtml.indexOf('mother') !== -1 && hubHtml.indexOf('ఆవు') !== -1);
  ctx.showLearningLevel('telugu', 'telugu-consonants');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Telugu consonants render', hubHtml.indexOf('కాకి') !== -1 && hubHtml.indexOf('crow') !== -1 && hubHtml.indexOf('తల్లి') !== -1);
  ctx.showLearningLevel('telugu', 'telugu-gunintalu');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Telugu gunintalu render', hubHtml.indexOf('కా') !== -1 && hubHtml.indexOf('kāki') !== -1);
  ctx.showLearningLevel('telugu', 'telugu-conjuncts');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Telugu conjuncts render', hubHtml.indexOf('క్క') !== -1 && hubHtml.indexOf('elder sister') !== -1);
  ctx.showLearningLevel('telugu', 'telugu-reading');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Telugu reading practice renders whole words', hubHtml.indexOf('పుస్తకం') !== -1 && hubHtml.indexOf('pustakaṁ') !== -1 && hubHtml.indexOf('Book.') !== -1);
  ctx.showLearningCategory('hindi');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Hindi levels render in order', hubHtml.indexOf('Level 1') !== -1 && hubHtml.indexOf('Level 1') < hubHtml.indexOf('Level 2') && hubHtml.indexOf('Level 2') < hubHtml.indexOf('Level 3') && hubHtml.indexOf('Level 3') < hubHtml.indexOf('Level 4') && hubHtml.indexOf('Level 4') < hubHtml.indexOf('Level 5'));
  ctx.showLearningLevel('hindi', 'hindi-vowels');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Hindi vowels render with transliteration + example word', hubHtml.indexOf('अ') !== -1 && hubHtml.indexOf('anār') !== -1 && hubHtml.indexOf('pomegranate') !== -1 && hubHtml.indexOf('आम') !== -1);
  ctx.showLearningLevel('hindi', 'hindi-consonants');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Hindi consonants render', hubHtml.indexOf('किताब') !== -1 && hubHtml.indexOf('book') !== -1 && hubHtml.indexOf('पानी') !== -1);
  ctx.showLearningLevel('hindi', 'hindi-matras');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Hindi matras render', hubHtml.indexOf('का') !== -1 && hubHtml.indexOf('kākā') !== -1);
  ctx.showLearningLevel('hindi', 'hindi-conjuncts');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Hindi conjuncts render', hubHtml.indexOf('क्ष') !== -1 && hubHtml.indexOf('forgiveness') !== -1);
  ctx.showLearningLevel('hindi', 'hindi-reading');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: Hindi reading practice renders whole words', hubHtml.indexOf('माँ') !== -1 && hubHtml.indexOf('mā̃') !== -1 && hubHtml.indexOf('Mother.') !== -1);
  // Back navigation: level → category → list → closed.
  ctx.learningBack();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: back from a level returns to the level list', hubHtml.indexOf('Level 1') !== -1 && hubHtml.indexOf('माँ') === -1);
  ctx.learningBack();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('learning: back from a category returns to the hub list', hubHtml.indexOf('Advanced Phrases') !== -1 && hubHtml.indexOf('Level 1') === -1);
  ctx.closeLearningHub();
  check('learning: closing the hub hides it', els['learning-screen']._cls.has('hidden'));

  // ---- Structured course path + bigger lists ----
  // (a) Hub shows the C1 & C2 English course with 11 modules in order, progress bar at 0 of 100.
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: hub shows Your course as C1 & C2 English with 11 modules in order', hubHtml.indexOf('Your course') !== -1 && hubHtml.indexOf('C1 & C2 English') !== -1 && hubHtml.indexOf('Module 1') !== -1 && hubHtml.indexOf('Module 1') < hubHtml.indexOf('Module 2') && hubHtml.indexOf('Module 2') < hubHtml.indexOf('Module 3') && hubHtml.indexOf('Module 3') < hubHtml.indexOf('Module 4') && hubHtml.indexOf('Module 4') < hubHtml.indexOf('Module 5') && hubHtml.indexOf('Module 5') < hubHtml.indexOf('Module 6') && hubHtml.indexOf('Module 6') < hubHtml.indexOf('Module 7') && hubHtml.indexOf('Module 7') < hubHtml.indexOf('Module 8') && hubHtml.indexOf('Module 8') < hubHtml.indexOf('Module 9') && hubHtml.indexOf('Module 9') < hubHtml.indexOf('Module 10') && hubHtml.indexOf('Module 10') < hubHtml.indexOf('Module 11') && ['Speaking Foundations', 'Speaking at Work', 'Advanced Speaking', 'Mastery Speaking', 'C1 US English Vocabulary', 'C2 US English Vocabulary', 'Articulation', 'Confident Speaking', 'Stories of Great Speakers', 'Interview Speaking', 'Daily Conversation', 'Advanced Writing'].every((t) => hubHtml.indexOf(t) !== -1));
  check('course: progress bar starts at 0 of 100 with a Continue entry', hubHtml.indexOf('0 of 100 lessons complete') !== -1 && hubHtml.indexOf('Continue:') !== -1 && hubHtml.indexOf('Fluency') !== -1);
  // (b) Each module lists its 10 lessons in order — the 5 originals first, then the 5 new ones.
  ctx.showLearningStage('c1-foundations');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Foundations module lists its 10 lessons in order', ['Fluency', 'Structuring a Spoken Answer', 'Sentence Stress', 'Giving Opinions with Nuance', 'Agreeing', 'Active Listening', 'Connected Speech', 'Natural Fillers', 'Asking Clarifying', 'Turn-Taking'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Fluency') < hubHtml.indexOf('Structuring') && hubHtml.indexOf('Structuring') < hubHtml.indexOf('Sentence Stress') && hubHtml.indexOf('Sentence Stress') < hubHtml.indexOf('Giving Opinions') && hubHtml.indexOf('Giving Opinions') < hubHtml.indexOf('Agreeing') && hubHtml.indexOf('Agreeing') < hubHtml.indexOf('Active Listening') && hubHtml.indexOf('Active Listening') < hubHtml.indexOf('Connected Speech') && hubHtml.indexOf('Connected Speech') < hubHtml.indexOf('Natural Fillers') && hubHtml.indexOf('Natural Fillers') < hubHtml.indexOf('Asking Clarifying') && hubHtml.indexOf('Asking Clarifying') < hubHtml.indexOf('Turn-Taking'));
  ctx.showLearningStage('c1-work');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Speaking at Work module lists its 10 lessons in order', ['Leading a Discussion', 'Presenting with Confidence', 'Handling Tough Questions', 'Summarising', 'Small Talk', 'Giving Feedback', 'Handling Interruptions', 'Running a Q', 'Presenting Data', 'Conference Calls'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Leading a Discussion') < hubHtml.indexOf('Presenting with Confidence') && hubHtml.indexOf('Presenting with Confidence') < hubHtml.indexOf('Handling Tough Questions') && hubHtml.indexOf('Handling Tough Questions') < hubHtml.indexOf('Summarising') && hubHtml.indexOf('Summarising') < hubHtml.indexOf('Small Talk') && hubHtml.indexOf('Small Talk') < hubHtml.indexOf('Giving Feedback') && hubHtml.indexOf('Giving Feedback') < hubHtml.indexOf('Handling Interruptions') && hubHtml.indexOf('Handling Interruptions') < hubHtml.indexOf('Running a Q') && hubHtml.indexOf('Running a Q') < hubHtml.indexOf('Presenting Data') && hubHtml.indexOf('Presenting Data') < hubHtml.indexOf('Conference Calls'));
  ctx.showLearningStage('c1-advanced');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Advanced Speaking module lists its 10 lessons in order', ['Arguing a Case', 'Hedging', 'Persuading', 'Negotiating Out Loud', 'Debating', 'Making Concessions', 'Rebutting an Argument', 'Using Humour', 'Emphasising a Point', 'Strong Disagreement'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Arguing a Case') < hubHtml.indexOf('Hedging') && hubHtml.indexOf('Hedging') < hubHtml.indexOf('Persuading') && hubHtml.indexOf('Persuading') < hubHtml.indexOf('Negotiating Out Loud') && hubHtml.indexOf('Negotiating Out Loud') < hubHtml.indexOf('Debating') && hubHtml.indexOf('Debating') < hubHtml.indexOf('Making Concessions') && hubHtml.indexOf('Making Concessions') < hubHtml.indexOf('Rebutting an Argument') && hubHtml.indexOf('Rebutting an Argument') < hubHtml.indexOf('Using Humour') && hubHtml.indexOf('Using Humour') < hubHtml.indexOf('Emphasising a Point') && hubHtml.indexOf('Emphasising a Point') < hubHtml.indexOf('Strong Disagreement'));
  ctx.showLearningStage('c1-mastery');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Mastery Speaking module lists its 10 lessons in order', ['Storytelling', 'Impromptu Speaking', 'Cross-Cultural Speaking', 'Difficult Conversations', 'Leadership Speaking', 'Mentoring Conversations', 'Public Speaking', 'Media Interviews', 'Crisis Communication', 'Inspiring a Team'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Storytelling') < hubHtml.indexOf('Impromptu Speaking') && hubHtml.indexOf('Impromptu Speaking') < hubHtml.indexOf('Cross-Cultural Speaking') && hubHtml.indexOf('Cross-Cultural Speaking') < hubHtml.indexOf('Difficult Conversations') && hubHtml.indexOf('Difficult Conversations') < hubHtml.indexOf('Leadership Speaking') && hubHtml.indexOf('Leadership Speaking') < hubHtml.indexOf('Mentoring Conversations') && hubHtml.indexOf('Mentoring Conversations') < hubHtml.indexOf('Public Speaking') && hubHtml.indexOf('Public Speaking') < hubHtml.indexOf('Media Interviews') && hubHtml.indexOf('Media Interviews') < hubHtml.indexOf('Crisis Communication') && hubHtml.indexOf('Crisis Communication') < hubHtml.indexOf('Inspiring a Team'));
  // (c) A lesson renders its C1 items, model dialogue, practice task, takeaway and Listen.
  ctx.showLearningLesson('c1-foundations', 'c1-fluency-linking');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: lesson renders C1 items with term + meaning + spoken example', hubHtml.indexOf('On top of that,') !== -1 && hubHtml.indexOf('Adding a strong extra point') !== -1 && hubHtml.indexOf('cheaper to run') !== -1);
  check('course: lesson renders its model dialogue + takeaway', hubHtml.indexOf('The launch is on track') !== -1 && hubHtml.indexOf('no excuses') !== -1 && hubHtml.indexOf('Fluency is not speed') !== -1);
  check('course: lesson shows a speaking practice task with tips', hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('describe your last project') !== -1 && hubHtml.indexOf('Use a different linker') !== -1);
  check('course: lesson shows Mark complete + a Listen button', hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1);
  // Lesson Listen: native TTS plugin first, WebView second, toast last.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: fakeTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? fakeTts : null) };
  ttsCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningLessonDialogue('c1-foundations', 'c1-fluency-linking');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: lesson Listen calls the native plugin first', ttsCalls.filter((c) => c[0] === 'speak').length === 1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Sara') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('The launch is on track') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && ttsCalls.filter((c) => c[0] === 'speak')[0][3] === 1 && hubHtml.indexOf('Stop') !== -1 && (els['toast'].textContent || '') === '');
  ctx.speakLearningLessonDialogue('c1-foundations', 'c1-fluency-linking');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: lesson Listen again stops the native speech', ttsCalls.some((c) => c[0] === 'stop') && hubHtml.indexOf('Listen') !== -1 && hubHtml.indexOf('Stop') === -1);
  ttsResolve();
  await sleep(10);
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: failTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? failTts : null) };
  ctx.SpeechSynthesisUtterance = function (text) { this.text = text; this.lang = ''; this.voice = null; this.onend = null; this.onerror = null; };
  ctx.speechSynthesis = {
    getVoices: () => [{ lang: 'en-GB', name: 'English GB' }, { lang: 'hi-IN', name: 'Hindi' }],
    speak: (u) => { synthCalls.push(['speak', u.lang, u.voice && u.voice.lang]); },
    cancel: () => { synthCalls.push(['cancel']); },
    addEventListener: () => {}
  };
  ctx.stopLearningSpeech();
  synthCalls.length = 0;
  els['toast'].textContent = '';
  ctx.showLearningLesson('c1-foundations', 'c1-fluency-linking');
  ctx.speakLearningLessonDialogue('c1-foundations', 'c1-fluency-linking');
  await sleep(10);
  check('course: lesson Listen with a rejected plugin falls back to speechSynthesis', synthCalls.filter((c) => c[0] === 'speak').length >= 1 && synthCalls.filter((c) => c[0] === 'speak')[0][1] === 'en-US' && synthCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-GB' && (els['toast'].textContent || '') === '');
  ctx.stopLearningSpeech();
  delete ctx.speechSynthesis;
  delete ctx.SpeechSynthesisUtterance;
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: {}, registerPlugin: () => null };
  els['toast'].textContent = '';
  ctx.speakLearningLessonDialogue('c1-foundations', 'c1-fluency-linking');
  check('course: lesson Listen with neither engine toasts plainly, never crashes', (els['toast'].textContent || '').indexOf('Audio is not available') !== -1);
  ctx.Capacitor = savedCapTts;
  // (d) Marking a lesson complete updates the progress bar and persists.
  ctx.toggleLearningLessonDone('c1-foundations', 'c1-fluency-linking');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: marking a lesson complete shows it completed', hubHtml.indexOf('Completed') !== -1);
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: progress bar shows 1 of 100 and the module shows 1 of 10', hubHtml.indexOf('1 of 100 lessons complete') !== -1 && hubHtml.indexOf('1 of 10 complete') !== -1);
  check('course: progress persists in localStorage under ksri_learning_progress', (store['ksri_learning_progress'] || '').indexOf('c1-fluency-linking') !== -1);
  // (e) Continue jumps to the next uncompleted lesson.
  ctx.continueLearning();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Continue jumps to the next uncompleted lesson', hubHtml.indexOf('Structuring a Spoken Answer') !== -1 && hubHtml.indexOf('Give answers with a clear shape') !== -1);
  // (e2) New lessons: a 6th lesson of each module renders fully, its Listen goes native-first,
  // and progress counts the original completed lesson plus a new one.
  ctx.showLearningLesson('c1-foundations', 'c1-active-listening');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: new Foundations lesson renders C1 items + dialogue + practice + takeaway + Listen', hubHtml.indexOf('Am I right in thinking') !== -1 && hubHtml.indexOf('So what you’re saying is') !== -1 && hubHtml.indexOf('Listening is visible') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Listen') !== -1);
  ctx.showLearningLesson('c1-mastery', 'c1-public-speaking');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: new Mastery lesson renders', hubHtml.indexOf('Thank you for having me') !== -1 && hubHtml.indexOf('Let that sink in') !== -1 && hubHtml.indexOf('A talk is a story with pauses') !== -1 && hubHtml.indexOf('Mark complete') !== -1);
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: fakeTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? fakeTts : null) };
  ttsCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningLessonDialogue('c1-mastery', 'c1-public-speaking');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: new lesson Listen calls the native plugin first', ttsCalls.filter((c) => c[0] === 'speak').length === 1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Sara') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Thank you for having me') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && hubHtml.indexOf('Stop') !== -1 && (els['toast'].textContent || '') === '');
  ctx.stopLearningSpeech();
  ttsResolve();
  await sleep(10);
  ctx.Capacitor = savedCapTts;
  ctx.toggleLearningLessonDone('c1-foundations', 'c1-active-listening');
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: progress counts the original + the new lesson (2 of 100, module 2 of 10)', hubHtml.indexOf('2 of 100 lessons complete') !== -1 && hubHtml.indexOf('2 of 10 complete') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-fluency-linking') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-active-listening') !== -1);
  // (e3) The two new US vocabulary modules list their 5 lessons in order.
  ctx.showLearningStage('c1-us-vocab');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: C1 US module lists its 5 lessons in order', ['Everyday American Expressions', 'American Workplace Vocabulary', 'American Idioms in Conversation', 'US Phrasal Verbs', 'American Small Talk'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Everyday American Expressions') < hubHtml.indexOf('American Workplace Vocabulary') && hubHtml.indexOf('American Workplace Vocabulary') < hubHtml.indexOf('American Idioms in Conversation') && hubHtml.indexOf('American Idioms in Conversation') < hubHtml.indexOf('US Phrasal Verbs') && hubHtml.indexOf('US Phrasal Verbs') < hubHtml.indexOf('American Small Talk'));
  ctx.showLearningStage('c2-us-vocab');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: C2 US module lists its 5 lessons in order', ['Advanced American Business Vocabulary', 'US Academic', 'Nuanced American Informal', 'US Media', 'Advanced Persuasive American'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Advanced American Business Vocabulary') < hubHtml.indexOf('US Academic') && hubHtml.indexOf('US Academic') < hubHtml.indexOf('Nuanced American Informal') && hubHtml.indexOf('Nuanced American Informal') < hubHtml.indexOf('US Media') && hubHtml.indexOf('US Media') < hubHtml.indexOf('Advanced Persuasive American'));
  // A C1 US lesson renders its vocabulary items, US dialogue, practice task, takeaway and Listen.
  ctx.showLearningLesson('c1-us-vocab', 'c1-us-everyday-expressions');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: C1 US lesson renders vocabulary items + US dialogue + practice + takeaway + Listen', hubHtml.indexOf('What’s up?') !== -1 && hubHtml.indexOf('A casual American greeting') !== -1 && hubHtml.indexOf('Long time no see!') !== -1 && hubHtml.indexOf('taco place nearby') !== -1 && hubHtml.indexOf('American everyday English is short') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1);
  // A C2 US lesson renders the same shape, a step up in level.
  ctx.showLearningLesson('c2-us-vocab', 'c2-us-business');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: C2 US lesson renders vocabulary items + US dialogue + practice + takeaway + Listen', hubHtml.indexOf('Leverage') !== -1 && hubHtml.indexOf('Use an advantage to get a bigger result') !== -1 && hubHtml.indexOf('half the cost, twice the speed') !== -1 && hubHtml.indexOf('C2 business English is precise') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1);
  // New lesson Listen goes native-first.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: fakeTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? fakeTts : null) };
  ttsCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningLessonDialogue('c1-us-vocab', 'c1-us-everyday-expressions');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: new US lesson Listen calls the native plugin first', ttsCalls.filter((c) => c[0] === 'speak').length === 1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Jake') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('what’s up?') !== -1 && ttsCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && hubHtml.indexOf('Stop') !== -1 && (els['toast'].textContent || '') === '');
  ctx.stopLearningSpeech();
  ttsResolve();
  await sleep(10);
  ctx.Capacitor = savedCapTts;
  // Marking a US lesson complete counts toward the 50 and the module's 5, and keeps the old progress.
  ctx.toggleLearningLessonDone('c1-us-vocab', 'c1-us-everyday-expressions');
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: progress counts the originals + the US lesson (3 of 100, module 1 of 5)', hubHtml.indexOf('3 of 100 lessons complete') !== -1 && hubHtml.indexOf('1 of 5 complete') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-fluency-linking') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-active-listening') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-us-everyday-expressions') !== -1);
  // (e4) The two new modules list their lessons in order.
  ctx.showLearningStage('c1-articulation');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Articulation module lists its 10 lessons in order', ['Slow Down and Breathe Clearly', 'Project Your Voice', 'Speaking Up in Meetings', 'Handling Tough Moments', 'Opening a Public Talk', 'Structuring a Talk', 'Recovering on Stage', 'Calm on Stage', 'Opening a Customer Presentation', 'Handling Customer Questions'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Slow Down') < hubHtml.indexOf('Project Your Voice') && hubHtml.indexOf('Project Your Voice') < hubHtml.indexOf('Speaking Up in Meetings') && hubHtml.indexOf('Speaking Up in Meetings') < hubHtml.indexOf('Handling Tough Moments') && hubHtml.indexOf('Handling Tough Moments') < hubHtml.indexOf('Opening a Public Talk') && hubHtml.indexOf('Opening a Public Talk') < hubHtml.indexOf('Structuring a Talk') && hubHtml.indexOf('Structuring a Talk') < hubHtml.indexOf('Recovering on Stage') && hubHtml.indexOf('Recovering on Stage') < hubHtml.indexOf('Calm on Stage') && hubHtml.indexOf('Calm on Stage') < hubHtml.indexOf('Opening a Customer Presentation') && hubHtml.indexOf('Opening a Customer Presentation') < hubHtml.indexOf('Handling Customer Questions'));
  ctx.showLearningStage('c1-stories');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Stories module lists its 10 lessons in order', ['Steve Jobs', 'Martin Luther King', 'Barack Obama', 'Anika Larsen', 'Amy Cuddy', 'Malala', 'Brené Brown', 'Adichie', 'Mandela', 'Oprah'].every((t) => hubHtml.indexOf(t) !== -1) && hubHtml.indexOf('Steve Jobs') < hubHtml.indexOf('Martin Luther King') && hubHtml.indexOf('Martin Luther King') < hubHtml.indexOf('Barack Obama') && hubHtml.indexOf('Barack Obama') < hubHtml.indexOf('Anika Larsen') && hubHtml.indexOf('Anika Larsen') < hubHtml.indexOf('Amy Cuddy') && hubHtml.indexOf('Amy Cuddy') < hubHtml.indexOf('Malala') && hubHtml.indexOf('Malala') < hubHtml.indexOf('Brené Brown') && hubHtml.indexOf('Brené Brown') < hubHtml.indexOf('Adichie') && hubHtml.indexOf('Adichie') < hubHtml.indexOf('Mandela') && hubHtml.indexOf('Mandela') < hubHtml.indexOf('Oprah'));
  // An articulation lesson renders its 6 techniques with source labels.
  ctx.showLearningLesson('c1-articulation', 'c1-art-slow-clear');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: articulation lesson renders 6 techniques with source labels', hubHtml.indexOf('Slow down on purpose') !== -1 && hubHtml.indexOf('Belly breathing') !== -1 && hubHtml.indexOf('Strategic pausing') !== -1 && hubHtml.indexOf('Cut the filler words') !== -1 && hubHtml.indexOf('Source: Marco Polito') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1);
  // A situation lesson renders its 6 phrases with source labels, and its dialogue uses further phrases.
  ctx.showLearningLesson('c1-articulation', 'c1-art-meetings-1');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: meetings lesson renders 6 phrases with source labels', hubHtml.indexOf('I will need to look into that further') !== -1 && hubHtml.indexOf('Building on what Priya said') !== -1 && hubHtml.indexOf('Source: Harvard Business Review') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1);
  check('course: meetings dialogue uses further phrases from the same situation', hubHtml.indexOf('Before we dive in') !== -1 && hubHtml.indexOf('key takeaway here') !== -1);
  // A story lesson renders the full story with a Listen button, key phrases, practice, takeaway and reference.
  ctx.showLearningLesson('c1-stories', 'c1-story-jobs');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: story lesson renders story text + key phrases + reference + practice + takeaway', hubHtml.indexOf('calligraphy class') !== -1 && hubHtml.indexOf('Stay hungry. Stay foolish.') !== -1 && hubHtml.indexOf('Connecting the dots') !== -1 && hubHtml.indexOf('Reference: Steve Jobs') !== -1 && hubHtml.indexOf('Structure a talk around stories') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1 && hubHtml.indexOf('Practice dialogue') === -1);
  // Story Listen goes native-first.
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: fakeTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? fakeTts : null) };
  ttsCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningStory('c1-stories', 'c1-story-jobs');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: story Listen calls the native plugin first', ttsCalls.filter((c) => c[0] === 'speak').length === 1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Stanford') !== -1 /* chunked: calligraphy is in a later chunk */ && ttsCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && hubHtml.indexOf('Stop') !== -1 && (els['toast'].textContent || '') === '');
  ctx.stopLearningSpeech();
  ttsResolve();
  await sleep(10);
  ctx.Capacitor = savedCapTts;
  // Marking a story lesson complete counts toward the 70 and the module's 10, and keeps the old progress.
  ctx.toggleLearningLessonDone('c1-stories', 'c1-story-jobs');
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: progress counts the originals + the US lesson + the story (4 of 100, module 1 of 5)', hubHtml.indexOf('4 of 100 lessons complete') !== -1 && hubHtml.indexOf('1 of 5 complete') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-fluency-linking') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-active-listening') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-us-everyday-expressions') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-story-jobs') !== -1);
  // (e5) The five new story lessons: Malala renders fully, its Listen goes native-first,
  // and marking it complete counts toward the 70 and the module's 10.
  ctx.showLearningLesson('c1-stories', 'c1-story-malala');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: new Malala story lesson renders story text + key phrases + reference + practice + takeaway', hubHtml.indexOf('Swat Valley') !== -1 && hubHtml.indexOf('One child, one teacher') !== -1 && hubHtml.indexOf('Reference: Malala Yousafzai') !== -1 && hubHtml.indexOf('Speak plainly and personally') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1 && hubHtml.indexOf('Listen') !== -1 && hubHtml.indexOf('Practice dialogue') === -1);
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { TextToSpeech: fakeTts }, registerPlugin: (n) => (n === 'TextToSpeech' ? fakeTts : null) };
  ttsCalls.length = 0;
  els['toast'].textContent = '';
  ctx.speakLearningStory('c1-stories', 'c1-story-malala');
  await sleep(10);
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: new story Listen calls the native plugin first', ttsCalls.filter((c) => c[0] === 'speak').length === 1 && ttsCalls.filter((c) => c[0] === 'speak')[0][1].indexOf('Swat Valley') !== -1 /* chunked: United Nations is in a later chunk */ && ttsCalls.filter((c) => c[0] === 'speak')[0][2] === 'en-US' && hubHtml.indexOf('Stop') !== -1 && (els['toast'].textContent || '') === '');
  ctx.stopLearningSpeech();
  ttsResolve();
  await sleep(10);
  ctx.Capacitor = savedCapTts;
  ctx.toggleLearningLessonDone('c1-stories', 'c1-story-malala');
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: progress counts the originals + the US lesson + the stories (5 of 100, module 2 of 10)', hubHtml.indexOf('5 of 100 lessons complete') !== -1 && hubHtml.indexOf('2 of 10 complete') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-fluency-linking') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-active-listening') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-us-everyday-expressions') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-story-jobs') !== -1 && (store['ksri_learning_progress'] || '').indexOf('c1-story-malala') !== -1);
  ctx.showLearningStage('c1-daily-conversation');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Module 10 lists Daily Conversation lessons', hubHtml.indexOf('Daily Conversation') !== -1 && hubHtml.indexOf('Greetings') !== -1 && hubHtml.indexOf('Emergencies') !== -1);
  ctx.showLearningLesson('c1-daily-conversation', 'c1-daily-greetings');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Module 10 lesson renders items + dialogue + Listen + practice', hubHtml.indexOf('lovely to finally meet you') !== -1 && hubHtml.indexOf('Listen') !== -1 && hubHtml.indexOf('Speaking practice') !== -1 && hubHtml.indexOf('Mark complete') !== -1);
  // (f) The four bigger lists render their grown counts with meaning + example, no duplicate titles.
  const bigger = ['phrases', 'idioms', 'words', 'expressions'].map((id) => ctx.KSRI_LEARNING_CONTENT.categories.find((c) => c.id === id));
  const biggerCounts = { phrases: 171, idioms: 136, words: 281, expressions: 40 };
  check('course: four lists grew to 171/136/281/40 with no duplicate titles', bigger.every((c) => c.entries.length === biggerCounts[c.id] && new Set(c.entries.map((e) => e.title.toLowerCase())).size === biggerCounts[c.id]));
  check('course: the original 30 stay first in each list', bigger.every((c) => c.entries.slice(0, 30).every((e) => !e.source)) && bigger[0].entries[0].title === 'To cut a long story short' && bigger[0].entries[29].title === 'To see eye to eye' && bigger[1].entries[0].title === 'Break the ice' && bigger[1].entries[29].title === 'Miss the boat' && bigger[2].entries[0].title === 'Meticulous (adjective)' && bigger[2].entries[29].title === 'Proactive (adjective)' && bigger[3].entries[0].title.indexOf('agree more') !== -1 && bigger[3].entries[29].title.indexOf('not sure I follow') !== -1);
  check('course: every new list entry carries a source', bigger.every((c) => c.entries.slice(30).every((e) => typeof e.source === 'string' && e.source.length > 0)));
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: hub home shows the grown list counts', hubHtml.indexOf('171 items') !== -1 && hubHtml.indexOf('136 items') !== -1 && hubHtml.indexOf('281 items') !== -1 && hubHtml.indexOf('40 items') !== -1);
  ctx.showLearningCategory('phrases');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: phrases grew to 171 with meaning + example', (hubHtml.match(/class="learn-entry"/g) || []).length === 171 && hubHtml.indexOf('To play it by ear') !== -1 && hubHtml.indexOf('decide as you go along') !== -1 && hubHtml.indexOf('To see eye to eye') !== -1 && hubHtml.indexOf('agree with someone') !== -1);
  check('course: a new phrase renders with its source label (newspaper + podcast)', hubHtml.indexOf('Trade concessions') !== -1 && hubHtml.indexOf('Source: New York Times') !== -1 && hubHtml.indexOf('Jack up the prices') !== -1 && hubHtml.indexOf('Source: Planet Money') !== -1);
  ctx.showLearningCategory('idioms');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: idioms grew to 136', (hubHtml.match(/class="learn-entry"/g) || []).length === 136 && hubHtml.indexOf('A piece of cake') !== -1 && hubHtml.indexOf('Very easy') !== -1 && hubHtml.indexOf('Miss the boat') !== -1);
  check('course: a new idiom renders with its source label (magazine + TED + podcast)', hubHtml.indexOf('A blind spot') !== -1 && hubHtml.indexOf('Source: Harvard Business Review') !== -1 && hubHtml.indexOf('Not our first rodeo') !== -1 && hubHtml.indexOf('Source: TED') !== -1 && hubHtml.indexOf('Silver lining') !== -1 && hubHtml.indexOf('Source: Freakonomics Radio') !== -1);
  ctx.showLearningCategory('words');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: words grew to 281', (hubHtml.match(/class="learn-entry"/g) || []).length === 281 && hubHtml.indexOf('Diligent') !== -1 && hubHtml.indexOf('Hard-working and careful') !== -1 && hubHtml.indexOf('Proactive') !== -1);
  check('course: a new word renders with its source label (interview + TED)', hubHtml.indexOf('Distinctive') !== -1 && hubHtml.indexOf('Source: McKinsey') !== -1 && hubHtml.indexOf('Contemptuous') !== -1 && hubHtml.indexOf('Source: TED') !== -1);
  ctx.showLearningCategory('expressions');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: expressions grew to 40', (hubHtml.match(/class="learn-entry"/g) || []).length === 40 && hubHtml.indexOf('Could you walk me through it?') !== -1 && hubHtml.indexOf('explain it step by step') !== -1);
  check('course: a new expression renders with its source label (magazine)', hubHtml.indexOf('Complement rather than rival') !== -1 && hubHtml.indexOf('Source: The Atlantic') !== -1);
  // (g) The five new conversations render full lines + transcript + Listen.
  ctx.showLearningCategory('conversations');
  ctx.showLearningConversation('job-interview');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: job interview dialogue renders full lines + transcript + Listen', hubHtml.indexOf('Transcript') !== -1 && hubHtml.indexOf('Tell me about yourself') !== -1 && hubHtml.indexOf('what does success look like') !== -1 && hubHtml.indexOf('Listen') !== -1);
  ctx.showLearningConversation('salary-negotiation');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: salary negotiation dialogue renders', hubHtml.indexOf('discuss my compensation') !== -1 && hubHtml.indexOf('meet in the middle') !== -1);
  ctx.showLearningConversation('presentation-qa');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: presentation Q&A dialogue renders', hubHtml.indexOf('one-off licence fee') !== -1 && hubHtml.indexOf('Happy to take questions') !== -1);
  ctx.showLearningConversation('client-call');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: client call dialogue renders', hubHtml.indexOf('dashboard has been down') !== -1 && hubHtml.indexOf('keep you updated every hour') !== -1);
  ctx.showLearningConversation('networking');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: networking dialogue renders', hubHtml.indexOf('What brings you here today') !== -1 && hubHtml.indexOf('best coffee stand') !== -1);
  els['toast'].textContent = '';
  ctx.speakLearningDialogue('job-interview');
  check('course: Listen on a new dialogue toasts plainly without speechSynthesis', (els['toast'].textContent || '').indexOf('Audio is not available') !== -1);
  // (h) Etiquette renders 12 do’s and 10 don’ts.
  ctx.showLearningCategory('etiquette');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: etiquette renders 12 do’s and 10 don’ts', (hubHtml.match(/class="learn-entry"/g) || []).length === 22 && hubHtml.indexOf('Start and end the meeting on time') !== -1 && hubHtml.indexOf('Don’t multitask') !== -1);
  // (i) The nine categories, Telugu/Hindi levels and Listen guard still behave as before.
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: the nine categories still list after the course additions', ['Advanced Phrases', 'Idioms', 'Advanced Words', 'Advanced Expressions', 'Vocabulary Upgrade', 'Conversations', 'Meeting Etiquette', 'Telugu Letters', 'Hindi Letters'].every((t) => hubHtml.indexOf(t) !== -1));
  ctx.showLearningCategory('telugu');
  ctx.showLearningLevel('telugu', 'telugu-vowels');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: Telugu levels still render after the course additions', hubHtml.indexOf('అ') !== -1 && hubHtml.indexOf('amma') !== -1);
  ctx.learningBack();
  ctx.learningBack();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('course: back from a level returns to the hub list', hubHtml.indexOf('Your course') !== -1 && hubHtml.indexOf('అ') === -1);
  ctx.closeLearningHub();
  check('course: closing the hub hides it', els['learning-screen']._cls.has('hidden'));

  // ---- Learning updates from GitHub (Update button) ----
  // The button sits on the hub home, the English list screens and
  // the Telugu / Hindi screens, all calling one shared handler.
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: hub home shows the Update card', hubHtml.indexOf('Get more content') !== -1 && hubHtml.indexOf('updateLearningContent()') !== -1);
  ctx.showLearningCategory('phrases');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: English list screen shows the Update button', hubHtml.indexOf('updateLearningContent()') !== -1 && hubHtml.indexOf('Update') !== -1 && hubHtml.indexOf('New from updates') === -1);
  ctx.showLearningCategory('telugu');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: Telugu screen shows the Update button, no practice level yet', hubHtml.indexOf('updateLearningContent()') !== -1 && hubHtml.indexOf('More Practice') === -1);
  ctx.showLearningCategory('hindi');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: Hindi screen shows the Update button', hubHtml.indexOf('updateLearningContent()') !== -1);
  // A fetch merges new items, skips duplicates + malformed items,
  // persists extras + version, and leaves progress untouched.
  let updateFetchUrl = null, updateFetchOpts = null;
  const updatePayload = {
    version: 1,
    english: {
      phrases: [
        { title: 'To keep the momentum going', meaning: 'To continue making progress after a good start.', example: 'Sales are rising — let us keep the momentum going.' },
        { title: 'To test the waters', meaning: 'To try something cautiously to see how it is received.', example: 'We tested the waters with a small pilot group first.' },
        { title: 'To cut a long story short', meaning: 'Duplicate of a bundled phrase — must be skipped.', example: 'Duplicate example.' },
        { title: 'Broken entry', meaning: 'Missing its example — must be skipped.' }
      ],
      words: [
        { title: 'Sustainable', meaning: 'Able to continue for a long time without harming the environment.', example: 'The factory switched to sustainable packaging.' }
      ]
    },
    telugu: [
      { letter: 'పాఠశాల', name: 'Practice word', roman: 'pāṭhaśāla', hint: 'School.', example: 'పా + ఠ + శా + ల = పాఠశాల' },
      { letter: 'గ్రంథాలయం', name: 'Practice word', roman: 'granthalayaṁ', hint: 'Library.', example: 'గ్రం + థా + ల + యం = గ్రంథాలయం' },
      { letter: 'అమ్మ', name: 'Practice word', roman: 'amma', hint: 'Duplicate of a bundled word — must be skipped.', example: 'అ + మ్మ = అమ్మ' }
    ],
    hindi: [
      { letter: 'पुस्तकालय', name: 'Practice word', roman: 'pustakālay', hint: 'Library.', example: 'पुस्तक + आलय = पुस्तकालय' }
    ]
  };
  ctx.fetch = (url, opts) => {
    updateFetchUrl = url; updateFetchOpts = opts;
    return Promise.resolve({ ok: true, json: () => Promise.resolve(updatePayload) });
  };
  els['toast'].textContent = '';
  ctx.updateLearningContent();
  await sleep(10);
  check('updates: fetch hits the GitHub raw file with cache bypass', !!updateFetchUrl && updateFetchUrl.indexOf('https://raw.githubusercontent.com/hadhvikcc-ux/Ksri/main/content/learning-updates.json?t=') === 0 && !!updateFetchOpts && updateFetchOpts.cache === 'no-store');
  check('updates: toast reports the added count (dupes + broken skipped)', (els['toast'].textContent || '').indexOf('Added 6 new items') !== -1);
  check('updates: extras + version persist in ksri_learning_updates', (store['ksri_learning_updates'] || '').indexOf('"version":1') !== -1 && (store['ksri_learning_updates'] || '').indexOf('To keep the momentum going') !== -1 && (store['ksri_learning_updates'] || '').indexOf('పాఠశాల') !== -1);
  check('updates: learner progress is untouched', (store['ksri_learning_progress'] || '').indexOf('c1-fluency-linking') !== -1);
  ctx.showLearningCategory('phrases');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: phrases list grows, bundled first, extras under their label', (hubHtml.match(/class="learn-entry"/g) || []).length === 173 && hubHtml.indexOf('To cut a long story short') < hubHtml.indexOf('New from updates') && hubHtml.indexOf('New from updates') < hubHtml.indexOf('To keep the momentum going') && hubHtml.indexOf('To test the waters') !== -1 && hubHtml.indexOf('Broken entry') === -1);
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: hub counts include fetched extras', hubHtml.indexOf('173 items') !== -1 && hubHtml.indexOf('282 items') !== -1 && hubHtml.indexOf('136 items') !== -1 && hubHtml.indexOf('6 levels') !== -1);
  ctx.showLearningCategory('telugu');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: Telugu gains a More Practice level with its count', hubHtml.indexOf('More Practice — New Words') !== -1 && hubHtml.indexOf('2 items') !== -1 && hubHtml.indexOf('Level 5') < hubHtml.indexOf('More Practice'));
  ctx.showLearningLevel('telugu', 'telugu-more-practice');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: More Practice renders the fetched words', hubHtml.indexOf('పాఠశాల') !== -1 && hubHtml.indexOf('pāṭhaśāla') !== -1 && hubHtml.indexOf('గ్రంథాలయం') !== -1 && hubHtml.indexOf('Library.') !== -1);
  ctx.learningBack();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: back from More Practice returns to the level list', hubHtml.indexOf('Level 1') !== -1 && hubHtml.indexOf('పాఠశాల') === -1);
  ctx.showLearningCategory('hindi');
  ctx.showLearningLevel('hindi', 'hindi-more-practice');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: Hindi More Practice renders the fetched word', hubHtml.indexOf('पुस्तकालय') !== -1 && hubHtml.indexOf('pustakālay') !== -1);
  // A repeat tap with the same file adds nothing and says so.
  els['toast'].textContent = '';
  ctx.updateLearningContent();
  await sleep(10);
  check('updates: repeat tap toasts already up to date', (els['toast'].textContent || '').indexOf('Already up to date') !== -1);
  ctx.showLearningCategory('phrases');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: repeat tap does not duplicate items', (hubHtml.match(/class="learn-entry"/g) || []).length === 173);
  // Offline / failed fetch: honest toast, lists unchanged.
  ctx.fetch = () => Promise.reject(new Error('offline'));
  els['toast'].textContent = '';
  ctx.updateLearningContent();
  await sleep(10);
  check('updates: offline fetch toasts honestly, never fakes success', (els['toast'].textContent || '').indexOf('Could not fetch updates') !== -1 && (els['toast'].textContent || '').indexOf('Added') === -1);
  ctx.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
  els['toast'].textContent = '';
  ctx.updateLearningContent();
  await sleep(10);
  check('updates: a bad response toasts honestly too', (els['toast'].textContent || '').indexOf('Could not fetch updates') !== -1);
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('updates: failed fetches leave the lists unchanged', hubHtml.indexOf('173 items') !== -1 && hubHtml.indexOf('282 items') !== -1);
  delete ctx.fetch;
  ctx.closeLearningHub();

  // ---- Clean duplicate images (KsriMediaCleaner fake) ----
  // Pure logic first: hash distance, sensitivity thresholds,
  // best-pick rules, delete-folder exclusion, grouping, plan.
  check('dupclean: identical hashes have distance 0', ctx.dupHashDistance('0123456789abcdef', '0123456789abcdef') === 0);
  check('dupclean: sensitivity levels are strict 4 / balanced 8 / loose 12',
    ctx.DUP_SENSITIVITY_LEVELS.strict === 4 &&
    ctx.DUP_SENSITIVITY_LEVELS.balanced === 8 &&
    ctx.DUP_SENSITIVITY_LEVELS.loose === 12);
  const dupImg = (id, hash, w, h, size, path, taken) => ({ id, hash, width: w, height: h, size, path, dateTaken: taken, dateAdded: taken });
  // Threshold boundaries, one pair per plan so union-find
  // chaining cannot blur the boundary being tested.
  const dupBase = dupImg(100, '0000000000000000', 4000, 3000, 5000000, 'DCIM/Camera/', 1000);
  const dupAt = (bits) => dupImg(100 + bits, (Math.pow(2, bits) - 1).toString(16).padStart(16, '0'), 2000, 1500, 1000000, 'Pictures/WhatsApp/', 2000);
  const dupGroupsAt = (bits, limit) => ctx.dupCleanPlan([dupBase, dupAt(bits)], limit).groups.length;
  check('dupclean: strict groups 4 bits, not 5', dupGroupsAt(4, 4) === 1 && dupGroupsAt(5, 4) === 0);
  check('dupclean: balanced groups 5 and 8 bits, not 9',
    dupGroupsAt(5, 8) === 1 && dupGroupsAt(8, 8) === 1 && dupGroupsAt(9, 8) === 0);
  check('dupclean: loose groups 9 and 12 bits, not 13',
    dupGroupsAt(9, 12) === 1 && dupGroupsAt(12, 12) === 1 && dupGroupsAt(13, 12) === 0);
  check('dupclean: default plan threshold is balanced (8)',
    ctx.dupCleanPlan([dupBase, dupAt(8)]).groups.length === 1 &&
    ctx.dupCleanPlan([dupBase, dupAt(9)]).groups.length === 0);
  check('dupclean: best pick prefers highest resolution',
    ctx.pickBestImage([dupImg(1, 'a', 1000, 750, 9000000, 'DCIM/', 100), dupImg(2, 'a', 4000, 3000, 100, 'DCIM/', 200)]).id === 2);
  check('dupclean: best pick then prefers largest file over oldest',
    ctx.pickBestImage([dupImg(1, 'a', 4000, 3000, 4000000, 'DCIM/', 100), dupImg(2, 'a', 4000, 3000, 5000000, 'DCIM/', 200)]).id === 2);
  check('dupclean: best pick then prefers the oldest (the original)',
    ctx.pickBestImage([dupImg(1, 'a', 4000, 3000, 5000000, 'DCIM/', 200), dupImg(2, 'a', 4000, 3000, 5000000, 'DCIM/', 100)]).id === 2);
  check('dupclean: delete-folder paths are recognised, lookalikes are not',
    ctx.isDupDeleteFolderPath('Pictures/KsriDelete/') === true &&
    ctx.isDupDeleteFolderPath('Pictures/KsriDelete') === true &&
    ctx.isDupDeleteFolderPath('/storage/emulated/0/Pictures/KsriDelete/') === true &&
    ctx.isDupDeleteFolderPath('Pictures/WhatsApp/') === false &&
    ctx.isDupDeleteFolderPath('Pictures/KsriDeleteOld/') === false);
  // A keeper + 3 duplicates (identical, 1-bit and 6-bit hashes),
  // one distant photo, one already in the delete folder, one
  // undecodable (no hash), one 13-bits-away photo (disjoint bits,
  // so no chaining) that must not join at any sensitivity.
  const dupItems = [
    dupImg(1, '0000000000000000', 4000, 3000, 5000000, 'DCIM/Camera/', 1000),
    dupImg(2, '0000000000000001', 2000, 1500, 1000000, 'Pictures/WhatsApp/', 2000),
    dupImg(3, '0000000000000000', 4000, 3000, 4000000, 'DCIM/Camera/', 500),
    dupImg(7, '000000000000003f', 1000, 750, 500000, 'Download/', 3000),
    dupImg(4, 'ffffffffffffffff', 4000, 3000, 6000000, 'DCIM/Camera/', 1000),
    dupImg(5, '0000000000000000', 4000, 3000, 5000000, 'Pictures/KsriDelete/', 1000),
    dupImg(6, null, 4000, 3000, 5000000, 'DCIM/Camera/', 1000),
    dupImg(8, '00000001fff00000', 4000, 3000, 5000000, 'DCIM/Camera/', 1000)
  ];
  const dupPlan = ctx.dupCleanPlan(dupItems);
  check('dupclean: grouping finds one group, distant/delete-folder/undecodable excluded',
    dupPlan.groups.length === 1 && dupPlan.duplicateCount === 3);
  check('dupclean: keeper is the best copy and never in the duplicates',
    dupPlan.groups[0].keeper.id === 1 &&
    dupPlan.groups[0].duplicates.map((d) => d.id).sort().join(',') === '2,3,7');
  check('dupclean: duplicate bytes are summed for the summary', dupPlan.duplicateBytes === 5500000);
  check('dupclean: strict drops the 6-bit copy, loose keeps the group, 13-bit never joins',
    ctx.dupCleanPlan(dupItems, 4).groups[0].duplicates.map((d) => d.id).sort().join(',') === '2,3' &&
    ctx.dupCleanPlan(dupItems, 12).duplicateCount === 3);
  // Chaining: A~B and B~C within Balanced, A~C outside it — all
  // three still form one group (union-find transitivity), which
  // the segment-bucket candidate filter must not break.
  const dupChain = [
    dupImg(201, '0000000000000000', 4000, 3000, 5000000, 'DCIM/Camera/', 1000),
    dupImg(202, '00000000000000ff', 2000, 1500, 1000000, 'DCIM/Camera/', 2000),
    dupImg(203, '000000000000ffff', 1000, 750, 500000, 'DCIM/Camera/', 3000)
  ];
  check('dupclean: chained similarities form one group at Balanced',
    ctx.dupHashDistance(dupChain[0].hash, dupChain[2].hash) === 16 &&
    ctx.dupCleanPlan(dupChain, 8).groups.length === 1 &&
    ctx.dupCleanPlan(dupChain, 8).duplicateCount === 2);
  // Scale: 3,000 deterministic pseudo-random photos + 50 planted
  // duplicate pairs — every planted pair must be found (the
  // candidate filter misses nothing) and regrouping stays fast.
  let dupSeed = 1234567;
  const dupRnd = () => { dupSeed = (dupSeed * 1103515245 + 12345) % 2147483648; return dupSeed / 2147483648; };
  const dupMany = [];
  for (let i = 0; i < 3000; i++) {
    let h = '';
    for (let j = 0; j < 16; j++) h += '0123456789abcdef'[Math.floor(dupRnd() * 16)];
    dupMany.push(dupImg(1000 + i, h, 4000, 3000, 1000000, 'DCIM/Camera/', i));
  }
  for (let i = 0; i < 50; i++) {
    const b = dupMany[i].hash;
    const v = (parseInt(b.slice(-4), 16) ^ 3).toString(16).padStart(4, '0');
    dupMany.push(dupImg(5000 + i, b.slice(0, 12) + v, 2000, 1500, 500000, 'Pictures/WhatsApp/', 9000 + i));
  }
  const dupManyPlan = ctx.dupCleanPlan(dupMany, 8);
  check('dupclean: all 50 planted pairs found among 3,050 photos',
    dupManyPlan.duplicateCount >= 50 &&
    dupManyPlan.groups.filter((g) => g.duplicates.some((d) => d.id >= 5000)).length === 50);

  // Full flow against a fake native plugin.
  const dupCalls = [];
  let dupAccess = 'granted';
  let dupVideoAccess = 'granted';
  let deleteFolderItemsFake = [];
  let screenshotItemsFake = [];
  let biggestItemsFake = [];
  let blurItemsFake = [];
  let videoItemsFake = [];
  let chatItemsFake = [];
  let burstItemsFake = [];
  let darkItemsFake = [];
  let dashboardFake = null;
  let dupAllFiles = false;
  let dupAllFilesSupported = true;
  let dupScanItems = dupItems;
  const fakeCleaner = {
    checkPhotoAccess: () => Promise.resolve({ state: dupAccess, sdk: 35 }),
    checkVideoAccess: () => Promise.resolve({ state: dupVideoAccess, sdk: 35 }),
    requestVideoAccess: () => { dupCalls.push(['requestVideoAccess']); return Promise.resolve({ state: dupVideoAccess, sdk: 35 }); },
    cleanupSummary: () => Promise.resolve({
      deleteCount: deleteFolderItemsFake.length,
      deleteBytes: deleteFolderItemsFake.reduce((sum, i) => sum + i.size, 0),
      screenshotCount: screenshotItemsFake.length,
      screenshotBytes: screenshotItemsFake.reduce((sum, i) => sum + i.size, 0),
      biggestBytes: biggestItemsFake.reduce((m, i) => Math.max(m, i.size), 0),
      chatCount: chatItemsFake.length,
      chatBytes: chatItemsFake.reduce((sum, i) => sum + i.size, 0)
    }),
    listDeleteFolder: () => {
      dupCalls.push(['listDeleteFolder']);
      return Promise.resolve({
        items: deleteFolderItemsFake.slice(),
        totalBytes: deleteFolderItemsFake.reduce((sum, i) => sum + i.size, 0)
      });
    },
    deleteFromDeleteFolder: (opts) => {
      dupCalls.push(['deleteFromDeleteFolder', opts.items.map((i) => i.kind + ':' + i.id)]);
      return Promise.resolve({
        deleted: opts.items.map((i) => i.id),
        deletedItems: opts.items.slice(),
        failed: [], cancelled: false,
        mode: dupAllFiles ? 'automatic' : 'approval'
      });
    },
    restoreFromDeleteFolder: (opts) => {
      dupCalls.push(['restoreFromDeleteFolder', opts.items.map((i) => i.kind + ':' + i.id)]);
      return Promise.resolve({
        moved: opts.items.map((i) => i.id),
        movedItems: opts.items.slice(),
        failed: [], cancelled: false,
        mode: dupAllFiles ? 'automatic' : 'approval'
      });
    },
    listScreenshots: () => {
      dupCalls.push(['listScreenshots']);
      return Promise.resolve({ items: screenshotItemsFake.slice(), totalBytes: 0 });
    },
    listBiggest: (opts) => {
      dupCalls.push(['listBiggest', opts && opts.limit]);
      return Promise.resolve({ items: biggestItemsFake.slice() });
    },
    scanBlur: () => {
      dupCalls.push(['scanBlur']);
      if (fakeCleaner._batch) fakeCleaner._batch({ tool: 'blur', items: blurItemsFake, scanned: blurItemsFake.length, total: blurItemsFake.length });
      return Promise.resolve({ total: blurItemsFake.length, scanned: blurItemsFake.length, skipped: 1, cached: 2, cancelled: false });
    },
    scanVideos: () => {
      dupCalls.push(['scanVideos']);
      if (fakeCleaner._batch) fakeCleaner._batch({ tool: 'videos', items: videoItemsFake, scanned: videoItemsFake.length, total: videoItemsFake.length });
      return Promise.resolve({ total: videoItemsFake.length, scanned: videoItemsFake.length, skipped: 0, cached: 0, cancelled: false });
    },
    listChatMedia: () => {
      dupCalls.push(['listChatMedia']);
      return Promise.resolve({ items: chatItemsFake.slice() });
    },
    storageDashboard: () => {
      dupCalls.push(['storageDashboard']);
      return Promise.resolve(dashboardFake);
    },
    scanBurst: () => {
      dupCalls.push(['scanBurst']);
      if (fakeCleaner._batch) fakeCleaner._batch({ tool: 'burst', items: burstItemsFake, scanned: burstItemsFake.length, total: burstItemsFake.length });
      return Promise.resolve({ total: burstItemsFake.length, scanned: burstItemsFake.length, skipped: 0, cached: 3, cancelled: false });
    },
    scanExposure: () => {
      dupCalls.push(['scanExposure']);
      if (fakeCleaner._batch) fakeCleaner._batch({ tool: 'dark', items: darkItemsFake, scanned: darkItemsFake.length, total: darkItemsFake.length });
      return Promise.resolve({ total: darkItemsFake.length, scanned: darkItemsFake.length, skipped: 0, cached: 0, cancelled: false });
    },
    requestPhotoAccess: () => { dupCalls.push(['requestPhotoAccess']); return Promise.resolve({ state: dupAccess, sdk: 35 }); },
    openAppSettings: () => { dupCalls.push(['openAppSettings']); return Promise.resolve({ opened: true }); },
    checkAllFilesAccess: () => Promise.resolve({ granted: dupAllFiles, supported: dupAllFilesSupported, sdk: 35 }),
    openAllFilesAccessSettings: () => {
      dupCalls.push(['openAllFilesAccessSettings']);
      return Promise.resolve({ opened: true, granted: dupAllFiles, supported: dupAllFilesSupported, sdk: 35 });
    },
    addListener: (name, fn) => { dupCalls.push(['addListener', name]); fakeCleaner._batch = fn; return Promise.resolve({ remove: () => {} }); },
    scanImages: () => {
      dupCalls.push(['scanImages']);
      if (fakeCleaner._batch) fakeCleaner._batch({ items: dupScanItems, scanned: dupScanItems.length, total: dupScanItems.length });
      return Promise.resolve({ total: dupScanItems.length, scanned: dupScanItems.length, skipped: 1, cached: 5, cancelled: false });
    },
    cancelScan: () => Promise.resolve(),
    getThumbnails: (opts) => {
      const refs = opts.items || (opts.ids || []).map((id) => ({ id, kind: 'image' }));
      dupCalls.push(['getThumbnails', refs.map((r) => r.id)]);
      const t = {}; refs.forEach((r) => { t[r.kind + ':' + r.id] = 'data:image/jpeg;base64,AAAA'; });
      return Promise.resolve({ thumbnails: t });
    },
    moveToDeleteFolder: (opts) => {
      const refs = opts.items || (opts.ids || []).map((id) => ({ id, kind: 'image' }));
      dupCalls.push(['moveToDeleteFolder', refs.map((r) => r.id),
        refs.map((r) => r.kind + ':' + r.id)]);
      return Promise.resolve({
        moved: refs.map((r) => r.id), movedItems: refs.slice(),
        failed: [], cancelled: false,
        mode: dupAllFiles ? 'automatic' : 'approval'
      });
    }
  };
  const notifCalls = [];
  let notifPerm = 'granted';
  const fakeNotifications = {
    checkPermissions: () => Promise.resolve({ display: notifPerm }),
    requestPermissions: () => { notifCalls.push(['requestPermissions']); return Promise.resolve({ display: notifPerm }); },
    schedule: (opts) => { notifCalls.push(['schedule', opts.notifications]); return Promise.resolve({ notifications: opts.notifications }); },
    cancel: (opts) => { notifCalls.push(['cancel', opts.notifications]); return Promise.resolve(); },
    addListener: (name, fn) => { notifCalls.push(['addListener', name]); fakeNotifications._tap = fn; return Promise.resolve({ remove: () => {} }); }
  };
  ctx.Capacitor = { isNativePlatform: () => true,
    Plugins: { KsriMediaCleaner: fakeCleaner, LocalNotifications: fakeNotifications },
    registerPlugin: (n) => (n === 'KsriMediaCleaner' ? fakeCleaner
      : n === 'LocalNotifications' ? fakeNotifications : null) };
  ctx.renderSettings();
  const dupSettingsHtml = els['settings-list'].innerHTML || '';
  check('cleanup: Settings row renders with its handler',
    dupSettingsHtml.indexOf('Clean up photos') !== -1 &&
    dupSettingsHtml.indexOf('onclick="openPhotoCleanup()"') !== -1);
  const dupVisStart = (listeners['visibilitychange'] || []).length;
  ctx.openDupCleaner();
  await sleep(10);
  let dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: hub lists all ten tools with handlers, grouped, plus reminder toggle',
    ['Storage dashboard', 'Duplicate images', 'KsriDelete review', 'Blurry photos',
     'Screenshots', 'Biggest files', 'Video duplicates', 'Chat-app media',
     'Best of burst', 'Dark &amp; overexposed'].every((t) => dupHtml.indexOf(t) !== -1) &&
    ['Overview', 'Find duplicates', 'Clear clutter'].every((t) => dupHtml.indexOf(t) !== -1) &&
    dupHtml.indexOf("openCleanupTool('duplicates')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('delete')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('blur')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('screenshots')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('biggest')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('videos')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('chat')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('dashboard')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('burst')") !== -1 &&
    dupHtml.indexOf("openCleanupTool('dark')") !== -1 &&
    dupHtml.indexOf('Monthly cleanup reminder: off') !== -1 &&
    dupHtml.indexOf('onclick="toggleCleanupReminder()">Turn on monthly reminder') !== -1);
  ctx.openCleanupTool('duplicates');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: intro explains keep-best, Delete folder, no permanent delete',
    dupHtml.indexOf('Scan my photos') !== -1 &&
    dupHtml.indexOf('Pictures/KsriDelete') !== -1 &&
    dupHtml.indexOf('Nothing is permanently deleted') !== -1);
  check('dupclean: intro states approval mode and offers automatic moves while All-files is off',
    dupHtml.indexOf('Moves: Android will ask your approval once') !== -1 &&
    dupHtml.indexOf('onclick="enableAutomaticDupMoves()">Enable automatic moves') !== -1 &&
    dupHtml.indexOf('full file access once') !== -1 &&
    dupHtml.indexOf('Moves: automatic') === -1);
  ctx.enableAutomaticDupMoves();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: Enable automatic moves deep-links to All-files settings, mode unchanged until granted',
    dupCalls.some((c) => c[0] === 'openAllFilesAccessSettings') &&
    dupHtml.indexOf('Moves: Android will ask your approval once') !== -1);
  // Granting in Android Settings is picked up on return to the
  // foreground, with a clear confirmation and automatic wording.
  dupAllFiles = true;
  els['toast'].textContent = '';
  listeners['visibilitychange'][dupVisStart]();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: foreground re-check turns automatic moves on with confirmation',
    dupHtml.indexOf('Moves: automatic — All files access is on') !== -1 &&
    dupHtml.indexOf('onclick="enableAutomaticDupMoves()"') === -1 &&
    (els['toast'].textContent || '').indexOf('Automatic moves are on') !== -1);
  check('dupclean: no partial-access banner with full access',
    dupHtml.indexOf('Ksri can only see some of your photos') === -1);
  ctx.startDupScan();
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: granted access scans without re-asking',
    !dupCalls.some((c) => c[0] === 'requestPhotoAccess'));
  check('dupclean: results summarise groups, duplicates and space',
    dupHtml.indexOf('1 duplicate group') !== -1 &&
    dupHtml.indexOf('3 duplicate images') !== -1 &&
    dupHtml.indexOf('Move 3 duplicates to Delete folder') !== -1);
  check('dupclean: results use automatic wording, no approval-dialog promise',
    dupHtml.indexOf('Moves: automatic — All files access is on') !== -1 &&
    dupHtml.indexOf('Duplicates move automatically — no approval dialog.') !== -1 &&
    dupHtml.indexOf('Moves: Android will ask your approval once') === -1);
  check('dupclean: summary reports skipped and cache-recognised photos honestly',
    dupHtml.indexOf('1 photo could not be read and was skipped') !== -1 &&
    dupHtml.indexOf('5 recognised from the last scan') !== -1);
  check('dupclean: sensitivity selector renders with Balanced active',
    dupHtml.indexOf('Similarity') !== -1 &&
    dupHtml.indexOf("setDupSensitivity('strict')") !== -1 &&
    dupHtml.indexOf("setDupSensitivity('balanced')") !== -1 &&
    dupHtml.indexOf("setDupSensitivity('loose')") !== -1 &&
    (dupHtml.match(/chip active/g) || []).length === 1);
  check('dupclean: keeper marked Keep once, duplicates marked Move',
    (dupHtml.match(/dup-chip keep/g) || []).length === 1 &&
    (dupHtml.match(/dup-chip move/g) || []).length === 3);
  check('dupclean: thumbnails fetched for grouped images and rendered',
    dupCalls.some((c) => c[0] === 'getThumbnails') &&
    dupHtml.indexOf('data:image/jpeg;base64,AAAA') !== -1);
  // Sensitivity regroups instantly from scanned hashes: no
  // rescan, no thumbnail refetch for images already shown.
  const dupScansBefore = dupCalls.filter((c) => c[0] === 'scanImages').length;
  const dupThumbsBefore = dupCalls.filter((c) => c[0] === 'getThumbnails').length;
  ctx.setDupSensitivity('strict');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: Strict regroups instantly (6-bit copy drops out)',
    dupHtml.indexOf('Move 2 duplicates to Delete folder') !== -1 &&
    (dupHtml.match(/dup-chip move/g) || []).length === 2);
  ctx.setDupSensitivity('loose');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: Loose regroups back, still without rescanning or refetching thumbnails',
    dupHtml.indexOf('Move 3 duplicates to Delete folder') !== -1 &&
    dupCalls.filter((c) => c[0] === 'scanImages').length === dupScansBefore &&
    dupCalls.filter((c) => c[0] === 'getThumbnails').length === dupThumbsBefore);
  ctx.setDupSensitivity('balanced');
  await sleep(10);
  ctx.moveDupCleanDuplicates();
  await sleep(20);
  const dupMoveCalls = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder');
  check('dupclean: automatic move is one call with exactly the duplicate ids, never the keeper',
    dupMoveCalls.length === 1 &&
    dupMoveCalls[0][1].slice().sort((a, b) => a - b).join(',') === '2,3,7');
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: done screen reports the automatic move and where to review',
    dupHtml.indexOf('3 duplicates moved to Pictures/KsriDelete') !== -1 &&
    dupHtml.indexOf('Moved automatically — no approval dialog was needed.') !== -1 &&
    dupHtml.indexOf('KsriDelete review') !== -1);
  // Turning All-files access off returns to approval mode; the
  // move still sends exactly the duplicate ids, never the keeper.
  dupAllFiles = false;
  ctx.refreshDupAccess();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: turning All-files access off restores approval wording and enable action',
    dupHtml.indexOf('Moves: Android will ask your approval once') !== -1 &&
    dupHtml.indexOf('onclick="enableAutomaticDupMoves()">Enable automatic moves') !== -1);
  ctx.startDupScan();
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: approval-mode results promise one approval dialog, not automatic moves',
    dupHtml.indexOf('Android will ask your approval in one dialog before anything moves.') !== -1 &&
    dupHtml.indexOf('Moves: automatic') === -1);
  ctx.moveDupCleanDuplicates();
  await sleep(20);
  const dupApprovalMoveCalls = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder');
  check('dupclean: approval move is one call with exactly the duplicate ids, never the keeper',
    dupApprovalMoveCalls.length === 2 &&
    dupApprovalMoveCalls[1][1].slice().sort((a, b) => a - b).join(',') === '2,3,7');
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: approval done screen has no automatic-move claim',
    dupHtml.indexOf('3 duplicates moved to Pictures/KsriDelete') !== -1 &&
    dupHtml.indexOf('Moved automatically') === -1);
  ctx.closeDupCleaner();
  // Partial access: banner + upgrade actions on intro and
  // results; Allow all photos re-requests and clears the banner.
  dupAccess = 'partial';
  ctx.openDupCleaner();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: partial access banner also shows on the hub',
    dupHtml.indexOf('Ksri can only see some of your photos') !== -1);
  ctx.openCleanupTool('duplicates');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: partial access banner with Allow all photos on intro',
    dupHtml.indexOf('Ksri can only see some of your photos') !== -1 &&
    dupHtml.indexOf('onclick="allowAllDupPhotos()">Allow all photos') !== -1 &&
    dupHtml.indexOf('onclick="openDupAppSettings()">Open Android Settings') !== -1);
  const dupReqBefore = dupCalls.filter((c) => c[0] === 'requestPhotoAccess').length;
  ctx.startDupScan();
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: partial access scans the selected photos, banner stays on results',
    dupCalls.filter((c) => c[0] === 'requestPhotoAccess').length === dupReqBefore &&
    dupHtml.indexOf('Ksri can only see some of your photos') !== -1 &&
    dupHtml.indexOf('1 duplicate group') !== -1);
  ctx.openDupAppSettings();
  await sleep(10);
  check('dupclean: Open Android Settings deep-links via the plugin',
    dupCalls.some((c) => c[0] === 'openAppSettings'));
  dupAccess = 'granted';
  ctx.allowAllDupPhotos();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: Allow all photos re-requests and clears the banner once granted',
    dupCalls.filter((c) => c[0] === 'requestPhotoAccess').length === dupReqBefore + 1 &&
    dupHtml.indexOf('Ksri can only see some of your photos') === -1);
  ctx.closeDupCleaner();
  // Foreground re-check: upgrading access in Android Settings is
  // picked up on return, without reopening the screen.
  dupAccess = 'partial';
  const dupVisBefore = (listeners['visibilitychange'] || []).length;
  ctx.openDupCleaner();
  ctx.openCleanupTool('duplicates');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: opening registers a foreground access re-check',
    (listeners['visibilitychange'] || []).length === dupVisBefore + 1 &&
    dupHtml.indexOf('Ksri can only see some of your photos') !== -1);
  dupAccess = 'granted';
  listeners['visibilitychange'][dupVisBefore]();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: returning to the foreground refreshes access and clears the banner',
    dupHtml.indexOf('Ksri can only see some of your photos') === -1);
  ctx.closeDupCleaner();
  // Denied permission: plain explanation, no scan, Settings path.
  dupAccess = 'denied';
  ctx.openDupCleaner();
  ctx.openCleanupTool('duplicates');
  await sleep(10);
  ctx.startDupScan();
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: denied permission explains itself plainly',
    dupHtml.indexOf('Photo access needed') !== -1 &&
    dupHtml.indexOf('Apps → Ksri → Permissions → Photos') !== -1 &&
    dupHtml.indexOf('onclick="openDupAppSettings()">Open Android Settings') !== -1);
  ctx.closeDupCleaner();
  // Nothing duplicated at Balanced: honest empty state, with the
  // sensitivity selector so Loose can be tried without rescanning.
  dupAccess = 'granted';
  dupScanItems = [dupItems[0], dupItems[4]]; // keeper + the distant photo
  ctx.openDupCleaner();
  ctx.openCleanupTool('duplicates');
  await sleep(10);
  ctx.startDupScan();
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: empty state when no duplicates exist, selector still offered',
    dupHtml.indexOf('No duplicate images found.') !== -1 &&
    dupHtml.indexOf("setDupSensitivity('loose')") !== -1);
  // A 10-bit pair: invisible at Balanced, grouped at Loose.
  dupScanItems = [dupItems[0], dupImg(9, '00000000000003ff', 2000, 1500, 1000000, 'Pictures/WhatsApp/', 2000)];
  ctx.startDupScan();
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: 10-bit pair stays ungrouped at Balanced',
    dupHtml.indexOf('No duplicate images found.') !== -1);
  ctx.setDupSensitivity('loose');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: switching to Loose groups the 10-bit pair without rescanning',
    dupHtml.indexOf('1 duplicate group') !== -1 &&
    dupHtml.indexOf('Move 1 duplicate to Delete folder') !== -1);
  // Older Android: automatic moves are unsupported, so no enable
  // action is offered and approval wording stays honest.
  dupAllFilesSupported = false;
  ctx.refreshDupAccess();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('dupclean: unsupported All-files access offers no enable action',
    dupHtml.indexOf('Automatic moves need Android 11 or later') !== -1 &&
    dupHtml.indexOf('onclick="enableAutomaticDupMoves()"') === -1);
  dupAllFilesSupported = true;
  ctx.setDupSensitivity('balanced');
  ctx.closeDupCleaner();
  // ---- Clean up photos: five new tools ----
  // Pure logic: screenshot detection, age filter, blur ordering,
  // biggest sorting, video grouping, delete-folder fence.
  const DAY = 86400000;
  const nowTs = Date.now();
  const shot = (id, name, path, ageDays, size) => ({
    id, kind: 'image', name, path, size: size || 1000000,
    width: 1080, height: 2400,
    dateTaken: nowTs - ageDays * DAY, dateAdded: nowTs - ageDays * DAY
  });
  check('cleanup: screenshot folders and names detected, lookalikes not',
    ctx.isScreenshotItem(shot(1, 'Screenshot_20260101.png', 'Pictures/Screenshots/', 1)) === true &&
    ctx.isScreenshotItem(shot(2, 'IMG_0001.jpg', 'DCIM/Screenshots/', 1)) === true &&
    ctx.isScreenshotItem(shot(3, 'Screen_Shot_1.png', 'Download/', 1)) === true &&
    ctx.isScreenshotItem(shot(4, 'IMG_0002.jpg', 'Pictures/ScreenshotsOld/', 1)) === false &&
    ctx.isScreenshotItem(shot(5, 'IMG-20260101-WA0001.jpg', 'Pictures/WhatsApp/', 1)) === false &&
    ctx.isScreenshotItem({ id: 6, kind: 'video', name: 'Screenshot_1.mp4', path: 'Pictures/Screenshots/' }) === false);
  const shotItems = [
    shot(11, 'Screenshot_a.png', 'Pictures/Screenshots/', 10),
    shot(12, 'Screenshot_b.png', 'Pictures/Screenshots/', 45),
    shot(13, 'Screenshot_c.png', 'DCIM/Screenshots/', 120),
    shot(14, 'Screenshot_d.png', 'Pictures/KsriDelete/', 200)
  ];
  check('cleanup: screenshot age filters, delete folder excluded',
    ctx.filterScreenshots(shotItems, 30, nowTs).map((i) => i.id).join(',') === '12,13' &&
    ctx.filterScreenshots(shotItems, 90, nowTs).map((i) => i.id).join(',') === '13' &&
    ctx.filterScreenshots(shotItems, 0, nowTs).length === 3);
  const blurItemsPure = [
    { id: 21, kind: 'image', blur: 500, size: 100, path: 'DCIM/Camera/' },
    { id: 22, kind: 'image', blur: 5, size: 100, path: 'DCIM/Camera/' },
    { id: 23, kind: 'image', blur: 40, size: 100, path: 'DCIM/Camera/' },
    { id: 24, kind: 'image', blur: 90, size: 100, path: 'DCIM/Camera/' },
    { id: 25, kind: 'image', blur: null, size: 100, path: 'DCIM/Camera/' },
    { id: 26, kind: 'image', blur: 1, size: 100, path: 'Pictures/KsriDelete/' }
  ];
  check('cleanup: blurry first, threshold levels, unscored/delete-folder excluded',
    ctx.blurryPhotos(blurItemsPure).map((i) => i.id).join(',') === '22,23' &&
    ctx.blurryPhotos(blurItemsPure, ctx.BLUR_LEVELS.very).map((i) => i.id).join(',') === '22' &&
    ctx.blurryPhotos(blurItemsPure, ctx.BLUR_LEVELS.soft).map((i) => i.id).join(',') === '22,23,24');
  const bigItemsPure = [
    { id: 31, kind: 'image', size: 300, path: 'DCIM/Camera/' },
    { id: 32, kind: 'video', size: 900, path: 'DCIM/Camera/', duration: 60000 },
    { id: 33, kind: 'image', size: 5000, path: 'Pictures/KsriDelete/' },
    { id: 34, kind: 'video', size: 700, path: 'Movies/', duration: 30000 }
  ];
  check('cleanup: biggest files sorted by size, delete folder excluded',
    ctx.biggestFiles(bigItemsPure, 100).map((i) => i.id).join(',') === '32,34,31' &&
    ctx.cleanupSelectedBytes({ selected: { 'video:32': true, 'image:31': true } },
      ctx.biggestFiles(bigItemsPure, 100)) === 1200);
  const vid = (id, hash, w, h, size, duration, taken) => ({
    id, kind: 'video', hash, width: w, height: h, size, duration,
    path: 'DCIM/Camera/', dateTaken: taken, dateAdded: taken
  });
  const vidItemsPure = [
    vid(41, '0000000000000000', 3840, 2160, 90000000, 60000, 1000),
    vid(42, '0000000000000003', 1920, 1080, 20000000, 60500, 2000),
    vid(43, 'ffffffffffffffff', 1920, 1080, 20000000, 60200, 2000),
    vid(44, '0000000000000000', 1920, 1080, 20000000, 90000, 2000),
    vid(45, '0000000000000001', 1080, 1920, 20000000, 60100, 2000)
  ];
  const vidPlanPure = ctx.videoCleanPlan(vidItemsPure);
  check('cleanup: video duplicates need duration + aspect + frame hash to agree',
    vidPlanPure.groups.length === 1 &&
    vidPlanPure.groups[0].keeper.id === 41 &&
    vidPlanPure.groups[0].duplicates.map((v) => v.id).join(',') === '42' &&
    ctx.videosMatch(vidItemsPure[0], vidItemsPure[2]) === false &&
    ctx.videosMatch(vidItemsPure[0], vidItemsPure[3]) === false &&
    ctx.videosMatch(vidItemsPure[0], vidItemsPure[4]) === false);
  check('cleanup: delete-folder fence keeps only KsriDelete items',
    ctx.deleteFolderItems([
      { id: 51, kind: 'image', path: 'Pictures/KsriDelete/' },
      { id: 52, kind: 'video', path: 'Pictures/KsriDelete/' },
      { id: 53, kind: 'image', path: 'DCIM/Camera/' }
    ]).map((i) => i.id).join(',') === '51,52');

  // Full flows against the fake plugin. Hub counts come from
  // cleanupSummary; each tool is review-first and sends exactly
  // the selected/duplicate items.
  dupAccess = 'granted';
  dupVideoAccess = 'granted';
  dupAllFiles = false;
  deleteFolderItemsFake = [
    { id: 61, kind: 'image', name: 'dup-a.jpg', path: 'Pictures/KsriDelete/', size: 2000000, width: 2000, height: 1500, dateTaken: 3000, dateAdded: 3000, duration: 0 },
    { id: 62, kind: 'video', name: 'dup-b.mp4', path: 'Pictures/KsriDelete/', size: 8000000, width: 1920, height: 1080, dateTaken: 2000, dateAdded: 2000, duration: 45000 },
    { id: 63, kind: 'image', name: 'not-in-delete.jpg', path: 'DCIM/Camera/', size: 1000000, width: 2000, height: 1500, dateTaken: 1000, dateAdded: 1000, duration: 0 }
  ];
  screenshotItemsFake = shotItems.slice(0, 3);
  biggestItemsFake = bigItemsPure.slice(0, 2).concat([bigItemsPure[3]]);
  ctx.openPhotoCleanup();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: hub shows cheap counts for delete folder, screenshots, biggest',
    dupHtml.indexOf('3 items') !== -1 &&
    dupHtml.indexOf('3 screenshots') !== -1 &&
    dupHtml.indexOf('Largest file:') !== -1);
  // KsriDelete review: only folder items listed (63 fenced out),
  // restore sends exactly the selection.
  ctx.openCleanupTool('delete');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: KsriDelete review lists only delete-folder items with total',
    dupHtml.indexOf('2 items') !== -1 &&
    dupHtml.indexOf('dup-a.jpg') !== -1 &&
    dupHtml.indexOf('dup-b.mp4') !== -1 &&
    dupHtml.indexOf('not-in-delete.jpg') === -1 &&
    dupHtml.indexOf('original folder is not tracked') !== -1);
  ctx.toggleCleanupSelect('delete', 'image', 61);
  ctx.restoreCleanupSelected();
  await sleep(10);
  check('cleanup: restore sends exactly the selected item',
    dupCalls.filter((c) => c[0] === 'restoreFromDeleteFolder').length === 1 &&
    dupCalls.filter((c) => c[0] === 'restoreFromDeleteFolder')[0][1].join(',') === 'image:61');
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: restored item leaves the review list',
    dupHtml.indexOf('1 item restored to Pictures/Movies') !== -1 &&
    dupHtml.indexOf('dup-a.jpg') === -1);
  // Permanent delete: confirmation first, then exactly the
  // selected items; empty state afterwards.
  ctx.selectAllCleanup('delete');
  ctx.askDeleteKsriDelete();
  await sleep(10);
  const deleteModalHtml = (els['modal-card'] && els['modal-card'].innerHTML) || '';
  check('cleanup: permanent delete asks explicit confirmation with count and size',
    deleteModalHtml.indexOf('Permanently delete 1 item') !== -1 &&
    deleteModalHtml.indexOf('cannot be undone') !== -1 &&
    !dupCalls.some((c) => c[0] === 'deleteFromDeleteFolder'));
  ctx.confirmDeleteKsriDelete();
  await sleep(10);
  check('cleanup: confirmed delete sends exactly the selected items',
    dupCalls.filter((c) => c[0] === 'deleteFromDeleteFolder').length === 1 &&
    dupCalls.filter((c) => c[0] === 'deleteFromDeleteFolder')[0][1].join(',') === 'video:62');
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: delete done state, folder now empty',
    dupHtml.indexOf('1 item permanently deleted') !== -1 &&
    dupHtml.indexOf('The Delete folder is empty.') !== -1);
  ctx.backToCleanupHub();
  await sleep(10);
  // Blurry photos: scan, default level, select all, move exact.
  blurItemsFake = blurItemsPure.slice(0, 5).map((i) => Object.assign({ name: 'IMG_' + i.id + '.jpg', width: 4000, height: 3000, dateTaken: 1000, dateAdded: 1000 }, i));
  ctx.openCleanupTool('blur');
  await sleep(10);
  ctx.startCleanupScan('blur');
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: blur results blurriest first at default level, honest wording',
    dupHtml.indexOf('2 blurry photos') !== -1 &&
    dupHtml.indexOf('sharpness 5') !== -1 &&
    dupHtml.indexOf('sharpness 5') < dupHtml.indexOf('sharpness 40') &&
    dupHtml.indexOf('Dark or intentionally soft photos may appear') !== -1 &&
    dupHtml.indexOf('1 could not be read and were skipped') !== -1);
  ctx.setBlurLevel('soft');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: Slightly soft level includes more without rescanning',
    dupHtml.indexOf('3 blurry photos') !== -1 &&
    dupCalls.filter((c) => c[0] === 'scanBlur').length === 1);
  ctx.setBlurLevel('blurry');
  ctx.selectAllCleanup('blur');
  const movesBeforeBlur = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveCleanupSelected('blur');
  await sleep(10);
  const blurMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeBlur];
  check('cleanup: blur move sends exactly the selected photos',
    blurMove && blurMove[2].slice().sort().join(',') === 'image:22,image:23');
  ctx.backToCleanupHub();
  await sleep(10);
  // Screenshots: default older-than-90, age switch, move exact.
  ctx.openCleanupTool('screenshots');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: screenshots default to older than 90 days',
    dupHtml.indexOf('1 screenshot') !== -1 &&
    dupHtml.indexOf('Screenshot_c.png') !== -1 &&
    dupHtml.indexOf('Screenshot_a.png') === -1);
  ctx.setScreenshotAge('all');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: all-screenshots filter shows every screenshot',
    dupHtml.indexOf('3 screenshots') !== -1);
  ctx.toggleCleanupSelect('screenshots', 'image', 11);
  ctx.toggleCleanupSelect('screenshots', 'image', 13);
  const movesBeforeShots = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveCleanupSelected('screenshots');
  await sleep(10);
  const shotMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeShots];
  check('cleanup: screenshot move sends exactly the selected screenshots',
    shotMove && shotMove[2].slice().sort().join(',') === 'image:11,image:13');
  ctx.backToCleanupHub();
  await sleep(10);
  // Biggest files: sorted, selected total, mixed-kind move exact.
  biggestItemsFake = [
    { id: 71, kind: 'image', name: 'big.jpg', path: 'DCIM/Camera/', size: 5000000, width: 4000, height: 3000, dateTaken: 1000, dateAdded: 1000, duration: 0 },
    { id: 72, kind: 'video', name: 'huge.mp4', path: 'DCIM/Camera/', size: 90000000, width: 3840, height: 2160, dateTaken: 1000, dateAdded: 1000, duration: 120000 },
    { id: 73, kind: 'video', name: 'mid.mp4', path: 'Movies/', size: 40000000, width: 1920, height: 1080, dateTaken: 1000, dateAdded: 1000, duration: 60000 }
  ];
  ctx.openCleanupTool('biggest');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: biggest files sorted largest first with durations',
    dupHtml.indexOf('huge.mp4') !== -1 &&
    dupHtml.indexOf('huge.mp4') < dupHtml.indexOf('mid.mp4') &&
    dupHtml.indexOf('mid.mp4') < dupHtml.indexOf('big.jpg') &&
    dupHtml.indexOf('2:00') !== -1);
  ctx.toggleCleanupSelect('biggest', 'video', 72);
  ctx.toggleCleanupSelect('biggest', 'image', 71);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: biggest selected total updates in the footer',
    dupHtml.indexOf('Move 2 files') !== -1 &&
    dupHtml.indexOf(ctx.formatFileSize(95000000)) !== -1);
  const movesBeforeBig = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveCleanupSelected('biggest');
  await sleep(10);
  const bigMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeBig];
  check('cleanup: biggest move sends exactly the selected mixed items',
    bigMove && bigMove[2].slice().sort().join(',') === 'image:71,video:72');
  ctx.backToCleanupHub();
  await sleep(10);
  // Video duplicates: group, keeper kept, move exact duplicate.
  videoItemsFake = vidItemsPure.map((v) => Object.assign({ name: 'VID_' + v.id + '.mp4' }, v));
  ctx.openCleanupTool('videos');
  await sleep(10);
  ctx.startCleanupScan('videos');
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: video duplicates grouped with Keep/Move marks',
    dupHtml.indexOf('1 duplicate group') !== -1 &&
    dupHtml.indexOf('1 duplicate video') !== -1 &&
    (dupHtml.match(/dup-chip keep/g) || []).length === 1 &&
    (dupHtml.match(/dup-chip move/g) || []).length === 1 &&
    dupHtml.indexOf('Move 1 duplicate video to Delete folder') !== -1);
  const movesBeforeVid = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveVideoDuplicates();
  await sleep(10);
  const vidMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeVid];
  check('cleanup: video move sends exactly the duplicate, never the keeper',
    vidMove && vidMove[2].join(',') === 'video:42');
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: video done state reports the move',
    dupHtml.indexOf('1 video moved to Pictures/KsriDelete') !== -1);
  // Video access denied: videos tool explains, biggest warns.
  dupVideoAccess = 'denied';
  ctx.backToCleanupHub();
  ctx.openCleanupTool('videos');
  ctx.refreshDupAccess();
  await sleep(10);
  ctx.startCleanupScan('videos');
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: denied video access explains itself in the videos tool',
    dupHtml.indexOf('Video access needed') !== -1);
  dupVideoAccess = 'granted';
  ctx.closeDupCleaner();

  // ---- Clean up photos: second wave (chat/dashboard/burst/dark/reminder) ----
  const chatItem = (id, kind, path, ageDays, size) => ({
    id, kind, name: 'media_' + id + (kind === 'video' ? '.mp4' : '.jpg'), path,
    size: size || 1000000, width: 1600, height: 1200,
    dateTaken: nowTs - ageDays * DAY, dateAdded: nowTs - ageDays * DAY,
    duration: kind === 'video' ? 30000 : 0
  });
  const chatPure = [
    chatItem(81, 'image', 'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images/', 120, 2000000),
    chatItem(82, 'video', 'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Video/', 10, 9000000),
    chatItem(83, 'image', 'Pictures/Telegram/', 100, 3000000),
    chatItem(84, 'image', 'Pictures/WhatsApp Images Old/', 200, 5000000),
    chatItem(85, 'image', 'DCIM/Camera/', 200, 5000000),
    chatItem(86, 'image', 'Android/media/com.whatsapp.w4b/WhatsApp Business/Media/WhatsApp Business Images/', 95, 1000000),
    chatItem(87, 'image', 'Pictures/KsriDelete/', 200, 5000000)
  ];
  check('cleanup: chat-app folders detected by app, lookalikes and delete folder excluded',
    ctx.chatAppForItem(chatPure[0]) === 'WhatsApp' &&
    ctx.chatAppForItem(chatPure[2]) === 'Telegram' &&
    ctx.chatAppForItem(chatPure[5]) === 'WhatsApp Business' &&
    ctx.chatAppForItem(chatPure[3]) === null &&
    ctx.chatAppForItem(chatPure[4]) === null &&
    ctx.chatAppForItem(chatPure[6]) === null);
  check('cleanup: chat age filters and per-app/type totals',
    ctx.filterChatMedia(chatPure, 90, nowTs).map((i) => i.id).join(',') === '81,83,86' &&
    ctx.filterChatMedia(chatPure, 0, nowTs).length === 4 &&
    ctx.chatMediaGroups(ctx.filterChatMedia(chatPure, 0, nowTs))
      .map((g) => g.app + '/' + g.kind + ':' + g.count + ':' + g.bytes).join('|') ===
      'WhatsApp/video:1:9000000|Telegram/image:1:3000000|WhatsApp/image:1:2000000|WhatsApp Business/image:1:1000000');
  const dashPure = {
    imageCount: 80, imageBytes: 400, videoCount: 20, videoBytes: 600,
    totalCount: 105, totalBytes: 1100, deleteCount: 5, deleteBytes: 100,
    screenshotCount: 10, screenshotBytes: 55, chatCount: 30, chatBytes: 220,
    biggestBytes: 300,
    folders: [
      { name: 'DCIM/Camera', count: 50, bytes: 500 },
      { name: 'Pictures/Telegram', count: 30, bytes: 220 }
    ],
    years: [
      { name: '2024', count: 40, bytes: 300 },
      { name: '2026', count: 60, bytes: 700 }
    ]
  };
  check('cleanup: dashboard rows carry shares and tool links',
    ctx.dashboardRows(dashPure).map((r) => r.id + ':' + r.percent + ':' + r.tool).join('|') ===
      'photos:36:duplicates|videos:55:videos|chat:20:chat|screenshots:5:screenshots|delete:9:delete' &&
    ctx.dashboardAggregateRows(dashPure.years, dashPure.totalBytes)
      .map((r) => r.name + ':' + r.percent).join('|') === '2026:64|2024:27');
  const burstShot = (id, hash, blur, taken, size) => ({
    id, kind: 'image', burst: hash + ':' + blur, width: 4000, height: 3000,
    size: size || 5000000, path: 'DCIM/Camera/', dateTaken: taken, dateAdded: taken
  });
  const burstPure = [
    burstShot(91, '0000000000000000', 100, 100000),
    burstShot(92, '0000000000000003', 900, 101000),
    burstShot(93, '0000000000000007', 300, 102500),
    // Similar hash but a minute later: time alone breaks the chain.
    burstShot(94, '0000000000000001', 800, 170000),
    // Seconds later but a different scene: hash breaks the chain.
    burstShot(95, 'ffffffffffffffff', 800, 103000),
    // In the delete folder: never grouped.
    Object.assign(burstShot(96, '0000000000000000', 999, 100500),
      { path: 'Pictures/KsriDelete/' })
  ];
  const burstPlanPure = ctx.burstCleanPlan(burstPure);
  check('cleanup: burst needs time-close AND hash-similar, sharpest kept',
    burstPlanPure.groups.length === 1 &&
    burstPlanPure.groups[0].keeper.id === 92 &&
    burstPlanPure.groups[0].duplicates.map((i) => i.id).sort().join(',') === '91,93' &&
    ctx.pickBestBurstShot([burstPure[0], burstPure[2]]).id === 93);
  const darkPure = [
    { id: 101, kind: 'image', exposure: '12.00,0.9000,0.0000', size: 100, path: 'DCIM/Camera/' },
    { id: 102, kind: 'image', exposure: '240.00,0.0000,0.8000', size: 100, path: 'DCIM/Camera/' },
    { id: 103, kind: 'image', exposure: '128.00,0.1000,0.1000', size: 100, path: 'DCIM/Camera/' },
    { id: 104, kind: 'image', exposure: '90.00,0.7000,0.6000', size: 100, path: 'DCIM/Camera/' },
    { id: 105, kind: 'image', exposure: '5.00,0.9900,0.0000', size: 100, path: 'Pictures/KsriDelete/' },
    { id: 106, kind: 'image', exposure: null, size: 100, path: 'DCIM/Camera/' }
  ];
  check('cleanup: dark/overexposed thresholds, both-section, ordering, exclusions',
    ctx.exposureKind(darkPure[0]) === 'dark' &&
    ctx.exposureKind(darkPure[1]) === 'over' &&
    ctx.exposureKind(darkPure[2]) === null &&
    ctx.exposureKind(darkPure[3]) === 'both' &&
    ctx.exposurePhotos(darkPure, 'dark').map((i) => i.id).join(',') === '101,104' &&
    ctx.exposurePhotos(darkPure, 'over').map((i) => i.id).join(',') === '102,104' &&
    ctx.exposurePhotos(darkPure, 'all').length === 3);

  // Full flows. Chat: default older-than-90, groups header,
  // exact selected move.
  dupAccess = 'granted';
  dupVideoAccess = 'granted';
  chatItemsFake = [chatPure[0], chatPure[1], chatPure[2], chatPure[5]]; // native returns detected items only
  ctx.openPhotoCleanup();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: hub shows chat-app media count and size',
    dupHtml.indexOf('4 items') !== -1);
  ctx.openCleanupTool('chat');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: chat tool defaults to older than 90 days with app totals',
    dupHtml.indexOf('3 items') !== -1 &&
    dupHtml.indexOf('WhatsApp photos: 1') !== -1 &&
    dupHtml.indexOf('Telegram photos: 1') !== -1 &&
    dupHtml.indexOf('Covered folders: WhatsApp') !== -1 &&
    dupHtml.indexOf('media_82.mp4') === -1);
  ctx.toggleCleanupSelect('chat', 'image', 81);
  ctx.toggleCleanupSelect('chat', 'image', 83);
  const movesBeforeChat = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveCleanupSelected('chat');
  await sleep(10);
  const chatMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeChat];
  check('cleanup: chat move sends exactly the selected items',
    chatMove && chatMove[2].slice().sort().join(',') === 'image:81,image:83');
  ctx.backToCleanupHub();
  await sleep(10);
  // Dashboard: totals, rows link into tools, folders/years.
  dashboardFake = dashPure;
  ctx.openCleanupTool('dashboard');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: dashboard renders totals, piles, folders and years',
    dupHtml.indexOf('105 photos &amp; videos') !== -1 &&
    dupHtml.indexOf('Chat-app media') !== -1 &&
    dupHtml.indexOf("openCleanupTool('chat')") !== -1 &&
    dupHtml.indexOf('DCIM/Camera') !== -1 &&
    dupHtml.indexOf('Top folders') !== -1 &&
    dupHtml.indexOf('By year') !== -1 &&
    dupHtml.indexOf('still occupies space until emptied') !== -1);
  ctx.backToCleanupHub();
  await sleep(10);
  // Burst: scan, sharpest Keep, exact extra-shot move.
  burstItemsFake = burstPure.slice(0, 5).map((i) =>
    Object.assign({ name: 'IMG_' + i.id + '.jpg' }, i));
  ctx.openCleanupTool('burst');
  await sleep(10);
  ctx.startCleanupScan('burst');
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: burst series grouped with sharpest marked Keep',
    dupHtml.indexOf('1 burst series') !== -1 &&
    dupHtml.indexOf('2 extra shots') !== -1 &&
    (dupHtml.match(/dup-chip keep/g) || []).length === 1 &&
    (dupHtml.match(/dup-chip move/g) || []).length === 2 &&
    dupHtml.indexOf('Move 2 extra shots to Delete folder') !== -1);
  const movesBeforeBurst = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveBurstDuplicates();
  await sleep(10);
  const burstMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeBurst];
  check('cleanup: burst move sends exactly the extra shots, never the sharpest',
    burstMove && burstMove[2].slice().sort().join(',') === 'image:91,image:93');
  ctx.backToCleanupHub();
  await sleep(10);
  // Dark: scan, sections, exact selected move.
  darkItemsFake = darkPure.slice(0, 4).map((i) =>
    Object.assign({ name: 'IMG_' + i.id + '.jpg', width: 4000, height: 3000,
      dateTaken: 1000, dateAdded: 1000 }, i));
  ctx.openCleanupTool('dark');
  await sleep(10);
  ctx.startCleanupScan('dark');
  await sleep(20);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: dark scan lists dark and overexposed with honest wording',
    dupHtml.indexOf('3 photos') !== -1 &&
    dupHtml.indexOf('too dark · brightness 12') !== -1 &&
    dupHtml.indexOf('overexposed · brightness 240') !== -1 &&
    dupHtml.indexOf('Genuine night photos may appear') !== -1);
  ctx.setExposureSection('dark');
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: Too dark section filters without rescanning',
    dupHtml.indexOf('2 photos') !== -1 &&
    dupCalls.filter((c) => c[0] === 'scanExposure').length === 1);
  ctx.selectAllCleanup('dark');
  const movesBeforeDark = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder').length;
  ctx.moveCleanupSelected('dark');
  await sleep(10);
  const darkMove = dupCalls.filter((c) => c[0] === 'moveToDeleteFolder')[movesBeforeDark];
  check('cleanup: dark move sends exactly the selected photos',
    darkMove && darkMove[2].slice().sort().join(',') === 'image:101,image:104');
  ctx.backToCleanupHub();
  await sleep(10);
  // Monthly reminder: permission, monthly schedule with hub
  // deep-link extra, persisted toggle, cancel on off, and a
  // denied permission sets nothing and says so.
  delete store.ksri_cleanup_reminder;
  notifPerm = 'granted';
  ctx.toggleCleanupReminder();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  const sched = notifCalls.filter((c) => c[0] === 'schedule');
  check('cleanup: reminder schedules monthly with cleanup deep-link and persists',
    sched.length === 1 &&
    sched[0][1][0].id === 730001 &&
    sched[0][1][0].schedule.every === 'month' &&
    sched[0][1][0].extra.kind === 'cleanup' &&
    store.ksri_cleanup_reminder === '1' &&
    dupHtml.indexOf('Monthly cleanup reminder: on') !== -1);
  ctx.toggleCleanupReminder();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: turning reminder off cancels it and clears the toggle',
    notifCalls.filter((c) => c[0] === 'cancel').length === 1 &&
    notifCalls.filter((c) => c[0] === 'cancel')[0][1][0].id === 730001 &&
    !store.ksri_cleanup_reminder &&
    dupHtml.indexOf('Monthly cleanup reminder: off') !== -1);
  notifPerm = 'denied';
  ctx.toggleCleanupReminder();
  await sleep(10);
  dupHtml = els['dupclean-screen'].innerHTML || '';
  check('cleanup: denied notification permission sets no reminder and says so',
    notifCalls.filter((c) => c[0] === 'schedule').length === 1 &&
    dupHtml.indexOf('Notification permission was not granted') !== -1 &&
    dupHtml.indexOf('Monthly cleanup reminder: off') !== -1);
  notifPerm = 'granted';
  ctx.closeDupCleaner();
  delete store.ksri_dup_sensitivity;
  delete ctx.Capacitor;


  // ---- Five-feature build: history/search/media/info/polish/share/practice ----
  {
    ctx.KsriFirebase.user = { uid: 'u1', email: 'test@example.com' };
    if (!ctx.state.user) ctx.state.user = { name: 'Test User', bio: '', color: '#25D366', method: 'email', value: 'test@example.com', uid: 'u1' };
    ctx.realMode = true;
    const chat = ctx.getChat('dm_u1_u2');
    ctx.openChat('dm_u1_u2');
    await sleep(10);
    // History: live newest page flag renders Load older; older page merges once.
    ctx.histState('dm_u1_u2').hasMoreOlder = true;
    ctx.renderMessages();
    check('history: Load older button rendered', (els['messages'].innerHTML || '').indexOf('Load older messages') !== -1);
    check('history: truthful Firebase banner', (els['messages'].innerHTML || '').indexOf('secured in transit and stored in Firebase') !== -1);
    ctx._olderPage = { docs: [{ _id: 'm-history-old', senderId: 'u2', text: 'history needle old', createdAt: { toMillis: () => 1000 }, status: 'read', type: 'text' }], hasMoreOlder: false };
    await ctx.loadOlderMessages('dm_u1_u2');
    await ctx.loadOlderMessages('dm_u1_u2');
    check('history: older page loaded without duplicates', chat.messages.filter((m) => m.id === 'm-history-old').length === 1);
    check('history: older page exhausted flag', ctx.histState('dm_u1_u2').hasMoreOlder === false);
    // In-chat search: remote bounded scan, results list, jump + highlight state.
    ctx._searchPage = { docs: [{ _id: 'm-search-hit', senderId: 'u2', text: 'search needle hit', createdAt: { toMillis: () => 2000 }, status: 'read', type: 'text' }], scanned: 1000, hasMore: true, nextBefore: { id: 'm-search-hit', time: 2000 } };
    ctx.document.getElementById('in-chat-search-input').value = 'needle';
    ctx.onInChatSearchInput();
    await sleep(420);
    check('search: results list has jump handler', (els['in-chat-search-results'].innerHTML || '').indexOf("jumpToMessage('dm_u1_u2','m-search-hit')") !== -1);
    check('search: scan cap stated honestly', (els['in-chat-search-results'].innerHTML || '').indexOf('older matches may exist') !== -1);
    await ctx.jumpToMessage('dm_u1_u2', 'm-search-hit');
    check('search: jump sets highlight', ctx.histState('dm_u1_u2').highlightId === 'm-search-hit');
    ctx.closeInChatSearch();
    // Media gallery + message info.
    ctx._mediaPage = { docs: [{ _id: 'm-media-photo', senderId: 'u2', text: 'Photo', createdAt: { toMillis: () => 3000 }, status: 'read', type: 'image', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }], hasMore: false, nextBefore: null, scanned: 10 };
    ctx.openChatMedia('dm_u1_u2', 'photos');
    await sleep(20);
    check('media: photo gallery cell jumps to message', (ctx.document.getElementById('chat-media-body').innerHTML || '').indexOf('media-cell') !== -1 && (ctx.document.getElementById('chat-media-body').innerHTML || '').indexOf('m-media-photo') !== -1);
    const savedParticipants = chat.participants;
    chat.participants = ['u1', 'u2', 'u3'];
    chat.messages.push({ id: 'm-info', from: 'me', senderId: 'u1', text: 'info', time: Date.now(), type: 'text', status: 'delivered', deliveredBy: { u2: Date.now() - 1000 }, readBy: { u3: Date.now() } });
    ctx.currentChatId = 'dm_u1_u2';
    ctx.openMessageInfo('m-info');
    check('message info: delivered and seen rows', (els['modal-card'].innerHTML || '').indexOf('Delivered') !== -1 && (els['modal-card'].innerHTML || '').indexOf('Seen') !== -1);
    chat.participants = savedParticipants;
    ctx.closeModal();
    // Drafts, mark-unread, mute expiry, per-chat tone + native sync.
    chat.draft = 'draft hello';
    ctx.renderChats();
    check('polish: draft shown in chat list', (els['chat-list'].innerHTML || '').indexOf('Draft:') !== -1 && (els['chat-list'].innerHTML || '').indexOf('draft hello') !== -1);
    ctx.markUnread('dm_u1_u2');
    check('polish: mark unread sets badge state', chat.markedUnread === true && chat.unread >= 1);
    ctx.openChat('dm_u1_u2');
    check('polish: opening clears marked unread and restores draft', chat.markedUnread === false && els['msg-input'].value === 'draft hello');
    chat.draft = ''; els['msg-input'].value = '';
    ctx.setChatMute('dm_u1_u2', 8 * 3600000);
    check('polish: 8-hour mute is future-dated', chat.mutedUntil > Date.now() + 7 * 3600000);
    chat.mutedUntil = Date.now() - 1;
    check('polish: expired mute notifies again', ctx.isChatMuted(chat) === false && chat.mutedUntil === 0);
    ctx.setChatMute('dm_u1_u2', -1);
    const nativePrefs = [];
    ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriKeepAlive: { setChatNotificationPrefs: (o) => { nativePrefs.push(o); return Promise.resolve({ count: o.chats.length }); } } } };
    ctx.keepAlivePluginCache = null;
    ctx.openChatNotifOptions('dm_u1_u2');
    check('polish: tone modal rendered with save handler', (els['modal-card'].innerHTML || '').indexOf("storeChatNotifOptions('dm_u1_u2')") !== -1);
    ctx.document.getElementById('chat-notif-tone').value = 'chime';
    ctx.document.getElementById('chat-notif-vibrate').checked = false;
    ctx.storeChatNotifOptions('dm_u1_u2');
    check('polish: tone/vibrate sync to native muted prefs', nativePrefs.length >= 1 && nativePrefs[nativePrefs.length - 1].chats.some((c) => c.id === 'dm_u1_u2' && c.mutedUntil === -1 && c.tone === 'chime' && c.vibrate === false));
    ctx.setChatMute('dm_u1_u2', 0);
    delete ctx.Capacitor;
    ctx.keepAlivePluginCache = null;
    // Share to Ksri: picker, dedupe, composer landing, cancel clears native.
    const clearedShares = [];
    ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriShareTarget: { clearShare: (o) => { clearedShares.push(o.id); return Promise.resolve({ cleared: true }); } } } };
    ctx.handleIncomingShare({ id: 'share-text-1', text: 'shared hello', subject: '', files: [] });
    check('share: picker rendered with chat handler', (els['modal-card'].innerHTML || '').indexOf('Share to Ksri') !== -1 && (els['modal-card'].innerHTML || '').indexOf("chooseShareChat('dm_u1_u2')") !== -1);
    ctx.document.getElementById('share-caption').value = 'shared hello';
    ctx.chooseShareChat('dm_u1_u2');
    check('share: text lands in composer', els['msg-input'].value === 'shared hello');
    check('share: text-only share cleared natively', clearedShares.indexOf('share-text-1') !== -1);
    ctx.handleIncomingShare({ id: 'share-text-1', text: 'shared hello', subject: '', files: [] });
    check('share: duplicate delivery ignored', ctx.pendingShare === null);
    ctx.handleIncomingShare({ id: 'share-file-1', text: '', subject: 'Doc', files: [{ name: 'a.pdf', type: 'application/pdf', size: 10, path: '/cache/shared/a.pdf' }] });
    ctx.cancelPendingShare();
    check('share: cancel clears native and staged files', clearedShares.indexOf('share-file-1') !== -1 && ctx.pendingSharedFiles.length === 0);
    delete ctx.Capacitor;
    els['msg-input'].value = ''; chat.draft = '';
    // Learning practice UI: home, flashcards, quiz, bookmarks, search.
    ctx.openLearningHub();
    ctx.openLearningPractice('home');
    check('practice: home rendered', (els['learning-screen'].innerHTML || '').indexOf('Flashcards') !== -1 && (els['learning-screen'].innerHTML || '').indexOf('Daily quiz') !== -1);
    ctx.startPracticeFlashcards();
    check('practice: flashcard rendered with flip handler', (els['learning-screen'].innerHTML || '').indexOf('flipPracticeCard()') !== -1);
    ctx.flipPracticeCard();
    check('practice: grade buttons rendered', (els['learning-screen'].innerHTML || '').indexOf("gradePracticeCard('good')") !== -1);
    ctx.gradePracticeCard('good');
    check('practice: grading records practice day', (store.ksri_learning_practice_v1 || '').indexOf('practiceDays') !== -1);
    ctx.startPracticeQuiz();
    check('practice: quiz rendered', (els['learning-screen'].innerHTML || '').indexOf('Daily quiz') !== -1 && (els['learning-screen'].innerHTML || '').indexOf('answerPracticeQuiz(0)') !== -1);
    ctx.answerPracticeQuiz(0);
    check('practice: quiz feedback rendered', (els['learning-screen'].innerHTML || '').indexOf('Correct') !== -1 || (els['learning-screen'].innerHTML || '').indexOf('Not quite') !== -1);
    ctx.openLearningPractice('search');
    ctx.onPracticeSearchInput('hello');
    check('practice: search renders results or honest empty', (els['learning-screen'].innerHTML || '').indexOf('Search learning') !== -1);
    // Delete-for-me tombstone: resync suppressed, newer incoming resurrects.
    ctx.state.deletedChats = [{ id: 'dm_deleted_test', deletedAt: Date.now() - 1000, lastMessageId: 'old1', lastMessageTime: 1 }];
    const suppressed = ctx.upsertRealChat({ _id: 'dm_deleted_test', participants: ['u1', 'u2'], type: 'dm', name: '', lastMessage: 'old', lastMessageId: 'old1', lastMessageBy: 'u2', updatedAt: { toMillis: () => Date.now() - 500 }, typing: {} });
    check('delete: tombstoned chat does not resurrect on resync', suppressed === null && !ctx.getChat('dm_deleted_test'));
    const revived = ctx.upsertRealChat({ _id: 'dm_deleted_test', participants: ['u1', 'u2'], type: 'dm', name: '', lastMessage: 'new', lastMessageId: 'new1', lastMessageBy: (ctx.myUid() === 'u2' ? 'u1' : 'u2'), updatedAt: { toMillis: () => Date.now() + 1000 }, typing: {} });
    check('delete: genuinely new incoming message revives chat', !!revived && !!ctx.getChat('dm_deleted_test'));
    ctx.state.chats = ctx.state.chats.filter((c) => c.id !== 'dm_deleted_test');
    ctx.state.deletedChats = [];
    // Presence heartbeat write count: one start write, no 45s loop constants.
    check('presence: five-minute heartbeat constants', ctx.PRESENCE_HEARTBEAT_MS === 300000 && ctx.PRESENCE_FRESH_MS === 360000);
    check('presence: last-seen Nobody hides presence', ctx.presenceText({ online: true, lastSeen: Date.now(), lastSeenVisibility: 'Nobody' }, 'u2') === '');
    check('channels: no fake channel state', ctx.state.channels === undefined);
  }

  // ---- People & group controls ----
  // Block/report, group roles, invite links, only-admins messaging,
  // description/icon. Rendered handlers are pinned alongside the
  // behaviour (a past bug shipped because tests called functions
  // directly without checking the buttons exist).
  ctx.KsriFirebase.user = { uid: 'u1', email: 'returning@ksri.app' };
  ctx.state.blockedUsers = [];
  ctx.state.reports = [];
  ctx._inviteStore = {};
  ctx._joinRequests = {};
  ctx._blockSyncFails = false;
  ctx._inviteDenied = false;
  ctx.crypto = require('node:crypto').webcrypto;
  ctx.upsertRealChat({ _id: 'dm_u1_u2', participants: ['u1', 'u2'], type: 'dm', name: '', lastMessage: 'Hey', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  ctx.renderSettings();
  check('people: settings blocked row rendered with handler',
    els['settings-list'].innerHTML.indexOf('Blocked people') !== -1 &&
    els['settings-list'].innerHTML.indexOf('onclick="openBlockedPeople()"') !== -1);
  ctx.openChatInfoFor('dm_u1_u2');
  check('people: contact info renders Block + Report handlers',
    els['modal-card'].innerHTML.indexOf("openBlockConfirm('u2'") !== -1 &&
    els['modal-card'].innerHTML.indexOf("openReportUser('u2'") !== -1 &&
    els['modal-card'].innerHTML.indexOf('saved on this phone only') !== -1);
  ctx.openBlockConfirm('u2', 'Friend');
  check('people: block confirm is honest about shared groups + privacy',
    els['modal-card'].innerHTML.indexOf('shared groups') !== -1 &&
    els['modal-card'].innerHTML.indexOf('Privacy settings') !== -1 &&
    els['modal-card'].innerHTML.indexOf("confirmBlockUser('u2','Friend')") !== -1);
  await ctx.confirmBlockUser('u2', 'Friend');
  check('people: block stored locally and synced',
    ctx.isBlockedUid('u2') === true &&
    calls.some((c) => c[0] === 'setBlockedUser' && c[1] === 'u2' && c[2] === true));
  ctx.openChat('dm_u1_u2');
  check('people: blocked DM composer disabled with notice + Unblock handler',
    els['msg-input'].disabled === true &&
    !els['composer-notice']._cls.has('hidden') &&
    els['composer-notice'].innerHTML.indexOf('You blocked') !== -1 &&
    els['composer-notice'].innerHTML.indexOf("unblockUser('u2')") !== -1);
  const sendsBeforeBlock = calls.filter((c) => c[0] === 'sendChatMessage').length;
  els['msg-input'].value = 'hello?';
  ctx.sendMessage();
  check('people: send while blocked is refused locally',
    calls.filter((c) => c[0] === 'sendChatMessage').length === sendsBeforeBlock &&
    els['toast'].textContent.indexOf('You blocked') !== -1);
  const callsBeforeBlock = calls.filter((c) => c[0] === 'createCall').length;
  ctx.startChatCall(false);
  await sleep(10);
  check('people: call while blocked is refused locally',
    calls.filter((c) => c[0] === 'createCall').length === callsBeforeBlock &&
    els['toast'].textContent.indexOf('unblock them to call') !== -1);
  // Incoming call + transfer from the blocked person: silently declined.
  const declinesBefore = calls.filter((c) => c[0] === 'declineCall' && c[1] === 'call_blocked').length;
  els['call-screen']._cls.add('hidden');
  ctx.startIncomingCallListener();
  ctx._incomingCb([{ _id: 'call_blocked', from: 'u2', to: 'u1', type: 'video', status: 'ringing', createdAt: { toMillis: () => Date.now() } }]);
  await sleep(10);
  check('people: incoming blocked call suppressed and declined',
    calls.filter((c) => c[0] === 'declineCall' && c[1] === 'call_blocked').length === declinesBefore + 1 &&
    els['call-screen']._cls.has('hidden'));
  ctx.startIncomingTransferListener();
  ctx._incomingTransferCb([{ _id: 'tr_blocked', from: 'u2', to: 'u1', status: 'offered', fileName: 'x.pdf', fileSize: 10 }]);
  await sleep(10);
  check('people: incoming blocked transfer declined quietly',
    calls.some((c) => c[0] === 'declineTransfer' && c[1] === 'tr_blocked'));
  // Settings blocked list renders the person + Unblock handler.
  ctx.openBlockedPeople();
  check('people: blocked list renders person with Unblock handler',
    els['modal-card'].innerHTML.indexOf('Friend') !== -1 &&
    els['modal-card'].innerHTML.indexOf("unblockUser('u2')") !== -1);
  await ctx.unblockUser('u2');
  check('people: unblock clears state and syncs delete',
    ctx.isBlockedUid('u2') === false &&
    calls.some((c) => c[0] === 'setBlockedUser' && c[1] === 'u2' && c[2] === false));
  ctx.openChat('dm_u1_u2');
  check('people: composer re-enabled after unblock',
    els['msg-input'].disabled === false && els['composer-notice']._cls.has('hidden'));
  ctx.closeChat();
  // Block sync denied (old rules): local block + honest publish hint,
  // and an unblock tombstone is not resurrected by the server list.
  ctx._blockSyncFails = true;
  await ctx.blockUser('u3', 'Third');
  check('people: denied block sync still blocks locally with rules hint',
    ctx.isBlockedUid('u3') === true &&
    els['toast'].textContent.indexOf('on this phone') !== -1 &&
    els['toast'].textContent.indexOf('Firestore rules published') !== -1);
  await ctx.unblockUser('u3');
  ctx.reconcileBlockedUsers([{ uid: 'u3', name: 'Third' }]);
  check('people: unblock tombstone survives stale server list',
    ctx.isBlockedUid('u3') === false);
  ctx._blockSyncFails = false;
  ctx.reconcileBlockedUsers([]);
  check('people: tombstone clears once server confirms',
    !ctx.state.blockedUsers.some((b) => b.uid === 'u3'));
  // Report: truthful wording, local record, block offered.
  ctx.openReportUser('u2', 'Friend', 'dm_u1_u2');
  check('people: report modal says no moderation team, nothing sent',
    els['modal-card'].innerHTML.indexOf('no moderation team') !== -1 &&
    els['modal-card'].innerHTML.indexOf('nothing is sent anywhere') !== -1 &&
    els['modal-card'].innerHTML.indexOf("saveReport('u2','Friend','dm_u1_u2')") !== -1);
  ctx.document.getElementById('report-reason').value = 'Spam';
  ctx.document.getElementById('report-note').value = 'repeated ads';
  const record = ctx.saveReport('u2', 'Friend', 'dm_u1_u2');
  check('people: report saved locally with reason/note and block offered',
    record && record.reason === 'Spam' && record.note === 'repeated ads' &&
    ctx.reportRecords().length === 1 &&
    els['modal-card'].innerHTML.indexOf('Nothing was sent anywhere') !== -1 &&
    els['modal-card'].innerHTML.indexOf("openBlockConfirm('u2'") !== -1);
  ctx.closeModal();

  // Legacy group (creator-only `admin`): roles interpret gracefully.
  ctx.upsertRealChat({ _id: 'g-people', participants: ['u1', 'u2', 'u3'], type: 'group', name: 'People Group', admin: 'u1', lastMessage: '', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  const gPeople = ctx.getChat('g-people');
  check('group: legacy admin is owner, others members',
    ctx.groupOwnerUid(gPeople) === 'u1' &&
    ctx.isGroupAdmin(gPeople, 'u1') === true &&
    ctx.isGroupAdmin(gPeople, 'u2') === false &&
    ctx.groupRoleLabel(gPeople, 'u1') === 'Group owner');
  ctx.openChatInfoFor('g-people');
  check('group: admin info renders edit/invite/requests/only-admins handlers',
    els['modal-card'].innerHTML.indexOf("openEditGroup('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("openGroupInvite('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("openJoinRequests('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("toggleOnlyAdminsCanMessage('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("openGroupMemberActions('g-people','u2'") !== -1);
  ctx.openGroupMemberActions('g-people', 'u2', 'Friend');
  check('group: member actions render promote/transfer/report/block',
    els['modal-card'].innerHTML.indexOf("setGroupRole('g-people','u2',true)") !== -1 &&
    els['modal-card'].innerHTML.indexOf("transferGroupOwnership('g-people','u2'") !== -1 &&
    els['modal-card'].innerHTML.indexOf("openReportUser('u2'") !== -1 &&
    els['modal-card'].innerHTML.indexOf("openBlockConfirm('u2'") !== -1);
  await ctx.setGroupRole('g-people', 'u2', true);
  check('group: owner promotes co-admin (admins+owner written)',
    ctx.isGroupAdmin(gPeople, 'u2') === true &&
    calls.some((c) => c[0] === 'setGroupAdmins' && c[1] === 'g-people' && c[3] === 'u1' && c[2].indexOf('u2') !== -1));
  // A co-admin cannot promote/demote/transfer (owner-only).
  ctx.KsriFirebase.user = { uid: 'u2', email: 'friend@ksri.app' };
  const roleWritesBefore = calls.filter((c) => c[0] === 'setGroupAdmins').length;
  await ctx.setGroupRole('g-people', 'u3', true);
  ctx.transferGroupOwnership('g-people', 'u3', 'Third');
  check('group: co-admin cannot promote or transfer',
    calls.filter((c) => c[0] === 'setGroupAdmins').length === roleWritesBefore &&
    ctx.isGroupAdmin(gPeople, 'u3') === false);
  ctx.KsriFirebase.user = { uid: 'u1', email: 'returning@ksri.app' };
  ctx.transferGroupOwnership('g-people', 'u2', 'Friend');
  check('group: transfer asks first with honest copy',
    els['modal-card'].innerHTML.indexOf('stay on as an admin') !== -1);
  ctx.ksriConfirmYes();
  await sleep(10);
  check('group: ownership transferred, old owner stays admin',
    ctx.groupOwnerUid(gPeople) === 'u2' &&
    ctx.isGroupAdmin(gPeople, 'u1') === true &&
    gPeople.admin === 'u2');
  // Restore u1 as owner for the settings checks below.
  gPeople.ownerUid = 'u1'; gPeople.admin = 'u1'; gPeople.admins = ['u1', 'u2'];
  // Non-admin view: no management controls, leave offered.
  ctx.upsertRealChat({ _id: 'g-other', participants: ['u2', 'u1', 'u3'], type: 'group', name: 'Other People', admin: 'u2', admins: ['u2'], ownerUid: 'u2', onlyAdminsCanMessage: true, description: 'Announcements', lastMessage: '', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  ctx.openChatInfoFor('g-other');
  check('group: non-admin sees description + only-admins note, no controls',
    els['modal-card'].innerHTML.indexOf('Announcements') !== -1 &&
    els['modal-card'].innerHTML.indexOf('Only admins can send messages') !== -1 &&
    els['modal-card'].innerHTML.indexOf('openEditGroup') === -1 &&
    els['modal-card'].innerHTML.indexOf('openGroupInvite') === -1 &&
    els['modal-card'].innerHTML.indexOf("leaveGroup('g-other')") !== -1);
  ctx.closeModal();
  ctx.openChat('g-other');
  check('group: only-admins composer disabled for member with notice',
    els['msg-input'].disabled === true &&
    els['composer-notice'].innerHTML.indexOf('Only admins can send messages') !== -1 &&
    els['composer-notice'].innerHTML.indexOf('react and vote in polls') !== -1);
  const sendsBeforeOnlyAdmins = calls.filter((c) => c[0] === 'sendChatMessage').length;
  els['msg-input'].value = 'announcement?';
  ctx.sendMessage();
  check('group: only-admins send guard refuses member',
    calls.filter((c) => c[0] === 'sendChatMessage').length === sendsBeforeOnlyAdmins);
  // Reactions + poll votes stay open to members (documented choice).
  const gOther = ctx.getChat('g-other');
  gOther.messages.push({ id: 'gp1', from: 'Friend', senderId: 'u2', text: '', time: Date.now(), type: 'poll', reactions: {}, poll: { question: 'Lunch?', options: [{ text: 'Yes', votes: 0 }, { text: 'No', votes: 0 }], voted: null } });
  ctx.reactToMessage('gp1', '👍');
  ctx.votePoll('gp1', 0);
  check('group: member can still react and vote in only-admins group',
    gOther.messages.find((m) => m.id === 'gp1').reactions['👍'] === true &&
    gOther.messages.find((m) => m.id === 'gp1').poll.options[0].votes === 1);
  ctx.closeChat();
  // Toggle only-admins on as admin.
  await ctx.toggleOnlyAdminsCanMessage('g-people');
  check('group: admin toggles only-admins messaging',
    gPeople.onlyAdminsCanMessage === true &&
    calls.some((c) => c[0] === 'updateGroupSettings' && c[1] === 'g-people' && c[2].onlyAdminsCanMessage === true));
  await ctx.toggleOnlyAdminsCanMessage('g-people');
  // Description + icon save (size-capped data URL, monogram fallback).
  ctx.openEditGroup('g-people');
  check('group: edit modal renders icon/name/description/save handlers',
    els['modal-card'].innerHTML.indexOf('chooseGroupIcon()') !== -1 &&
    els['modal-card'].innerHTML.indexOf('edit-group-description') !== -1 &&
    els['modal-card'].innerHTML.indexOf("saveGroupSettings('g-people')") !== -1);
  ctx.document.getElementById('edit-group-name').value = 'People Group';
  ctx.document.getElementById('edit-group-description').value = 'Family plans';
  const tinyIcon = 'data:image/jpeg;base64,' + Buffer.from('icon').toString('base64');
  ctx.pendingGroupIcon = tinyIcon;
  await ctx.saveGroupSettings('g-people');
  check('group: description + icon saved and shown in chat row',
    gPeople.description === 'Family plans' &&
    gPeople.icon === tinyIcon &&
    ctx.chatRow(gPeople).indexOf(tinyIcon) !== -1 &&
    calls.some((c) => c[0] === 'updateGroupSettings' && c[2].description === 'Family plans' && c[2].icon === tinyIcon));
  check('group: oversized icon rejected by validator',
    ctx.validGroupIcon('data:image/jpeg;base64,' + 'A'.repeat(200000)) === false &&
    ctx.validGroupIcon(tinyIcon) === true &&
    ctx.validGroupIcon('javascript:alert(1)') === false);
  ctx.openEditGroup('g-people');
  ctx.document.getElementById('edit-group-name').value = 'People Group';
  ctx.document.getElementById('edit-group-description').value = 'Family plans';
  ctx.pendingGroupIcon = 'data:image/jpeg;base64,' + 'A'.repeat(200000);
  const settingsWritesBefore = calls.filter((c) => c[0] === 'updateGroupSettings').length;
  await ctx.saveGroupSettings('g-people');
  check('group: oversized icon never written',
    calls.filter((c) => c[0] === 'updateGroupSettings').length === settingsWritesBefore);
  ctx.pendingGroupIcon = undefined;
  ctx.closeModal();

  // Invite lifecycle: create -> share text -> reset kills old -> revoke.
  ctx.openGroupInvite('g-people');
  await sleep(10);
  check('invite: empty state offers create handler',
    els['modal-card'].innerHTML.indexOf("createGroupInviteLink('g-people')") !== -1);
  await ctx.createGroupInviteLink('g-people');
  const token1 = ctx._inviteStore['g-people'].token;
  check('invite: token is 128-bit hex and link renders with handlers',
    /^[0-9a-f]{32}$/.test(token1) &&
    els['modal-card'].innerHTML.indexOf('ksri://join/g-people/' + token1) !== -1 &&
    els['modal-card'].innerHTML.indexOf("copyGroupInviteLink('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("resetGroupInviteLink('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("revokeGroupInviteLink('g-people')") !== -1 &&
    els['modal-card'].innerHTML.indexOf("toggleInviteApproval('g-people')") !== -1);
  check('invite: link parses out of share text',
    (() => { const p = ctx.parseGroupInviteLink('Join us!\nksri://join/g-people/' + token1 + '\npaste it'); return p && p.chatId === 'g-people' && p.token === token1; })());
  check('invite: garbage does not parse', ctx.parseGroupInviteLink('hello there') === null);
  // Direct join (approval off) as a non-member group id.
  ctx._inviteStore['g-join'] = { token: token1, approvalRequired: false };
  const joined = await ctx.joinGroupWithLink('ksri://join/g-join/' + token1);
  check('invite: direct join requests then self-adds',
    joined === true &&
    calls.some((c) => c[0] === 'requestGroupJoin' && c[1] === 'g-join') &&
    calls.some((c) => c[0] === 'joinGroupWithInvite' && c[1] === 'g-join'));
  // Approval on: request queues, admin approves/declines.
  ctx._inviteStore['g-join'].approvalRequired = true;
  const queued = await ctx.joinGroupWithLink('ksri://join/g-join/' + token1);
  check('invite: approval group queues the request with honest copy',
    queued === false &&
    els['modal-card'].innerHTML.indexOf('An admin needs to approve') !== -1 &&
    els['modal-card'].innerHTML.indexOf('cannot notify you') !== -1);
  ctx.upsertRealChat({ _id: 'g-join', participants: ['u1', 'u2'], type: 'group', name: 'Join Group', admin: 'u1', ownerUid: 'u1', admins: ['u1'], lastMessage: '', updatedAt: { toMillis: () => Date.now() }, typing: {} });
  ctx._joinRequests['g-join'] = [
    { uid: 'u3', token: token1, displayName: 'Third', status: 'pending' },
    { uid: 'u9', token: token1, displayName: 'Ninth', status: 'pending' }
  ];
  ctx.openJoinRequests('g-join');
  await sleep(10);
  check('invite: join requests render approve/decline handlers',
    els['modal-card'].innerHTML.indexOf("approveJoinRequest('g-join','u3'") !== -1 &&
    els['modal-card'].innerHTML.indexOf("declineJoinRequest('g-join','u9')") !== -1 &&
    els['modal-card'].innerHTML.indexOf('not notified') !== -1);
  await ctx.approveJoinRequest('g-join', 'u3', 'Third');
  check('invite: approve adds member and clears request',
    calls.some((c) => c[0] === 'addGroupMember' && c[1] === 'g-join' && c[2] === 'u3') &&
    ctx.getChat('g-join').participants.indexOf('u3') !== -1 &&
    !ctx._joinRequests['g-join'].some((r) => r.uid === 'u3'));
  await ctx.declineJoinRequest('g-join', 'u9');
  check('invite: decline deletes the request',
    !ctx._joinRequests['g-join'].some((r) => r.uid === 'u9'));
  ctx.closeModal();
  // Reset kills the old token; revoke kills the link entirely.
  await ctx.resetGroupInviteLink('g-people');
  const token2 = ctx._inviteStore['g-people'].token;
  check('invite: reset mints a new token', token2 && token2 !== token1 && /^[0-9a-f]{32}$/.test(token2));
  ctx._inviteStore['g-reset'] = { token: token2, approvalRequired: false };
  const oldLinkJoin = await ctx.joinGroupWithLink('ksri://join/g-reset/' + token1);
  check('invite: old link no longer works after reset',
    oldLinkJoin === false &&
    els['toast'].textContent.indexOf('did not work') !== -1);
  await ctx.revokeGroupInviteLink('g-people');
  check('invite: revoke clears the token',
    ctx._inviteStore['g-people'].token === null &&
    els['modal-card'].innerHTML.indexOf("createGroupInviteLink('g-people')") !== -1);
  ctx.closeModal();
  // Permission-denied (old rules) degrades with the publish hint.
  ctx._inviteDenied = true;
  ctx.openGroupInvite('g-people');
  await sleep(10);
  check('invite: old-rules denial explains publishing, never silent',
    els['modal-card'].innerHTML.indexOf('not available yet') !== -1 &&
    els['modal-card'].innerHTML.indexOf('Firestore') !== -1);
  ctx._inviteDenied = false;
  ctx.closeModal();
  // Paste-to-join entry point rendered in New chat.
  ctx.openRealNewChat();
  check('invite: New chat renders paste-to-join handler',
    els['modal-card'].innerHTML.indexOf('openJoinGroup()') !== -1 &&
    els['modal-card'].innerHTML.indexOf('Join a group with invite link') !== -1);
  ctx.openJoinGroup();
  check('invite: join modal renders input + submit handler',
    els['modal-card'].innerHTML.indexOf('join-group-link') !== -1 &&
    els['modal-card'].innerHTML.indexOf('submitJoinGroup()') !== -1);
  ctx.closeModal();
  // Leave group (member) + owner cannot leave with members present.
  ctx.leaveGroup('g-people');
  check('group: owner with members cannot leave before transfer',
    els['toast'].textContent.indexOf('Transfer ownership') !== -1);
  ctx.state.blockedUsers = [];
  ctx.state.reports = [];

  // ---- In-app software updates ----
  // Fake KsriUpdater bridge + fake GitHub Releases API. The app
  // compares the installed build (versionCode = workflow run
  // number) with the rolling "latest" release, banners when a
  // newer build exists, downloads on tap with progress, handles
  // the install-permission grant, then hands off to the system
  // installer. No release yet / rate limit / offline must all
  // degrade honestly.
  const updCalls = [];
  let updInfo = { versionCode: 124, versionName: '1.0.124', canInstall: true };
  let updProgressCb = null;
  let updDownloadFails = false;
  const fakeUpdater = {
    getInfo: () => { updCalls.push(['getInfo']); return Promise.resolve(Object.assign({}, updInfo)); },
    addListener: (ev, cb) => { updCalls.push(['addListener', ev]); updProgressCb = cb; return Promise.resolve({ remove: () => {} }); },
    downloadUpdate: (opts) => {
      updCalls.push(['downloadUpdate', opts]);
      if (updDownloadFails) { updDownloadFails = false; return Promise.reject(new Error('The download did not finish. Tap Download again to resume it.')); }
      if (updProgressCb) updProgressCb({ downloaded: 7000000, total: 14000000, percent: 50 });
      return Promise.resolve({ downloaded: true, size: 14000000, canInstall: updInfo.canInstall });
    },
    installDownloaded: () => {
      updCalls.push(['installDownloaded']);
      return Promise.resolve(updInfo.canInstall ? { launched: true } : { launched: false, needsPermission: true });
    },
    openInstallSettings: () => { updCalls.push(['openInstallSettings']); return Promise.resolve({ opened: true }); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { KsriUpdater: fakeUpdater } };
  let updFetchImpl = () => Promise.reject(new Error('offline'));
  ctx.fetch = (url, opts) => { updCalls.push(['fetch', url]); return updFetchImpl(url, opts); };
  const updRelease = (build) => ({
    name: 'Ksri build ' + build,
    tag_name: 'latest',
    body: 'Build: ' + build + '\nversionName: 1.0.' + build,
    assets: [{
      name: 'ksri.apk', size: 14000000,
      browser_download_url: 'https://github.com/hadhvikcc-ux/Ksri/releases/download/latest/ksri.apk',
      digest: 'sha256:' + 'a'.repeat(64)
    }]
  });
  const updOk = (build) => () => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve(updRelease(build)) });
  const resetUpdate = () => {
    Object.assign(ctx.updateState, {
      status: 'idle', currentBuild: null, currentVersion: '', canInstall: null,
      latestBuild: null, latestSize: 0, downloadUrl: '', sha256: '',
      progress: -1, downloadedBytes: 0, downloaded: false, message: ''
    });
    ctx.updateBannerDismissedBuild = null;
    ctx.updateAwaitingPermission = false;
    delete store.ksri_update_last_check;
    delete store.ksri_update_previous_build;
  };
  resetUpdate();
  // Pure parsing/comparison: newer, equal, older, malformed.
  check('update: parse release build/size/url/sha',
    (() => { const r = ctx.parseUpdateRelease(updRelease(125));
      return r && r.build === 125 && r.size === 14000000 &&
        r.url === 'https://github.com/hadhvikcc-ux/Ksri/releases/download/latest/ksri.apk' &&
        r.sha256 === 'a'.repeat(64); })());
  check('update: compare newer/equal/older/malformed',
    ctx.compareUpdateBuilds(124, 125) === 1 &&
    ctx.compareUpdateBuilds(124, 124) === 0 &&
    ctx.compareUpdateBuilds(124, 123) === -1 &&
    ctx.compareUpdateBuilds(null, 125) === null &&
    ctx.compareUpdateBuilds(124, 'x') === null);
  check('update: malformed releases parse to null',
    ctx.parseUpdateRelease(null) === null &&
    ctx.parseUpdateRelease({}) === null &&
    ctx.parseUpdateRelease({ name: 'Ksri build 125', assets: [] }) === null &&
    ctx.parseUpdateRelease({ name: 'Ksri', body: '', assets: [{ name: 'ksri.apk', browser_download_url: 'https://github.com/x/ksri.apk' }] }) === null);
  // Settings row is rendered with its handler.
  ctx.renderSettings();
  check('update: settings row rendered with handler',
    els['settings-list'].innerHTML.indexOf('Check for updates') !== -1 &&
    els['settings-list'].innerHTML.indexOf('onclick="openUpdateSettings()"') !== -1);
  // No release yet (workflow not pasted): honest unavailable.
  updFetchImpl = () => Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve({}) });
  await ctx.checkForUpdates(true);
  check('update: no release yet says so plainly',
    ctx.updateState.status === 'unavailable' &&
    ctx.updateState.message.indexOf('No updates available yet') !== -1 &&
    ctx.updateState.currentBuild === 124);
  check('update: check hits the public latest-release API',
    updCalls.some((c) => c[0] === 'fetch' &&
      c[1] === 'https://api.github.com/repos/hadhvikcc-ux/Ksri/releases/latest'));
  // Rate limit and offline are honest errors, not crashes.
  updFetchImpl = () => Promise.resolve({ status: 403, ok: false, json: () => Promise.resolve({}) });
  await ctx.checkForUpdates(true);
  check('update: rate limit is explained',
    ctx.updateState.status === 'error' &&
    ctx.updateState.message.indexOf('rate-limiting') !== -1);
  updFetchImpl = () => Promise.reject(new Error('offline'));
  await ctx.checkForUpdates(true);
  check('update: offline is explained',
    ctx.updateState.status === 'error' &&
    ctx.updateState.message.indexOf('internet connection') !== -1);
  updFetchImpl = () => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ name: 'x', assets: [] }) });
  await ctx.checkForUpdates(true);
  check('update: malformed release data is an honest error',
    ctx.updateState.status === 'error' &&
    ctx.updateState.message.indexOf('incomplete') !== -1);
  // Same build: up to date, no banner, never re-offered.
  updFetchImpl = updOk(124);
  await ctx.checkForUpdates(true);
  check('update: same build is up to date with no banner',
    ctx.updateState.status === 'uptodate' &&
    ctx.updateState.message.indexOf('up to date') !== -1 &&
    els['update-banner']._cls.has('hidden'));
  // Newer build: available, banner shows, modal offers download.
  updFetchImpl = updOk(125);
  await ctx.checkForUpdates(true);
  check('update: newer build is available with banner',
    ctx.updateState.status === 'available' &&
    ctx.updateState.latestBuild === 125 &&
    !els['update-banner']._cls.has('hidden') &&
    els['update-banner-text'].textContent.indexOf('build 125') !== -1);
  ctx.openUpdateSettings();
  await sleep(10);
  check('update: modal shows build, size and Download handler',
    els['modal-card'].innerHTML.indexOf('Software update') !== -1 &&
    els['modal-card'].innerHTML.indexOf('Build 125 is available') !== -1 &&
    els['modal-card'].innerHTML.indexOf('13.4 MB') !== -1 &&
    els['modal-card'].innerHTML.indexOf('onclick="startUpdateDownload()">Download update') !== -1 &&
    els['modal-card'].innerHTML.indexOf('update themselves silently') !== -1);
  // Download failure: back to available with reason, retry resumes.
  updDownloadFails = true;
  await ctx.startUpdateDownload();
  check('update: failed download returns to available with reason',
    ctx.updateState.status === 'available' &&
    ctx.updateState.message.indexOf('resume') !== -1);
  // Download + install handoff with the exact URL/size/sha.
  const installsBefore = updCalls.filter((c) => c[0] === 'installDownloaded').length;
  await ctx.startUpdateDownload();
  const dl = updCalls.filter((c) => c[0] === 'downloadUpdate').pop();
  check('update: download sends exact url, size and sha256',
    dl && dl[1].url === 'https://github.com/hadhvikcc-ux/Ksri/releases/download/latest/ksri.apk' &&
    dl[1].size === 14000000 && dl[1].sha256 === 'a'.repeat(64));
  check('update: progress listener wired and installer launched',
    updCalls.some((c) => c[0] === 'addListener' && c[1] === 'downloadProgress') &&
    updCalls.filter((c) => c[0] === 'installDownloaded').length === installsBefore + 1 &&
    ctx.updateState.status === 'installing' &&
    ctx.updateState.message.indexOf('Android installer is open') !== -1);
  // Missing install permission: explain, deep-link, continue on return.
  resetUpdate();
  updInfo = { versionCode: 124, versionName: '1.0.124', canInstall: false };
  updFetchImpl = updOk(125);
  await ctx.checkForUpdates(true);
  await ctx.startUpdateDownload();
  check('update: missing install permission is a first-class state',
    ctx.updateState.status === 'permission' &&
    ctx.updateState.downloaded === true &&
    ctx.updateState.message.indexOf('Install unknown apps') !== -1 &&
    ctx.updateModalHtml().indexOf('onclick="openUpdateInstallSettings()">Open install settings') !== -1);
  ctx.openUpdateInstallSettings();
  check('update: install settings deep-link opened',
    updCalls.some((c) => c[0] === 'openInstallSettings'));
  updInfo.canInstall = true;
  const installsBeforeResume = updCalls.filter((c) => c[0] === 'installDownloaded').length;
  ctx.maybeResumeUpdateInstall();
  await sleep(20);
  check('update: granting permission continues to the installer',
    updCalls.filter((c) => c[0] === 'installDownloaded').length === installsBeforeResume + 1 &&
    ctx.updateState.status === 'installing');
  // Auto-check throttle: inside 6h no fetch, after 6h it checks.
  resetUpdate();
  updFetchImpl = updOk(124);
  store.ksri_update_last_check = String(Date.now());
  const fetchesBefore = updCalls.filter((c) => c[0] === 'fetch').length;
  ctx.maybeAutoCheckForUpdates();
  await sleep(20);
  check('update: auto-check is throttled inside 6 hours',
    updCalls.filter((c) => c[0] === 'fetch').length === fetchesBefore);
  store.ksri_update_last_check = String(Date.now() - 7 * 60 * 60 * 1000);
  ctx.maybeAutoCheckForUpdates();
  await sleep(20);
  check('update: auto-check runs again after 6 hours',
    updCalls.filter((c) => c[0] === 'fetch').length === fetchesBefore + 1 &&
    ctx.updateState.status === 'uptodate');
  // First open after installing: one-time Updated confirmation.
  resetUpdate();
  store.ksri_update_previous_build = '124';
  updInfo = { versionCode: 125, versionName: '1.0.125', canInstall: true };
  await ctx.refreshInstalledVersion();
  check('update: updated build is confirmed once and persisted',
    els['toast'].textContent.indexOf('Updated to build 125') !== -1 &&
    store.ksri_update_previous_build === '125');
  resetUpdate();
  delete ctx.Capacitor;
  delete ctx.fetch;


  // ---- Group-call upgrades (hand / reactions / pin / request-mute /
  // add participant / scheduled call reminder) ----
  ctx.KsriFirebase.user = { uid: 'u2', email: 'returning@ksri.app' };
  if (ctx.state.user) ctx.state.user.name = 'Test User';
  const famChat = { id: 'gF', name: 'Family', isGroup: true, real: true, participants: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'], color: '#25D366', messages: [] };
  ctx.state.chats = ctx.state.chats.filter((c) => c.id !== 'gF');
  ctx.state.chats.push(famChat);
  ctx.KSRI_GROUP_ADD_TIMEOUT_MS = 40;
  const famDoc = (members, extra) => Object.assign({
    status: 'ringing', hostUid: 'u2', groupChatId: 'gF', groupName: 'Family',
    type: 'voice', participants: ['u2', 'u1', 'u3', 'u4', 'u5'], members
  }, extra || {});
  const signals = () => calls.filter((c) => c[0] === 'updateGroupCallSignal');
  ctx.startRealGroupCall(famChat, 'voice');
  await sleep(20);
  check('upgrades: host call starts with first five (mesh cap)', !!ctx.realGroupCall && ctx.realGroupCall.participants.length === 5);
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }));
  await sleep(20);
  const screenHtml = els['call-screen'].innerHTML || '';
  check('upgrades: rendered Hand/React/People/Add handlers', ['onclick="toggleRaiseHand()"', 'onclick="toggleGroupReactionBar()"', 'onclick="openGroupParticipants()"', 'onclick="openAddGroupParticipant()"'].every((h) => screenHtml.indexOf(h) !== -1));
  check('upgrades: rendered reaction buttons for the fixed set', ['❤️', '👍', '👏', '😂', '🎉'].every((e) => screenHtml.indexOf('onclick="sendGroupReaction(\'' + e + '\')"') !== -1));
  check('upgrades: rendered tile Pin and Ask-to-mute handlers (host)', (els['group-tiles'].innerHTML || '').indexOf('onclick="togglePinGroupParticipant(\'u1\')"') !== -1 && (els['group-tiles'].innerHTML || '').indexOf('onclick="requestGroupMute(\'u1\')"') !== -1);

  // Raise hand: mine signals + shows; theirs shows; host lowers.
  const sigBeforeHand = signals().length;
  ctx.toggleRaiseHand();
  await sleep(10);
  check('hand: toggle writes hands.<me> signal', signals().length === sigBeforeHand + 1 && signals().pop()[2]['hands.u2'] === true);
  check('hand: my tile shows the raised hand', (els['group-tiles'].innerHTML || '').indexOf('group-hand-badge') !== -1);
  check('hand: Hand button shows active', els['group-hand-btn']._cls.has('active'));
  ctx.toggleRaiseHand();
  await sleep(10);
  check('hand: toggle again lowers mine', ctx.realGroupCall.hands['u2'] === false && signals().pop()[2]['hands.u2'] === false);
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }, { hands: { u1: true } }));
  await sleep(10);
  check('hand: remote raised hand shows on their tile', ctx.realGroupCall.hands['u1'] === true && (els['group-tiles'].innerHTML || '').indexOf('group-hand-badge') !== -1);
  check('hand: host tile offers Lower hand handler', (els['group-tiles'].innerHTML || '').indexOf('onclick="lowerGroupHand(\'u1\')"') !== -1);
  ctx.openGroupParticipants();
  const peopleHtml = els['modal-card'].innerHTML || '';
  check('hand: participant list shows hand + Lower/Pin/Ask handlers', peopleHtml.indexOf('hand raised') !== -1 && peopleHtml.indexOf('lowerGroupHand(\'u1\')') !== -1 && peopleHtml.indexOf('togglePinGroupParticipant(\'u1\')') !== -1 && peopleHtml.indexOf('requestGroupMute(\'u1\')') !== -1);
  ctx.closeModal();
  ctx.lowerGroupHand('u1');
  await sleep(10);
  check('hand: host lower writes hands.<uid>=false', signals().pop()[2]['hands.u1'] === false && ctx.realGroupCall.hands['u1'] === false);
  // Leave clears a raised hand even if the doc still says true.
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }, { hands: { u1: true } }));
  await sleep(5);
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'left', u3: 'joined', u4: 'declined', u5: 'ringing' }, { hands: { u1: true } }));
  await sleep(10);
  check('hand: leaving clears the hand', ctx.realGroupCall.hands['u1'] === false);
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }, { hands: {} }));
  await sleep(10);

  // Reactions: send + throttle + remote render + dedupe + fixed set.
  check('reaction: send accepted', ctx.sendGroupReaction('👍') === true);
  await sleep(10);
  const reactionPatch = signals().pop()[2];
  check('reaction: signal carries emoji/at/seq', reactionPatch['reactions.u2'] && reactionPatch['reactions.u2'].emoji === '👍' && reactionPatch['reactions.u2'].seq > 0);
  check('reaction: own tile bursts', (els['group-tiles'].innerHTML || '').indexOf('group-reaction-fx') !== -1);
  const sigBeforeThrottle = signals().length;
  check('reaction: second inside 2s is throttled', ctx.sendGroupReaction('🎉') === false && signals().length === sigBeforeThrottle);
  check('reaction: emoji outside the fixed set is refused', ctx.sendGroupReaction('🚀') === false);
  const remoteReaction = { reactions: { u3: { emoji: '🎉', at: Date.now(), seq: Date.now() } } };
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }, remoteReaction));
  await sleep(10);
  check('reaction: remote reaction renders on sender tile', !!(ctx.realGroupCall.reactionFx['u3']) && (els['group-tiles'].innerHTML || '').indexOf('🎉') !== -1);
  ctx.realGroupCall.reactionFx = {};
  ctx.renderGroupCallScreen();
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }, remoteReaction));
  await sleep(10);
  check('reaction: same seq is never replayed', !ctx.realGroupCall.reactionFx['u3']);

  // Pin / spotlight: local only, unpin, leave-unpin.
  const sigBeforePin = signals().length;
  ctx.togglePinGroupParticipant('u3');
  await sleep(5);
  const pinnedHtml = els['group-tiles'].innerHTML || '';
  check('pin: pinned tile leads in spotlight layout', ctx.realGroupCall.pinnedUid === 'u3' && els['group-tiles']._cls.has('tiles-pinned') && pinnedHtml.indexOf('data-group-uid="u3"') < pinnedHtml.indexOf('data-group-uid="me"') && pinnedHtml.indexOf('group-tile-pinned') !== -1);
  check('pin: purely local (no signal written)', signals().length === sigBeforePin);
  check('pin: Unpin handler rendered', pinnedHtml.indexOf('📌 Unpin') !== -1);
  ctx.togglePinGroupParticipant('u3');
  await sleep(5);
  check('pin: unpin returns to the grid', ctx.realGroupCall.pinnedUid === null && !els['group-tiles']._cls.has('tiles-pinned'));
  ctx.togglePinGroupParticipant('u3');
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'left', u4: 'declined', u5: 'ringing' }));
  await sleep(10);
  check('pin: pinned participant leaving unpins gracefully', ctx.realGroupCall.pinnedUid === null);
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }));
  await sleep(10);

  // Request-mute, host side: request signal + decline response toast.
  ctx.requestGroupMute('u1');
  await sleep(10);
  const muteReqPatch = signals().pop()[2];
  check('request-mute: host request signals muteRequests.<uid>', !!(muteReqPatch['muteRequests.u1'] && muteReqPatch['muteRequests.u1'].by === 'u2' && muteReqPatch['muteRequests.u1'].seq > 0));
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' },
    { muteResponses: { u1: { seq: Date.now() + 1000, status: 'declined', at: Date.now() } } }));
  await sleep(10);
  check('request-mute: host told they kept mic on', (els['toast'].textContent || '').indexOf('kept their mic on') !== -1);
  // Mic state visibility: remote muted icon.
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' },
    { micStates: { u1: 'muted' } }));
  await sleep(10);
  check('mic state: remote muted badge on tile', (els['group-tiles'].innerHTML || '').indexOf('group-mic-badge') !== -1);
  ctx.requestGroupMute('u1');
  await sleep(5);
  check('request-mute: already-muted member is not re-asked', (els['toast'].textContent || '').indexOf('already muted') !== -1);

  // Add participant: blocked exclusion, cap, re-invite + decline,
  // brand-new add (swap), no-answer, join meshes without restart,
  // rules-denied degradation.
  ctx.setBlockedLocal('u6', 'Sixth', true);
  check('add: blocked group member is never a candidate', !ctx.groupAddCandidates().some((c) => c.uid === 'u6'));
  check('add: declined member is a re-invite candidate', ctx.groupAddCandidates().some((c) => c.uid === 'u4' && c.kind === 'reinvite'));
  ctx.addGroupParticipant('u6');
  await sleep(5);
  check('add: blocked invite refused plainly', (els['toast'].textContent || '').indexOf('blocked') !== -1);
  ctx.setBlockedLocal('u6', 'Sixth', false);
  check('add: unblocked group member becomes a new candidate', ctx.groupAddCandidates().some((c) => c.uid === 'u6' && c.kind === 'new'));
  ctx.openAddGroupParticipant();
  const addHtml = els['modal-card'].innerHTML || '';
  check('add: picker renders Invite handlers', addHtml.indexOf('onclick="addGroupParticipant(\'u6\')"') !== -1 && addHtml.indexOf('onclick="addGroupParticipant(\'u4\')"') !== -1);
  ctx.closeModal();
  // Cap: u4 joins -> 5 active; adding u6 must refuse.
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'joined', u5: 'ringing' }));
  await sleep(10);
  const addsBeforeCap = calls.filter((c) => c[0] === 'addGroupCallParticipant').length;
  ctx.addGroupParticipant('u6');
  await sleep(5);
  check('add: mesh cap of 5 enforced honestly', (els['toast'].textContent || '').indexOf('already has 5 people') !== -1 && calls.filter((c) => c[0] === 'addGroupCallParticipant').length === addsBeforeCap);
  ctx.openAddGroupParticipant();
  check('add: picker says the call is full at cap', (els['modal-card'].innerHTML || '').indexOf('already has 5 people') !== -1);
  ctx.closeModal();
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }));
  await sleep(10);
  // Re-invite declined u4, then they decline again.
  ctx.addGroupParticipant('u4');
  await sleep(10);
  check('add: re-invite rings the declined member again', signals().some((c) => c[2]['members.u4'] === 'ringing' && c[2].lastInviteAt > 0) && ctx.realGroupCall.members['u4'] === 'ringing');
  ctx._groupCallCb(famDoc({ u2: 'joined', u1: 'joined', u3: 'joined', u4: 'declined', u5: 'ringing' }));
  await sleep(10);
  check('add: mid-call decline reported to host, call carries on', (els['toast'].textContent || '').indexOf('declined the invite') !== -1 && ctx.realGroupCall !== null);
  // Brand-new u6 swaps out declined u4; no answer, then joins.
  const peerU1Before = ctx.realGroupCall.peers['u1'];
  ctx.addGroupParticipant('u6');
  await sleep(10);
  const addCall = calls.filter((c) => c[0] === 'addGroupCallParticipant').pop();
  check('add: new participant appended via swap within cap', !!addCall && addCall[2].indexOf('u6') !== -1 && addCall[2].indexOf('u4') === -1 && addCall[2].length === 5 && addCall[3] === 'u6' && addCall[4] === 'u4');
  check('add: invitee starts ringing', ctx.realGroupCall.members['u6'] === 'ringing');
  await sleep(70);
  check('add: no-answer reported honestly, invite stays open', (els['toast'].textContent || '').indexOf("hasn't answered yet") !== -1 && ctx.realGroupCall.members['u6'] === 'ringing');
  ctx._groupCallCb({ status: 'ringing', hostUid: 'u2', groupChatId: 'gF', groupName: 'Family', type: 'voice',
    participants: ['u2', 'u1', 'u3', 'u6', 'u5'],
    members: { u2: 'joined', u1: 'joined', u3: 'joined', u6: 'joined', u5: 'ringing' } });
  await sleep(10);
  check('add: joiner meshes with existing participants', !!ctx.realGroupCall.peers['u6']);
  check('add: existing peer connections not restarted', ctx.realGroupCall.peers['u1'] === peerU1Before);
  check('add: host told they joined', (els['toast'].textContent || '').indexOf('joined the call') !== -1);
  // Rules not yet published: brand-new add denied -> honest message.
  famChat.participants.push('u7');
  ctx._groupCallCb({ status: 'ringing', hostUid: 'u2', groupChatId: 'gF', groupName: 'Family', type: 'voice',
    participants: ['u2', 'u1', 'u3', 'u6', 'u5'],
    members: { u2: 'joined', u1: 'joined', u3: 'joined', u6: 'joined', u5: 'declined' } });
  await sleep(10);
  ctx._groupAddDenied = true;
  ctx.addGroupParticipant('u7');
  await sleep(10);
  check('add: unpublished-rules denial degrades honestly', (els['toast'].textContent || '').indexOf('updated Firestore rules') !== -1 && ctx.realGroupCall.participants.indexOf('u7') === -1);
  delete ctx._groupAddDenied;
  famChat.participants = famChat.participants.filter((u) => u !== 'u7');
  ctx.endGroupCall();
  await sleep(10);
  check('upgrades: host end still ends the call', ctx.realGroupCall === null);

  // Member side: request-mute prompt accept/decline; non-host limits.
  ctx._incomingGroupCb([{ _id: 'gcall_member', hostUid: 'u1', groupChatId: 'gF', groupName: 'Family', type: 'voice', status: 'ringing',
    createdAt: { toMillis: () => Date.now() - 2 * 60 * 60 * 1000 }, lastInviteAt: Date.now(),
    participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'ringing', u3: 'joined' },
    reactions: { u3: { emoji: '👏', at: Date.now() - 60000, seq: Date.now() - 60000 } } }]);
  await sleep(10);
  check('member: mid-call invite into a long call still prompts (lastInviteAt freshness)', (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  ctx.acceptGroupCall();
  await sleep(20);
  check('member: joined as non-host', !!ctx.realGroupCall && ctx.realGroupCall.role === 'member');
  check('member: no Add button for non-host', (els['call-screen'].innerHTML || '').indexOf('openAddGroupParticipant') === -1);
  check('member: pre-join reaction not replayed', !ctx.realGroupCall.reactionFx['u3']);
  const memberDoc = (extra) => Object.assign({ status: 'ringing', hostUid: 'u1', groupChatId: 'gF', groupName: 'Family', type: 'voice',
    participants: ['u1', 'u2', 'u3'], members: { u1: 'joined', u2: 'joined', u3: 'joined' } }, extra || {});
  const audioTrack = ctx.realGroupCall.localStream.getAudioTracks()[0];
  audioTrack.enabled = true;
  ctx._groupCallCb(memberDoc({ muteRequests: { u2: { by: 'u3', at: Date.now(), seq: Date.now() - 1000 } } }));
  await sleep(10);
  check('request-mute: prompt only from the host, not any member', !ctx.realGroupCall.mutePrompt);
  ctx._groupCallCb(memberDoc({ muteRequests: { u2: { by: 'u1', at: Date.now(), seq: Date.now() } } }));
  await sleep(10);
  const promptHtml = els['group-mute-prompt'].innerHTML || '';
  check('request-mute: prompt shown with accept/decline handlers', promptHtml.indexOf('asked you to mute') !== -1 && promptHtml.indexOf('onclick="acceptGroupMuteRequest()"') !== -1 && promptHtml.indexOf('onclick="declineGroupMuteRequest()"') !== -1);
  check('request-mute: mic untouched before choosing', audioTrack.enabled === true && ctx.realGroupCall.myMuted === false);
  ctx.declineGroupMuteRequest();
  await sleep(10);
  check('request-mute: decline keeps mic on', audioTrack.enabled === true && ctx.realGroupCall.myMuted === false);
  check('request-mute: decline response signalled', signals().pop()[2]['muteResponses.u2'].status === 'declined');
  ctx._groupCallCb(memberDoc({ muteRequests: { u2: { by: 'u1', at: Date.now(), seq: Date.now() + 5000 } } }));
  await sleep(10);
  ctx.acceptGroupMuteRequest();
  await sleep(10);
  check('request-mute: accept mutes the mic', audioTrack.enabled === false && ctx.realGroupCall.myMuted === true);
  check('request-mute: accept response + mic state signalled', signals().some((c) => c[2]['muteResponses.u2'] && c[2]['muteResponses.u2'].status === 'muted') && signals().some((c) => c[2]['micStates.u2'] === 'muted'));
  audioTrack.enabled = true;
  ctx.requestGroupMute('u1');
  await sleep(5);
  check('request-mute: non-host cannot request mute', (els['toast'].textContent || '').indexOf('Only the host') !== -1);
  ctx.addGroupParticipant('u4');
  await sleep(5);
  check('add: non-host cannot add participants', (els['toast'].textContent || '').indexOf('Only the host') !== -1);
  ctx.lowerGroupHand('u1');
  await sleep(5);
  check('hand: non-host cannot lower another hand', (els['toast'].textContent || '').indexOf('Only the host') !== -1);
  // Leaving clears my hand in the same write as members=left.
  ctx.toggleRaiseHand();
  await sleep(10);
  ctx.endGroupCall();
  await sleep(10);
  const leavePatch = signals().pop()[2];
  check('hand: leaving writes left + hand cleared together', leavePatch['members.u2'] === 'left' && leavePatch['hands.u2'] === false);
  delete ctx.KSRI_GROUP_ADD_TIMEOUT_MS;

  // ---- Scheduled group-call reminders ----
  const remScheduled = [];
  const remCancelled = [];
  let remPerm = 'granted';
  const fakeRemLN = {
    checkPermissions: () => Promise.resolve({ display: remPerm === 'granted' ? 'granted' : 'prompt' }),
    requestPermissions: () => Promise.resolve({ display: remPerm }),
    schedule: (opts) => { (opts.notifications || []).forEach((n) => remScheduled.push(n)); return Promise.resolve({ notifications: opts.notifications }); },
    cancel: (opts) => { (opts.notifications || []).forEach((n) => remCancelled.push(n.id)); return Promise.resolve(); },
    addListener: () => Promise.resolve()
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: fakeRemLN } };
  ctx.state.scheduledCallReminders = [];
  ctx.renderSettings();
  check('reminder: Settings row handler rendered', (els['settings-list'].innerHTML || '').indexOf("openScheduledCallReminders()") !== -1);
  ctx.openScheduledCallReminders('gF');
  const remHtml = els['modal-card'].innerHTML || '';
  check('reminder: honest local-only wording + save handler', remHtml.indexOf('on this phone only') !== -1 && remHtml.indexOf('other members are not notified') !== -1 && remHtml.indexOf('onclick="saveScheduledCallReminder()"') !== -1);
  const futureLocal = (mins) => { const d = new Date(Date.now() + mins * 60000); const pad = (n) => ('0' + n).slice(-2);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  ctx.document.getElementById('call-rem-group').value = 'gF';
  ctx.document.getElementById('call-rem-type').value = 'video';
  ctx.document.getElementById('call-rem-time').value = futureLocal(120);
  ctx.document.getElementById('call-rem-note').value = 'Sunday family call';
  ctx.saveScheduledCallReminder();
  await sleep(20);
  check('reminder: scheduled with local notification', remScheduled.length === 1 && remScheduled[0].extra.kind === 'call-reminder' && remScheduled[0].extra.chatId === 'gF' && remScheduled[0].schedule.at.getTime() > Date.now());
  check('reminder: persisted in state and storage (survives restart)', ctx.state.scheduledCallReminders.length === 1 && (store['ksri_v1'] || '').indexOf('Sunday family call') !== -1);
  const remId = ctx.state.scheduledCallReminders[0].id;
  ctx.openScheduledCallReminders('gF');
  const remListHtml = els['modal-card'].innerHTML || '';
  check('reminder: list shows entry with Start/Cancel handlers', remListHtml.indexOf('Sunday family call') !== -1 && remListHtml.indexOf('startScheduledCallReminder(\'' + remId + '\')') !== -1 && remListHtml.indexOf('cancelScheduledCallReminder(\'' + remId + '\')') !== -1);
  // A second reminder, then cancel it.
  ctx.document.getElementById('call-rem-group').value = 'gF';
  ctx.document.getElementById('call-rem-type').value = 'voice';
  ctx.document.getElementById('call-rem-time').value = futureLocal(180);
  ctx.document.getElementById('call-rem-note').value = 'Second';
  ctx.saveScheduledCallReminder();
  await sleep(20);
  check('reminder: second reminder scheduled', ctx.state.scheduledCallReminders.length === 2 && remScheduled.length === 2);
  const secondId = ctx.state.scheduledCallReminders[1].id;
  const secondNotifId = ctx.state.scheduledCallReminders[1].notifId;
  ctx.cancelScheduledCallReminder(secondId);
  await sleep(10);
  check('reminder: cancel removes entry and notification', ctx.state.scheduledCallReminders.length === 1 && remCancelled.indexOf(secondNotifId) !== -1);
  ctx.closeModal();
  // Permission denied: nothing scheduled, nothing stored, said plainly.
  remPerm = 'denied';
  ctx.openScheduledCallReminders('gF');
  ctx.document.getElementById('call-rem-group').value = 'gF';
  ctx.document.getElementById('call-rem-type').value = 'video';
  ctx.document.getElementById('call-rem-time').value = futureLocal(240);
  ctx.document.getElementById('call-rem-note').value = 'Denied one';
  ctx.saveScheduledCallReminder();
  await sleep(20);
  check('reminder: permission denied schedules nothing', remScheduled.length === 2 && ctx.state.scheduledCallReminders.length === 1);
  check('reminder: permission denied explained in UI', (els['modal-card'].innerHTML || '').indexOf('Notification permission was not granted, so no reminder was set') !== -1);
  remPerm = 'granted';
  // Past time: refused.
  ctx.document.getElementById('call-rem-group').value = 'gF';
  ctx.document.getElementById('call-rem-time').value = futureLocal(-60);
  ctx.saveScheduledCallReminder();
  await sleep(10);
  check('reminder: past time refused, nothing scheduled', remScheduled.length === 2 && ctx.state.scheduledCallReminders.length === 1);
  ctx.closeModal();
  // Notification tap: fires once, clears, opens group, one tap starts.
  const tapListener = lnListeners['localNotificationActionPerformed'];
  check('reminder: notification tap listener registered', typeof tapListener === 'function');
  if (tapListener) tapListener({ notification: { extra: { kind: 'call-reminder', reminderId: remId, chatId: 'gF' } } });
  await sleep(20);
  check('reminder: tap clears the fired reminder', ctx.state.scheduledCallReminders.length === 0);
  check('reminder: cleared reminder notification is cancelled', remCancelled.length >= 2);
  check('reminder: tap opens the group ready to start', ctx.currentChatId === 'gF' && (els['modal-card'].innerHTML || '').indexOf("startChatGroupCall('gF','video')") !== -1);
  ctx.closeModal();
  ctx.startChatGroupCall('gF', 'video');
  await sleep(20);
  check('reminder: one tap starts the group call', !!ctx.realGroupCall && ctx.realGroupCall.type === 'video');
  ctx.endGroupCall();
  await sleep(10);
  delete ctx.Capacitor;

  // ---- Daily word notification (Learning hub) ----
  const dwScheduled = [];
  const dwCancelled = [];
  let dwPerm = 'granted';
  const fakeDwLN = {
    checkPermissions: () => Promise.resolve({ display: dwPerm === 'granted' ? 'granted' : 'prompt' }),
    requestPermissions: () => Promise.resolve({ display: dwPerm }),
    schedule: (opts) => { (opts.notifications || []).forEach((n) => dwScheduled.push(n)); return Promise.resolve({ notifications: opts.notifications }); },
    cancel: (opts) => { (opts.notifications || []).forEach((n) => dwCancelled.push(n.id)); return Promise.resolve(); },
    addListener: () => Promise.resolve()
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: fakeDwLN } };
  delete store.ksri_daily_word;
  ctx.openLearningHub();
  let dwHtml = els['learning-screen'].innerHTML || '';
  check('daily word: hub card off by default with toggle + time picker + today preview',
    dwHtml.indexOf('Daily word: off') !== -1 &&
    dwHtml.indexOf('onclick="toggleDailyWord()"') !== -1 &&
    dwHtml.indexOf('id="daily-word-time" type="time" value="08:00"') !== -1 &&
    dwHtml.indexOf('onchange="setDailyWordTime(this.value)"') !== -1 &&
    dwHtml.indexOf('Today:') !== -1 &&
    dwHtml.indexOf('local notification on this phone only') !== -1 &&
    dwHtml.indexOf('Battery optimisation may delay it a little') !== -1);
  ctx.toggleDailyWord();
  await sleep(20);
  check('daily word: toggle on schedules 14 days, fixed ids, distinct words, persisted',
    dwScheduled.length === 14 &&
    dwScheduled.map((n) => n.id).join(',') === Array.from({ length: 14 }, (_, i) => 750000 + i).join(',') &&
    new Set(dwScheduled.map((n) => n.extra.itemId)).size === 14 &&
    dwScheduled.every((n) => n.extra.kind === 'daily-word' && n.schedule.at.getTime() > Date.now() - 60000 &&
      n.schedule.at.getHours() === 8 && n.schedule.at.getMinutes() === 0 && n.title && n.body) &&
    JSON.parse(store.ksri_daily_word).on === true);
  dwHtml = els['learning-screen'].innerHTML || '';
  check('daily word: card shows on after toggle', dwHtml.indexOf('Daily word: on') !== -1);
  // Time change reschedules the same slots at the new time.
  ctx.setDailyWordTime('06:45');
  await sleep(20);
  const dwSecond = dwScheduled.slice(14);
  check('daily word: time change reschedules same slots at 06:45, persisted',
    dwSecond.length === 14 &&
    dwSecond.every((n) => n.schedule.at.getHours() === 6 && n.schedule.at.getMinutes() === 45) &&
    JSON.parse(store.ksri_daily_word).time === '06:45' &&
    dwCancelled.length >= 28);
  // Warm tap opens the hub on that item.
  const dwFirst = dwSecond[0];
  const dwItem = ctx.practiceItemById(dwFirst.extra.itemId);
  if (tapListener) tapListener({ notification: { extra: dwFirst.extra } });
  await sleep(20);
  dwHtml = els['learning-screen'].innerHTML || '';
  check('daily word: warm tap opens the item view',
    !!dwItem && dwHtml.indexOf(dwItem.term) !== -1 && dwHtml.indexOf(dwItem.meaning) !== -1 &&
    dwHtml.indexOf('Practise flashcards') !== -1 &&
    !els['learning-screen']._cls.has('hidden'));
  // Toggle off cancels every slot and persists off (time kept).
  ctx.openLearningHub();
  const dwCancelBefore = dwCancelled.length;
  ctx.toggleDailyWord();
  await sleep(20);
  check('daily word: toggle off cancels all slots, persists off, keeps time',
    dwCancelled.length === dwCancelBefore + 14 &&
    JSON.parse(store.ksri_daily_word).on === false &&
    JSON.parse(store.ksri_daily_word).time === '06:45');
  // Permission denied: toggle does not stick, nothing scheduled.
  dwPerm = 'denied';
  const dwSchedBefore = dwScheduled.length;
  ctx.toggleDailyWord();
  await sleep(20);
  dwHtml = els['learning-screen'].innerHTML || '';
  check('daily word: permission denied schedules nothing, toggle stays off, explained',
    dwScheduled.length === dwSchedBefore &&
    JSON.parse(store.ksri_daily_word).on === false &&
    dwHtml.indexOf('Daily word: off') !== -1 &&
    dwHtml.indexOf('Notification permission was not granted, so the daily word was not turned on') !== -1);
  dwPerm = 'granted';
  // Cold-start tap: stashed before sign-in, opened on entry.
  const dwUser = ctx.state.user;
  ctx.state.user = null;
  if (tapListener) tapListener({ notification: { extra: dwFirst.extra } });
  await sleep(10);
  check('daily word: cold tap stashed before sign-in',
    !!ctx.pendingDailyWord && ctx.pendingDailyWord.itemId === dwFirst.extra.itemId);
  ctx.state.user = dwUser;
  ctx.consumePendingDailyWord();
  await sleep(20);
  dwHtml = els['learning-screen'].innerHTML || '';
  check('daily word: cold tap opens the item after entry, consumed once',
    dwHtml.indexOf(dwItem.term) !== -1 && ctx.pendingDailyWord === null);
  ctx.closeLearningHub();
  delete store.ksri_daily_word;
  delete ctx.Capacitor;

  // ---- FEATURE 2: voice-note upgrades in a real chat ----
  ctx.openChat('dm_u1_u2');
  await sleep(10);
  ctx._messagesCb([
    { _id: 'm-voice1', senderId: 'u2', text: 'Voice message (30s)', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'voice', voiceSecs: 30, voicePeaks: Array(48).fill(50), dataUrl: 'data:audio/webm;base64,AAAA' }
  ]);
  await sleep(10);
  const voiceHtml = els['messages'].innerHTML || '';
  check('voice: echo renders custom player handlers', voiceHtml.indexOf("toggleVoiceNote('m-voice1')") !== -1 &&
    voiceHtml.indexOf("cycleVoiceSpeed('m-voice1')") !== -1 && voiceHtml.indexOf("voiceWaveDown('m-voice1',event)") !== -1);
  check('voice: echo waveform bars from stored peaks', (voiceHtml.match(/vn-bar/g) || []).length === 48 && voiceHtml.indexOf('vn-uniform') === -1);
  const voiceDmChat = ctx.state.chats.find((c) => c.id === "dm_u1_u2");
  const voiceMsg = voiceDmChat.messages.find((m) => m.id === 'm-voice1');
  check('voice: mapRealMessage carries sanitised peaks', !!voiceMsg && voiceMsg.voicePeaks.length === 48 && voiceMsg.voiceSecs === 30);
  // Playback: one shared element, speed persisted, resume persisted.
  const fakeAudios = [];
  ctx.Audio = function () {
    this.src = ''; this.currentTime = 0; this.duration = 30; this.playbackRate = 1; this.paused = true;
    this.listeners = {}; fakeAudios.push(this);
  };
  ctx.Audio.prototype.addEventListener = function (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); };
  ctx.Audio.prototype.play = function () { this.paused = false; return Promise.resolve(); };
  ctx.Audio.prototype.pause = function () { this.paused = true; };
  ctx.toggleVoiceNote('m-voice1');
  check('voice: play starts shared player', fakeAudios.length === 1 && fakeAudios[0].paused === false);
  check('voice: speed cycle applies + persists', ctx.cycleVoiceSpeed('m-voice1') === 1.5 &&
    fakeAudios[0].playbackRate === 1.5 && JSON.parse(store['ksri_voice_prefs']).speed === 1.5);
  fakeAudios[0].currentTime = 11;
  ctx.toggleVoiceNote('m-voice1');
  check('voice: pause saves resume position', fakeAudios[0].paused === true &&
    JSON.parse(store['ksri_voice_prefs']).resume['m-voice1'] === 11);
  ctx.toggleVoiceNote('m-voice1');
  check('voice: resume restores position + speed', fakeAudios[0].currentTime === 11 && fakeAudios[0].playbackRate === 1.5);
  ctx.pauseVoicePlayback();
  // Recording gestures against the fake Firestore send path.
  const voiceSends = () => calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'voice');
  ctx.MediaRecorder = function (stream, opts) {
    this.stream = stream; this.opts = opts; this.state = 'inactive'; this.mimeType = 'audio/webm;codecs=opus';
  };
  ctx.MediaRecorder.prototype.start = function () { this.state = 'recording'; };
  ctx.MediaRecorder.prototype.stop = function () {
    this.state = 'inactive';
    if (this.ondataavailable) this.ondataavailable({ data: { size: 10 } });
    if (this.onstop) this.onstop();
  };
  let voiceGumCalls = 0;
  ctx.navigator = { mediaDevices: { getUserMedia: () => {
    voiceGumCalls++;
    const track = { stopped: false, stop() { this.stopped = true; } };
    return Promise.resolve({ getTracks: () => [track] });
  } } };
  ctx.FileReader = function () {
    this.readAsDataURL = () => { this.result = 'data:audio/webm;base64,AAAA'; if (this.onload) this.onload(); };
  };
  ctx.ringtoneCtx = null; // primeAudio must build the analyser-capable fake below
  ctx.AudioContext = function () {
    this.state = 'running'; this.currentTime = 0; this.destination = {};
    this.resume = () => Promise.resolve();
    this.createOscillator = () => ({ frequency: {}, connect: () => {}, start: () => {}, stop: () => {} });
    this.createGain = () => ({ gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} }, connect: () => {} });
    this.createMediaStreamSource = () => ({ connect: () => {}, disconnect: () => {} });
    this.createAnalyser = () => ({ fftSize: 512, disconnect: () => {},
      getByteTimeDomainData: (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = i % 2 ? 192 : 64; } });
  };
  const vPress = () => ctx.startVoiceNote({ clientX: 300, clientY: 600, pointerId: 1, preventDefault: () => {} });
  const vMove = (x, y) => ctx.voiceMicMove({ clientX: x, clientY: y, pointerId: 1, preventDefault: () => {} });
  const vRelease = () => ctx.stopVoiceNote({ preventDefault: () => {} });
  els['msg-input'].value = 'keep this draft';
  const sendsBefore = voiceSends().length;
  vPress(); await sleep(10);
  ctx.voiceStart = Date.now() - 5000;
  vMove(200, 600); // slide left past cancel threshold
  check('voice: slide-left arms cancel in real chat', ctx.voiceRec.cancelArmed === true);
  vRelease(); await sleep(10);
  check('voice: slide-cancel sends nothing to Firestore', voiceSends().length === sendsBefore);
  vPress(); await sleep(10);
  vMove(300, 500); // slide up to lock
  check('voice: slide-up locks recording', ctx.voiceRec.phase === 'locked');
  vRelease();
  check('voice: locked recording survives release + draft untouched',
    ctx.voiceRec.phase === 'locked' && els['msg-input'].value === 'keep this draft');
  for (let i = 0; i < 20; i++) ctx.sampleVoiceLevel(ctx.voiceRec);
  ctx.voiceStart = Date.now() - 6000;
  ctx.sendLockedVoiceNote(); await sleep(10);
  const voiceSent = voiceSends()[voiceSends().length - 1];
  check('voice: locked Send writes one Firestore voice message', voiceSends().length === sendsBefore + 1 && !!voiceSent);
  check('voice: sent extra carries secs + 48 peaks', !!voiceSent && voiceSent[7].voiceSecs === 6 &&
    Array.isArray(voiceSent[7].voicePeaks) && voiceSent[7].voicePeaks.length === 48);
  // Only-admins group: the central guard blocks recording entirely.
  const voiceGChat = ctx.state.chats.find((c) => c.id === 'gF');
  if (voiceGChat) {
    voiceGChat.onlyAdminsCanMessage = true; voiceGChat.ownerUid = 'u3'; voiceGChat.admin = 'u3'; voiceGChat.admins = ['u3']; // harness user is u2 here, a plain member
    if (!voiceGChat.participants) voiceGChat.participants = ['u1', 'u2'];
    ctx.openChat('gF');
    await sleep(10);
    const voiceGumBefore = voiceGumCalls;
    vPress(); await sleep(10);
        check('voice: only-admins guard blocks mic', voiceGumCalls === voiceGumBefore && !ctx.voiceRec &&
      (els['toast'].textContent || '').indexOf('Only admins') !== -1);
    voiceGChat.onlyAdminsCanMessage = false;
  }


  // ---- FEATURE 4: stickers + photo markup in a real chat ----
  const stickerUrl = 'data:image/webp;base64,' + 'S'.repeat(800);
  const stPackRes = ctx.createStickerPack('Real pack');
  check('sticker: pack created on this phone', stPackRes.ok === true);
  const stAdd = ctx.addStickerToPack(stPackRes.pack.id, stickerUrl, 'circle');
  check('sticker: added within size cap', stAdd.ok === true && stickerUrl.length <= 100000);
  check('sticker: persisted to localStorage', (store['ksri_stickers_v1'] || '').indexOf('Real pack') !== -1);
  ctx.openChat('dm_u1_u2');
  await sleep(10);
  ctx.toggleStickerPicker(true);
  const pickerHtml = els['sticker-picker'].innerHTML || '';
  check('sticker: picker renders pack tab + tap-to-send handler',
    pickerHtml.indexOf("stickerPickerTab('" + stPackRes.pack.id + "')") !== -1 &&
    pickerHtml.indexOf("sendSticker('" + stPackRes.pack.id + "','" + stAdd.sticker.id + "')") !== -1);
  const stickerSends = () => calls.filter((c) => c[0] === 'sendChatMessage' && c[7] && c[7].sticker === true);
  const stBefore = stickerSends().length;
  check('sticker: tap sends through Firestore as image + sticker flag',
    ctx.sendSticker(stPackRes.pack.id, stAdd.sticker.id) === true &&
    stickerSends().length === stBefore + 1 &&
    stickerSends()[stickerSends().length - 1][3] === 'image' &&
    stickerSends()[stickerSends().length - 1][2] === 'Sticker');
  // Echo from Firestore renders bare (transparent, no Save row).
  ctx._messagesCb([
    { _id: 'm-sticker1', senderId: 'u2', text: 'Sticker', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'image', sticker: true, dataUrl: stickerUrl }
  ]);
  await sleep(10);
  const stHtml = els['messages'].innerHTML || '';
  check('sticker: echo renders msg-sticker without photo chrome',
    stHtml.indexOf('msg-sticker') !== -1 && stHtml.indexOf('sticker-img') !== -1 && stHtml.indexOf("saveSharedPhoto('m-sticker1')") === -1);
  const stDm = ctx.state.chats.find((c) => c.id === 'dm_u1_u2');
  check('sticker: mapRealMessage carries the flag',
    stDm.messages.some((m) => m.id === 'm-sticker1' && m.sticker === true));
  // Blocked DM: central guard refuses, nothing reaches Firestore.
  const stOther = stDm.otherUid;
  ctx.state.blockedUsers = [{ uid: stOther, name: 'Friend', at: Date.now() }];
  check('sticker: blocked DM refused by send guard',
    ctx.sendSticker(stPackRes.pack.id, stAdd.sticker.id) === false && stickerSends().length === stBefore + 1);
  ctx.state.blockedUsers = [];
  // Only-admins group as a plain member: refused.
  const stGroup = ctx.state.chats.find((c) => c.id === 'gF');
  if (stGroup) {
    stGroup.onlyAdminsCanMessage = true; stGroup.ownerUid = 'u3'; stGroup.admin = 'u3'; stGroup.admins = ['u3'];
    if (!stGroup.participants) stGroup.participants = ['u1', 'u2'];
    ctx.openChat('gF');
    await sleep(10);
    check('sticker: only-admins group refused by send guard',
      ctx.sendSticker(stPackRes.pack.id, stAdd.sticker.id) === false && stickerSends().length === stBefore + 1 &&
      (els['toast'].textContent || '').indexOf('Only admins') !== -1);
    stGroup.onlyAdminsCanMessage = false;
  }
  // Markup on a staged photo in the real DM: draw, Done replaces the
  // staged image, Send writes the marked-up JPEG to Firestore.
  ctx.openChat('dm_u1_u2');
  await sleep(10);
  const fakeCtx2d = () => {
    const c = {};
    for (const m of ['clearRect', 'drawImage', 'save', 'restore', 'clip', 'beginPath', 'arc', 'arcTo',
      'moveTo', 'lineTo', 'closePath', 'stroke', 'fill', 'fillRect', 'strokeRect', 'translate', 'fillText', 'setLineDash']) c[m] = () => {};
    c.getImageData = (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h });
    c.putImageData = () => {};
    return c;
  };
  const mkOrigCreateElement = ctx.document.createElement;
  ctx.document.createElement = (tag) => tag === 'canvas'
    ? { width: 0, height: 0, getContext: fakeCtx2d, toDataURL: (f) => 'data:' + (f || 'image/png') + ';base64,' + 'M'.repeat(500) }
    : mkOrigCreateElement(tag);
  ctx.Image = function () {
    Object.defineProperty(this, 'src', {
      set(v) { this._src = v; this.width = 400; this.height = 300; if (this.onload) this.onload(); },
      get() { return this._src; }
    });
  };
  const stagedPhoto = 'data:image/jpeg;base64,' + 'P'.repeat(2000);
  ctx.openMediaPreview(stDm, 'image', stagedPhoto, { dataUrl: stagedPhoto });
  check('markup: preview offers Markup + Make sticker handlers',
    (els['modal-card'].innerHTML || '').indexOf('openMarkupFromPreview()') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('makeStickerFromPreview()') !== -1);
  ctx.openMarkupFromPreview();
  check('markup: editor opens on staged photo', !!ctx.markupEditor && ctx.markupEditor.returnTo === 'preview');
  const mkCanvas = els['markup-canvas'];
  mkCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 });
  ctx.markupPointerDown({ clientX: 10, clientY: 10, preventDefault: () => {} });
  ctx.markupPointerMove({ clientX: 90, clientY: 90, preventDefault: () => {} });
  ctx.markupPointerUp();
  check('markup: stroke committed', ctx.markupEditor.state.ops.length === 1);
  ctx.cancelMarkup();
  check('markup: cancel keeps original staged photo', ctx.mediaPreview.dataUrl === stagedPhoto);
  ctx.openMarkupFromPreview();
  ctx.markupPointerDown({ clientX: 10, clientY: 10, preventDefault: () => {} });
  ctx.markupPointerMove({ clientX: 90, clientY: 90, preventDefault: () => {} });
  ctx.markupPointerUp();
  ctx.finishMarkup();
  check('markup: Done replaces staged photo with marked-up JPEG',
    ctx.mediaPreview.dataUrl.indexOf('data:image/jpeg;base64,MMM') === 0);
  const photoSendsBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image' && !(c[7] && c[7].sticker)).length;
  ctx.sendMediaPreview();
  await sleep(10);
  const photoSends = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image' && !(c[7] && c[7].sticker));
  check('markup: marked-up photo sends inline via existing photo path',
    photoSends.length === photoSendsBefore + 1 &&
    photoSends[photoSends.length - 1][7].dataUrl.indexOf('data:image/jpeg;base64,MMM') === 0);
  // Share-target staged image markup.
  ctx.pendingSharedFiles = [{ name: 'shared.jpg', type: 'image/jpeg', size: 1500, dataUrl: stagedPhoto }];
  ctx.fetch = () => Promise.resolve({ blob: () => Promise.resolve({ type: 'image/jpeg', size: 1500 }) });
  ctx.File = function (parts, name, opts) { this.name = name; this.type = (opts && opts.type) || ''; this.size = 1500; };
  ctx.FileReader = function () {
    this.readAsDataURL = () => { this.result = stagedPhoto; if (this.onload) this.onload(); };
  };
  ctx.renderSharedFilesBar();
  check('markup: shared bar offers Markup for staged image',
    (els['shared-files-bar'].innerHTML || '').indexOf('openMarkupShared(0)') !== -1);
  ctx.openMarkupShared(0);
  await sleep(10);
  check('markup: editor opens for shared photo', !!ctx.markupEditor && ctx.markupEditor.returnTo === 'shared');
  ctx.cancelMarkup();
  check('markup: shared cancel keeps staged file', ctx.pendingSharedFiles[0].dataUrl === stagedPhoto);
  ctx.openMarkupShared(0);
  await sleep(10);
  ctx.finishMarkup();
  check('markup: shared Done replaces staged file',
    ctx.pendingSharedFiles[0].name === 'shared-markup.jpg' &&
    ctx.pendingSharedFiles[0].dataUrl.indexOf('data:image/jpeg') === 0);
  ctx.pendingSharedFiles = [];
  ctx.renderSharedFilesBar();
  ctx.document.createElement = mkOrigCreateElement;

  // ---- Retro dial pad: real phone calls from the Calls tab ----
  const dialCalls = [];
  let dialPermState = 'granted';
  let dialRequestState = 'granted';
  ctx.Capacitor = {
    Plugins: {
      KsriDialer: {
        checkCallPermission: () => { dialCalls.push(['check']); return Promise.resolve({ state: dialPermState, asked: dialPermState !== 'prompt' }); },
        requestCallPermission: () => { dialCalls.push(['request']); return Promise.resolve({ state: dialRequestState, asked: true }); },
        placeCall: (arg) => { dialCalls.push(['placeCall', arg.number]); return Promise.resolve({ placed: true, mode: 'call' }); },
        openDialer: (arg) => { dialCalls.push(['openDialer', arg.number]); return Promise.resolve({ opened: true, mode: 'dial' }); }
      }
    },
    isNativePlatform: () => true,
    registerPlugin: (name) => ctx.Capacitor.Plugins[name]
  };
  ctx.state.chats.push({ id: 'dial-dm', name: 'Dial Friend', color: '#000', real: true, isGroup: false, otherUid: 'uDial', unread: 0, messages: [] });
  ctx.openDialPad();
  // Seed after open: openDialPad subscribes to DM profiles and the
  // fake listener answers unknown uids with the u1 profile.
  ctx.realUserCache.uDial = { displayName: 'Dial Friend', phone: '+919876543210' };
  const dialHtml = els['dialpad-screen'].innerHTML || '';
  check('dialpad: retro screen renders keys with letters + handlers',
    dialHtml.indexOf("dialKeyDown('5',event)") !== -1 && dialHtml.indexOf('JKL') !== -1 &&
    dialHtml.indexOf('onclick="placePhoneCall()"') !== -1 && dialHtml.indexOf('Type a number') !== -1);
  // Type the contact's number without country code: match + Ksri offer.
  '9876543210'.split('').forEach((k) => { ctx.dialKeyDown(k, { preventDefault: () => {} }); ctx.dialKeyUp(k); });
  check('dialpad: typed number formatted + contact matched',
    ctx.dialPadNumber === '9876543210' &&
    (els['dialpad-screen'].innerHTML || '').indexOf('98765 43210') !== -1 &&
    (els['dialpad-screen'].innerHTML || '').indexOf("callMatchedOnKsri('dial-dm')") !== -1);
  // Granted permission: direct phone call + recent persisted locally.
  ctx.placePhoneCall();
  await sleep(10);
  check('dialpad: granted permission places real phone call',
    dialCalls.some((c) => c[0] === 'placeCall' && c[1] === '9876543210') &&
    (store['ksri_dial_recents_v1'] || '').indexOf('9876543210') !== -1 &&
    (els['dialpad-screen'].innerHTML || '').indexOf('Recent numbers') !== -1);
  // Denied permission: explanation first, then system-dialer fallback.
  dialPermState = 'denied'; dialRequestState = 'denied';
  ctx.fillDialNumber('9000000001');
  ctx.placePhoneCall();
  await sleep(10);
  check('dialpad: permission explained before requesting',
    (els['modal-card'].innerHTML || '').indexOf('Allow Ksri to make phone calls?') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('onclick="confirmDialPermission()"') !== -1);
  ctx.confirmDialPermission();
  await sleep(10);
  check('dialpad: denied falls back to system dialer prefilled',
    dialCalls.some((c) => c[0] === 'openDialer' && c[1] === '9000000001') &&
    ctx.dialPadStatus.indexOf('Call permission denied — opening your phone dialer') !== -1);
  // Recents clearable; back closes the pad without touching VoIP state.
  ctx.clearDialRecents();
  check('dialpad: recents cleared from this phone', ctx.loadDialRecents().length === 0);
  els['modal'].classList.add('hidden');
  ctx.handleBackButton();
  check('dialpad: back closes pad', ctx.dialPadOpen === false);

  // ---- QR add-contact ----
  if (!ctx.KsriQrAdd) {
    run('www/qrcode-gen.js');
    run('www/jsqr.js');
    run('www/qr-add.js');
  }
  check('qr: handlers published', typeof ctx.openQrAdd === 'function' &&
    typeof ctx.openMyQr === 'function' && typeof ctx.openQrScanner === 'function' &&
    typeof ctx.openGroupInviteQr === 'function');
  check('qr: payload parse foreign/unsupported rejected',
    ctx.KsriQrAdd.parseAnyPayload('https://example.com').kind === 'foreign' &&
    ctx.KsriQrAdd.parseAnyPayload('ksri://add/v2/friendUid1234567').kind === 'add-unsupported');
  // My QR code: needs a realistic-length uid (harness user is 'u1').
  const qrSavedUser = ctx.KsriFirebase.user;
  const qrSavedStateUid = ctx.state.user && ctx.state.user.uid;
  ctx.KsriFirebase.user = { uid: 'meQrUid1234567', email: 'guser@gmail.com' };
  if (ctx.state.user) ctx.state.user.uid = 'meQrUid1234567';
  ctx.openMyQr();
  const qrMyHtml = els['modal-card'].innerHTML || '';
  check('qr: my QR renders SVG payload without contact by default',
    qrMyHtml.indexOf('<svg') !== -1 &&
    qrMyHtml.indexOf('ksri://add/v1/meQrUid1234567') !== -1 &&
    qrMyHtml.indexOf('&amp;c=') === -1 && qrMyHtml.indexOf('?n=') !== -1);
  // Own code and foreign code get honest messages, add nothing.
  ctx.KsriQrAdd.handleScannedText('ksri://add/v1/meQrUid1234567?n=Me', 'add');
  check('qr: own code honest', (els['modal-card'].innerHTML || '').indexOf('your own code') !== -1);
  ctx.KsriQrAdd.handleScannedText('https://example.com/x', 'add');
  check('qr: foreign code honest', (els['modal-card'].innerHTML || '').indexOf('Not a Ksri code') !== -1);
  ctx.KsriFirebase.user = qrSavedUser;
  if (ctx.state.user) ctx.state.user.uid = qrSavedStateUid;
  // Confirm-add: profile name wins over the name inside the code.
  const qrOrigProfile = ctx.KsriFirebase.getUserProfile;
  ctx.KsriFirebase.getUserProfile = (uid) => Promise.resolve(
    uid === 'friendQrUid12345' ? { displayName: 'Real Friend', avatarPhoto: null }
    : uid === 'blockedQrUid123' ? { displayName: 'Blocked QR', avatarPhoto: null }
    : null);
  const qrEnsureBefore = calls.filter((c) => c[0] === 'ensureDM' && c[1] === 'friendQrUid12345').length;
  ctx.KsriQrAdd.handleScannedText('ksri://add/v1/friendQrUid12345?n=Fake%20Name', 'add');
  await sleep(10);
  const qrConfirmHtml = els['modal-card'].innerHTML || '';
  check('qr: confirm shows verified profile name + Add button',
    qrConfirmHtml.indexOf('Real Friend') !== -1 &&
    qrConfirmHtml.indexOf('Fake Name') === -1 &&
    qrConfirmHtml.indexOf('onclick="qrAddConfirm()"') !== -1);
  ctx.qrAddConfirm();
  await sleep(10);
  check('qr: Add opens DM via existing startRealChatWith/ensureDM flow',
    calls.filter((c) => c[0] === 'ensureDM' && c[1] === 'friendQrUid12345').length ===
      qrEnsureBefore + 1);
  // Blocked person: plain message, no silent add/unblock.
  ctx.state.blockedUsers = (ctx.state.blockedUsers || [])
    .concat([{ uid: 'blockedQrUid123', name: 'Blocked QR', at: Date.now() }]);
  ctx.KsriQrAdd.handleScannedText('ksri://add/v1/blockedQrUid123?n=Blocked%20QR', 'add');
  await sleep(10);
  const qrBlockedHtml = els['modal-card'].innerHTML || '';
  check('qr: blocked code respected (explicit unblock only)',
    qrBlockedHtml.indexOf('You blocked') !== -1 &&
    qrBlockedHtml.indexOf('qrAddUnblockAndAdd') !== -1 &&
    qrBlockedHtml.indexOf('onclick="qrAddConfirm()"') === -1 &&
    !calls.some((c) => c[0] === 'ensureDM' && c[1] === 'blockedQrUid123'));
  ctx.qrAddCancel();
  ctx.state.blockedUsers = ctx.state.blockedUsers
    .filter((b) => b.uid !== 'blockedQrUid123');
  // Unknown profile: refused, no Add button.
  ctx.KsriQrAdd.handleScannedText('ksri://add/v1/unknownQrUid123?n=Ghost', 'add');
  await sleep(10);
  check('qr: unknown profile refused',
    (els['modal-card'].innerHTML || '').indexOf('No Ksri profile') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('onclick="qrAddConfirm()"') === -1);
  ctx.KsriFirebase.getUserProfile = qrOrigProfile;
  // Invite code in add context: join confirm, then existing flow.
  const qrJoinBefore = calls.filter((c) => c[0] === 'requestGroupJoin').length;
  ctx.KsriQrAdd.handleScannedText(
    'ksri://join/qrGroup123/0123456789abcdef0123456789abcdef', 'add');
  check('qr: invite code routes to join confirm',
    (els['modal-card'].innerHTML || '').indexOf('Join this group?') !== -1);
  ctx.qrConfirmJoin();
  await sleep(10);
  check('qr: join uses existing invite flow',
    calls.filter((c) => c[0] === 'requestGroupJoin').length === qrJoinBefore + 1);
  ctx.closeModal();


{
  // ---- Per-chat storage manager: rendered list/drill/confirm,
  // move via media-cleaner + verified rename, delete-for-me. ----
  const storageCalls = [];
  const storageB64 = 'data:image/jpeg;base64,' + Buffer.alloc(3000, 7).toString('base64');
  ctx.Capacitor = {
    Plugins: {
      Filesystem: {
        readdir: ({ path: p }) => {
          storageCalls.push(['readdir', p]);
          if (p === 'Ksri') return Promise.resolve({ files: [
            { name: 'photo.jpg', type: 'file', size: 3000, mtime: 1 },
            { name: 'big.zip', type: 'file', size: 9000000, mtime: 2 },
          ] });
          return Promise.resolve({ files: [] });
        },
        mkdir: () => Promise.resolve(),
        rename: (o) => { storageCalls.push(['rename', o]); return Promise.resolve(); },
        stat: ({ path: p }) => p.indexOf('Pictures/KsriDelete') === 0
          ? Promise.resolve({ size: 9000000 }) : Promise.reject(new Error('gone')),
      },
      KsriMediaCleaner: {
        checkAllFilesAccess: () => Promise.resolve({ granted: true, supported: true }),
        checkPhotoAccess: () => Promise.resolve({ state: 'granted' }),
        listBiggest: () => Promise.resolve({ items: [
          { id: 101, kind: 'image', name: 'photo.jpg', size: 3000, path: 'Documents/Ksri/' },
        ] }),
        moveToDeleteFolder: ({ items }) => {
          storageCalls.push(['moveToDeleteFolder', items]);
          return Promise.resolve({ moved: [101], movedItems: [{ id: 101, kind: 'image' }],
            failed: [], cancelled: false, mode: 'automatic' });
        },
        openAllFilesAccessSettings: () => Promise.resolve({ opened: true }),
      },
    },
    isNativePlatform: () => true,
    registerPlugin: (name) => ctx.Capacitor.Plugins[name],
  };
  // Isolate the chat list so row order is deterministic; restored after.
  const storageSavedChats = ctx.state.chats;
  ctx.state.chats = [{ id: 'storage-dm', name: 'Storage Friend', color: '#000',
    real: true, isGroup: false, otherUid: 'uStorage', unread: 0, messages: [
      { id: 'sm1', type: 'image', dataUrl: storageB64, from: 'other', time: Date.now() },
      { id: 'sm2', type: 'file', fileName: 'big.zip', fileSize: 9000000, fileKind: 'zip',
        p2pTransferId: 't1', from: 'other', time: Date.now() },
    ] }];
  const storageDeleteForMe = [];
  ctx.KsriFirebase.deleteMessageForMe = (chatId, msgId) => {
    storageDeleteForMe.push([chatId, msgId]); return Promise.resolve();
  };
  ctx.openStorageManager();
  await sleep(20);
  let storageHtml = els['storage-screen'].innerHTML || '';
  check('storage: list renders biggest-first with scope + this-phone wording',
    storageHtml.indexOf('Chat storage') !== -1 &&
    storageHtml.indexOf('Storage Friend') !== -1 &&
    storageHtml.indexOf('only this phone') !== -1 &&
    storageHtml.indexOf('storageOpenChatIdx(') !== -1);
  const storageRowIdx = (storageHtml.match(/storageOpenChatIdx\((\d+)\)/) || [])[1];
  ctx.storageOpenChatIdx(Number(storageRowIdx));
  storageHtml = els['storage-screen'].innerHTML || '';
  check('storage: drill-down rows show copies + clear tags + handlers',
    storageHtml.indexOf('storageToggleItem(') !== -1 &&
    storageHtml.indexOf('Move to Pictures/KsriDelete') !== -1 &&
    storageHtml.indexOf('Delete for me') !== -1);
  ctx.storageSetTab('photos');
  ctx.storageSelectType();
  ctx.storageSetTab('all');
  ctx.storageSelectShown();
  storageHtml = els['storage-screen'].innerHTML || '';
  check('storage: selection footer shows running total',
    storageHtml.indexOf('Clear 2 selected') !== -1);
  ctx.storageShowClearPlan();
  storageHtml = els['storage-screen'].innerHTML || '';
  check('storage: confirm separates move vs delete-for-me, others keep copies',
    storageHtml.indexOf('Move saved files to Pictures/KsriDelete') !== -1 &&
    storageHtml.indexOf('Remove messages for me') !== -1 &&
    storageHtml.indexOf('Other people keep their copies') !== -1 &&
    storageHtml.indexOf('storageExecuteMove()') !== -1 &&
    storageHtml.indexOf('storageExecuteRemove()') !== -1);
  ctx.storageExecuteMove();
  await sleep(30);
  storageHtml = els['storage-screen'].innerHTML || '';
  check('storage: move uses media-cleaner for gallery file + rename for ZIP',
    storageCalls.some((c) => c[0] === 'moveToDeleteFolder') &&
    storageCalls.some((c) => c[0] === 'rename') &&
    storageHtml.indexOf('Move finished') !== -1);
  // Older-history scan is bounded and labelled.
  ctx._mediaPage = { docs: [{ _id: 'sm-old', type: 'image', dataUrl: storageB64,
    senderId: 'uStorage', createdAt: { toMillis: () => 5 } }],
    hasMore: false, nextBefore: null, scanned: 42 };
  ctx.storageBackToList();
  ctx.storageOpenChatIdx(Number(storageRowIdx));
  ctx.storageSetTab('photos');
  ctx.storageScanOlder();
  await sleep(20);
  storageHtml = els['storage-screen'].innerHTML || '';
  check('storage: older scan bounded + scanned count shown',
    calls.some((c) => c[0] === 'loadChatMedia' && c[1] === 'storage-dm') &&
    storageHtml.indexOf('Scanned 42 older messages') !== -1);
  ctx.storageSelectShown();
  ctx.storageShowClearPlan();
  ctx.storageExecuteRemove();
  await sleep(20);
  check('storage: delete-for-me removes locally + syncs, result honest',
    storageDeleteForMe.some((c) => c[0] === 'storage-dm' && c[1] === 'sm1') &&
    ctx.state.chats[0].messages.length === 0 &&
    (els['storage-screen'].innerHTML || '').indexOf('Removed for you') !== -1);
  ctx.handleBackButton();
  check('storage: back steps to list, then closes',
    ctx.storageManagerIsOpen() === true);
  ctx.handleBackButton();
  check('storage: back from list closes screen',
    ctx.storageManagerIsOpen() === false);
  ctx.state.chats = storageSavedChats;
}

  // ---- Shared group lists & events ----
  ctx.state.chats.push({
    id: 'gl-group', name: 'GL Family', color: '#000', real: true, isGroup: true,
    participants: ['u1', 'u2'], admins: ['u1'], ownerUid: 'u1',
    onlyAdminsCanMessage: false, unread: 0, messages: []
  });
  ctx.currentChatId = 'gl-group';
  const glCallsBefore = calls.length;
  // Creator posts a list: summary text + groupList field via sendChatMessage.
  ctx.openGroupListCreator();
  check('group list creator modal renders',
    (els['modal-card'].innerHTML || '').indexOf('New shared list') !== -1);
  ctx.document.getElementById('gl-new-title').value = 'Shopping';
  ctx.document.getElementById('gl-new-items').value = 'Milk\nEggs';
  ctx.saveGroupList();
  await sleep(10);
  const glSend = calls.slice(glCallsBefore).find((c) => c[0] === 'sendChatMessage' && c[3] === 'groupList');
  check('group list posted with summary text + items',
    !!glSend && /Shopping — shared list \(2 items\)/.test(glSend[2]) &&
    Object.keys(glSend[7].groupList.items).length === 2);
  // Listener echo: card renders in the stream with tick handlers.
  const glData = glSend[7].groupList;
  const glItemId = Object.keys(glData.items)[0];
  ctx.getChat('gl-group').messages = [{
    id: 'gl-m1', type: 'groupList', from: 'me', senderId: 'u1',
    text: glSend[2], time: Date.now(), ticks: 1, reactions: {}, groupList: glData
  }];
  ctx.renderMessages();
  check('group list card renders with tick handler',
    (els['messages'].innerHTML || '').indexOf("groupListToggleItem('gl-m1','" + glItemId + "')") !== -1);
  // Ticking writes a per-item dotted patch, not the whole list.
  ctx.groupListToggleItem('gl-m1', glItemId);
  await sleep(10);
  const glTick = calls.find((c) => c[0] === 'updateMessageFields' && c[2] === 'gl-m1');
  check('tick writes dotted per-item patch with who/when',
    !!glTick && glTick[3]['groupList.items.' + glItemId].done === true &&
    !!glTick[3]['groupList.items.' + glItemId].doneByName &&
    glTick[3]['groupList.items.' + glItemId].doneAt > 0 &&
    !('groupList' in glTick[3]));
  // Event: create + RSVP.
  ctx.openGroupEventCreator();
  ctx.document.getElementById('ge-new-title').value = 'Family dinner';
  const glWhen = new Date(Date.now() + 86400000);
  const glPad = (n) => ('0' + n).slice(-2);
  ctx.document.getElementById('ge-new-when').value = glWhen.getFullYear() + '-' + glPad(glWhen.getMonth() + 1) + '-' +
    glPad(glWhen.getDate()) + 'T19:00';
  ctx.document.getElementById('ge-new-place').value = 'Home';
  ctx.document.getElementById('ge-new-note').value = '';
  ctx.document.getElementById('ge-new-lead').value = '-1';
  ctx.saveGroupEvent();
  await sleep(10);
  const geSend = calls.find((c) => c[0] === 'sendChatMessage' && c[3] === 'groupEvent');
  check('group event posted with summary text',
    !!geSend && /Family dinner/.test(geSend[2]) && geSend[7].groupEvent.place === 'Home');
  ctx.getChat('gl-group').messages.push({
    id: 'ge-m1', type: 'groupEvent', from: 'Friend', senderId: 'u2',
    text: geSend[2], time: Date.now(), ticks: 1, reactions: {},
    groupEvent: geSend[7].groupEvent
  });
  ctx.renderMessages();
  check('group event card renders RSVP handlers',
    (els['messages'].innerHTML || '').indexOf("groupEventRsvp('ge-m1','yes')") !== -1);
  ctx.groupEventRsvp('ge-m1', 'yes');
  await sleep(10);
  const geRsvp = calls.find((c) => c[0] === 'updateMessageFields' && c[2] === 'ge-m1');
  const geRsvpKey = geRsvp && Object.keys(geRsvp[3]).find((k) => k.indexOf('groupEvent.rsvps.') === 0);
  check('RSVP writes per-uid dotted patch',
    !!geRsvpKey && geRsvp[3][geRsvpKey].status === 'yes');
  // Overview lists both and offers jump-to-message.
  ctx.openGroupListsOverview('gl-group');
  const glOverview = els['modal-card'].innerHTML || '';
  check('overview shows list + event with jump handlers',
    glOverview.indexOf('Shopping') !== -1 && glOverview.indexOf('Family dinner') !== -1 &&
    glOverview.indexOf("jumpToMessage('gl-group','gl-m1')") !== -1);
  // Only-admins: member cannot create, but the card still ticks.
  const glChat = ctx.getChat('gl-group');
  const glOtherUid = ctx.myUid() === 'u2' ? 'u1' : 'u2';
  glChat.onlyAdminsCanMessage = true;
  glChat.participants = [ctx.myUid(), glOtherUid];
  glChat.admins = [glOtherUid]; glChat.ownerUid = glOtherUid; glChat.admin = glOtherUid;
  check('only-admins member blocked from creating (send guard)',
    ctx.KsriGroupLists.permissions(glChat, null).canCreate === false &&
    ctx.KsriGroupLists.permissions(glChat, glChat.messages[0]).canParticipate === true);
  glChat.onlyAdminsCanMessage = false;
  glChat.admins = [ctx.myUid()]; glChat.ownerUid = ctx.myUid(); glChat.admin = ctx.myUid();

// ---- Automatic backup ----
{
  const store2 = {};
  ctx.localStorage = { getItem: k => (k in store2 ? store2[k] : null),
    setItem: (k, v) => { store2[k] = String(v); }, removeItem: k => { delete store2[k]; } };
  const abFiles = new Map(); const abNotifs = [];
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: {
    Filesystem: {
      writeFile: o => { abFiles.set(o.path, o.data); return Promise.resolve({ uri: 'file:///' + o.path }); },
      stat: o => abFiles.has(o.path)
        ? Promise.resolve({ size: Buffer.byteLength(abFiles.get(o.path)) })
        : Promise.reject(new Error('nf')),
      rename: o => { abFiles.set(o.to, abFiles.get(o.from)); abFiles.delete(o.from); return Promise.resolve(); },
      readdir: () => Promise.resolve({ files: [...abFiles.keys()].map(p => ({ name: p.slice(5) })) }),
      deleteFile: o => { abFiles.delete(o.path); return Promise.resolve(); } },
    LocalNotifications: { checkPermissions: () => Promise.resolve({ display: 'granted' }),
      requestPermissions: () => Promise.resolve({ display: 'granted' }),
      schedule: o => { abNotifs.push(o.notifications[0]); return Promise.resolve(); },
      cancel: () => Promise.resolve() } } };
  const AB = ctx.KsriAutoBackup;
  check('auto-backup off by default', AB.loadSettings().on === false);
  ctx.openBackup();
  check('auto-backup card in backup screen',
    ctx.document.getElementById('modal-card').innerHTML.includes('Automatic backup: off'));
  AB.saveSettings(AB.normalizeSettings({ on: true, passwordMode: 'none', keep: 2, anchorAt: 1 }));
  const r1 = await AB.runAutoBackup('manual');
  check('auto-backup manual run writes Documents/Ksri file',
    r1.ok && abFiles.has('Ksri/' + r1.fileName) && !ctx.backupBusy);
  check('auto-backup reminder armed (760001)',
    abNotifs.some(n => n.id === 760001 && n.extra.kind === 'auto-backup'));
}


// ---- Status upgrades / expenses / widget / scanner / data saver ----
{
  const friendUid = ctx.myUid() === 'u1' ? 'u2' : 'u1';
  let dmChat = ctx.state.chats.find((c) => c.real && !c.isGroup && c.otherUid === friendUid);
  if (!dmChat) {
    dmChat = { id: 'dm-five-feature', name: 'Friend', color: '#29B6F6', real: true,
      isGroup: false, otherUid: friendUid, participants: [ctx.myUid(), friendUid],
      messages: [], unread: 0, wallpaper: 'default', disappearing: 'off' };
    ctx.state.chats.unshift(dmChat);
  }
  check('five-feature harness: DM chat present', !!dmChat);

  // Text status to close friends: composer renders swatches + the
  // audience note, posting snapshots visibleTo + style.
  ctx.state.settings.closeFriends = [friendUid];
  ctx.state.settings.statusVisibility = 'Close friends';
  ctx.openStatusComposer();
  const composerHtml = els['modal-card'].innerHTML || '';
  check('status composer shows bg/font pickers + audience',
    composerHtml.indexOf("setStatusBg('sunset')") !== -1 &&
    composerHtml.indexOf("setStatusFont('serif')") !== -1 &&
    composerHtml.indexOf('close friend') !== -1);
  els['status-text'].value = 'Hello close friends';
  els['status-photo'].files = [];
  const postBefore = calls.filter((c) => c[0] === 'postStatus').length;
  ctx.saveMyStatus();
  await sleep(10);
  const post = calls.filter((c) => c[0] === 'postStatus')[postBefore];
  check('close-friends text status posts audience + style',
    !!post && post[3] && post[3].visibility === 'Close friends' &&
    JSON.stringify(post[3].visibleTo) === JSON.stringify([friendUid]) &&
    post[3].style && post[3].style.kind === 'text');
  ctx.state.settings.statusVisibility = 'Everyone';

  // Viewing a peer text status records the view (receipts on) and
  // renders the styled background; receipts off records nothing.
  ctx.state.settings.readReceipts = true;
  ctx.state.statuses.unshift({ id: 'st-peer', userId: friendUid, user: 'Friend', color: '#29B6F6',
    text: 'Styled hello', image: null, statusKind: 'text', bg: 'sunset', font: 'serif',
    visibility: 'Close friends', visibleTo: [ctx.myUid()],
    time: Date.now(), viewed: false, mine: false, real: true });
  ctx.viewStatus('st-peer');
  check('peer text status renders styled + records view',
    (els['status-viewer'].innerHTML || '').indexOf('status-text-full') !== -1 &&
    calls.some((c) => c[0] === 'recordStatusView' && c[1] === 'st-peer'));
  ctx.state.settings.readReceipts = false;
  ctx.state.statuses.unshift({ id: 'st-peer2', userId: friendUid, user: 'Friend', color: '#29B6F6',
    text: 'Quiet hello', image: null, statusKind: 'text', bg: 'teal', font: 'classic',
    time: Date.now(), viewed: false, mine: false, real: true });
  ctx.viewStatus('st-peer2');
  check('receipts off: view not recorded + note shown',
    !calls.some((c) => c[0] === 'recordStatusView' && c[1] === 'st-peer2') &&
    (els['status-viewer'].innerHTML || '').indexOf('will not be recorded') !== -1);
  ctx.state.settings.readReceipts = true;
  ctx.closeStatusViewer();

  // Own status: seen-by list listens live and unsubscribes on close.
  ctx.state.statuses.unshift({ id: 'st-mine2', userId: ctx.myUid(), user: 'You', color: '#BC6C4A',
    text: 'Mine', image: null, statusKind: 'text', bg: 'ocean', font: 'rounded',
    visibility: 'Everyone', visibleTo: [],
    time: Date.now(), viewed: false, mine: true, real: true });
  ctx.viewStatus('st-mine2');
  check('own status starts seen-by listener',
    calls.some((c) => c[0] === 'listenToStatusViews' && c[1] === 'st-mine2'));
  ctx._statusViewsCb([{ uid: friendUid, name: 'Friend', at: Date.now() }]);
  check('seen-by list renders viewer + time',
    (els['status-viewers'].innerHTML || '').indexOf('Seen by 1') !== -1 &&
    (els['status-viewers'].innerHTML || '').indexOf('Friend') !== -1);
  ctx.closeStatusViewer();
  check('seen-by listener stops on close',
    calls.some((c) => c[0] === 'statusViewsUnsub' && c[1] === 'st-mine2'));
  ctx.state.statuses = ctx.state.statuses.filter((s) => ['st-peer', 'st-peer2', 'st-mine2'].indexOf(s.id) === -1);

  // Expense split: overview, card render, dotted-path add.
  const EX = ctx.KsriExpenses;
  const me = { uid: ctx.myUid(), name: 'Me' };
  let er = EX.createExpenseSplit({ title: 'Home expenses', currency: 'INR', actor: me, now: Date.now() });
  er = EX.addExpense(er.data, { amountPaise: 30000, paidBy: me,
    participants: [me, { uid: friendUid, name: 'Friend' }], note: 'Groceries',
    category: 'Home', date: '2026-12-19', actor: me, now: Date.now() });
  const glChat = ctx.getChat('gl-group');
  glChat.messages.push({ id: 'ex-m1', type: 'expenseSplit', from: 'me', senderId: ctx.myUid(),
    text: EX.expenseSummaryText(er.data), time: Date.now(), ticks: 1, reactions: {},
    expenseSplit: er.data });
  ctx.openExpenseSplits('gl-group');
  check('expense overview lists splitter + creator',
    (els['modal-card'].innerHTML || '').indexOf('Home expenses') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf("openExpenseSplitCreator('gl-group')") !== -1);
  ctx.currentChatId = 'gl-group';
  ctx.renderMessages();
  check('expense card renders in chat with open handler',
    (els['messages'].innerHTML || '').indexOf("openExpenseSplit('gl-group','ex-m1')") !== -1);
  ctx.openExpenseSplit('gl-group', 'ex-m1');
  check('expense detail shows balances + settle-up',
    (els['modal-card'].innerHTML || '').indexOf('Balances') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('₹150') !== -1);
  ctx.closeModal();

  // Data saver: photo placeholder until tapped, then the photo shows.
  ctx.state.settings.autoDownload = { photos: 'never', videos: 'always', files: 'always', voice: 'always' };
  dmChat.messages.push({ id: 'ds-m1', type: 'image', from: 'Friend', senderId: friendUid,
    text: '', time: Date.now(), ticks: 2, reactions: {},
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' });
  ctx.currentChatId = dmChat.id;
  ctx.renderMessages();
  check('data saver placeholders incoming photo with tap handler',
    (els['messages'].innerHTML || '').indexOf('ds-placeholder') !== -1 &&
    (els['messages'].innerHTML || '').indexOf("revealMediaDownload('" + dmChat.id + "','ds-m1')") !== -1);
  ctx.revealMediaDownload(dmChat.id, 'ds-m1');
  check('tapping placeholder reveals the photo',
    (els['messages'].innerHTML || '').indexOf('class="attached"') !== -1);
  ctx.state.settings.autoDownload = { photos: 'always', videos: 'always', files: 'always', voice: 'always' };
  dmChat.messages = dmChat.messages.filter((m) => m.id !== 'ds-m1');

  // Per-chat theme: wallpaper + bubble persist, reset restores.
  ctx.setWallpaper(dmChat.id, 'forest');
  check('wallpaper choice persists on chat theme',
    dmChat.theme && dmChat.theme.wallpaperId === 'forest' && dmChat.wallpaper === 'forest');
  ctx.setChatBubble(dmChat.id, 'sage');
  check('bubble theme persists + picker re-renders swatches',
    dmChat.theme.bubbleId === 'sage' &&
    (els['modal-card'].innerHTML || '').indexOf('bubble-swatch') !== -1);
  ctx.resetChatTheme(dmChat.id);
  check('theme reset restores defaults', dmChat.theme === null && dmChat.wallpaper === 'default');
  ctx.closeModal();

  // Widget: sync payload + deep-link actions (setup + chat).
  let widgetPayload = null;
  ctx.Capacitor = ctx.Capacitor || { Plugins: {} };
  ctx.Capacitor.Plugins = ctx.Capacitor.Plugins || {};
  ctx.Capacitor.Plugins.KsriWidget = {
    setWidgetData: (d) => { widgetPayload = d; return Promise.resolve({ saved: true }); },
    consumePendingWidgetAction: () => Promise.resolve({ id: null, action: null, chatId: null }),
    addListener: () => Promise.resolve()
  };
  ctx.state.settings.widgetContacts = [dmChat.id];
  ctx.syncWidgetData();
  check('widget sync sends word/streak/contacts',
    !!widgetPayload && typeof widgetPayload.word === 'string' &&
    typeof widgetPayload.streak === 'number' &&
    widgetPayload.contacts.length === 1 && widgetPayload.contacts[0].chatId === dmChat.id);
  ctx.handleWidgetAction({ id: 'w-setup', action: 'setup', chatId: null });
  check('widget setup tap opens widget settings',
    (els['modal-card'].innerHTML || '').indexOf('saveWidgetSettings()') !== -1);
  ctx.closeModal();
  ctx.handleWidgetAction({ id: 'w-chat', action: 'chat', chatId: dmChat.id });
  check('widget contact tap opens that chat', ctx.currentChatId === dmChat.id);
  ctx.state.settings.widgetContacts = [];

  // Learn button + widget Learn tap: hub opens, dedupe, app lock.
  ctx.handleWidgetAction({ id: 'w-learn', action: 'learning', chatId: null });
  check('widget Learn tap opens the Learning hub',
    !els['learning-screen']._cls.has('hidden') &&
    (els['learning-screen'].innerHTML || '').indexOf('Advanced Phrases') !== -1);
  check('Learn pill button shows active while hub open',
    els['pill-learn']._cls.has('active'));
  ctx.closeLearningHub();
  check('closing hub clears Learn active state', !els['pill-learn']._cls.has('active'));
  ctx.handleWidgetAction({ id: 'w-learn', action: 'learning', chatId: null });
  check('duplicate widget Learn tap is deduped', els['learning-screen']._cls.has('hidden'));
  ctx.state.settings.appLockEnabled = true;
  ctx.state.settings.appLockPin = '1234';
  ctx.appLockUnlocked = false;
  ctx.handleWidgetAction({ id: 'w-learn-locked', action: 'learning', chatId: null });
  check('widget Learn tap never navigates behind app lock',
    els['learning-screen']._cls.has('hidden') && !!ctx.pendingWidgetAction);
  ctx.unlockAppLock();
  check('unlock replays the stashed Learn tap into the hub',
    !els['learning-screen']._cls.has('hidden'));
  ctx.closeLearningHub();
  ctx.state.settings.appLockEnabled = false;
  ctx.state.settings.appLockPin = null;
  ctx.appLockUnlocked = true;
  // Learn dot: truthful practice state.
  ctx.updateLearnBadge();
  const practiced = ctx.practiceEngine() &&
    ctx.practiceEngine().streakInfo(ctx.practiceEngine().loadState()).practicedToday;
  check('Learn dot matches practiced-today state',
    els['nav-learn']._cls.has('hidden') === !!practiced);

  // Scanner glue: small PDF sends inline as a file message.
  const sendBefore = calls.filter((c) => c[0] === 'sendChatMessage').length;
  ctx.sendScannedPdf(dmChat, { fileName: 'ksri-scan.pdf', sizeBytes: 1234, pageCount: 2,
    dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=', bytes: new Uint8Array([37, 80, 68, 70]) });
  await sleep(10);
  const scanSend = calls.filter((c) => c[0] === 'sendChatMessage')[sendBefore];
  check('scanned PDF sends inline with page count caption',
    !!scanSend && scanSend[3] === 'file' && /2 pages/.test(scanSend[2]));
}

  // ===== USERNAME-HANDLES checks =====
  ctx._usernames = {
    friend_handle: { uid: 'u2', createdAtMs: Date.now() - 40 * 86400000 },
    third_handle: { uid: 'u3', createdAtMs: Date.now() - 40 * 86400000 },
  };
  ctx._myUsername = '';
  ctx.KsriFirebase.user = { uid: 'u1', phoneNumber: '+919999999999', email: null };
  ctx.state.user.uid = 'u1';
  ctx.state.user.username = '';
  ctx.renderSettings();
  check('username: settings row offers claim',
    (els['settings-list'].innerHTML || '').indexOf('openUsernameSettings()') !== -1 &&
    (els['settings-list'].innerHTML || '').indexOf('Claim a unique @username') !== -1);
  ctx.openUsernameSettings();
  await sleep(10);
  check('username: claim form renders with honesty copy',
    (els['modal-card'].innerHTML || '').indexOf('usernameSubmitClaim()') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('not a verified badge') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('Signing out does not release') !== -1);
  ctx.document.getElementById('username-input').value = 'admin';
  ctx.usernameInputChanged();
  check('username: reserved name refused inline',
    (els['username-availability-wrap'].innerHTML || '').indexOf('reserved') !== -1);
  ctx.document.getElementById('username-input').value = '@Harness_User';
  await ctx.usernameSubmitClaim();
  await sleep(10);
  check('username: claim succeeds and confirms from server state',
    ctx._usernames.harness_user && ctx._usernames.harness_user.uid === 'u1' &&
    ctx.state.user.username === 'harness_user' &&
    (els['modal-card'].innerHTML || '').indexOf('Your username is <b>@harness_user</b>') !== -1);
  ctx.renderSettings();
  check('username: settings row shows @handle after claim',
    (els['settings-list'].innerHTML || '').indexOf('@harness_user') !== -1);
  ctx.document.getElementById('username-input').value = 'friend_handle';
  await ctx.usernameSubmitClaim();
  check('username: change inside 30-day cooldown refused, old kept',
    ctx.state.user.username === 'harness_user' &&
    !!ctx._usernames.harness_user &&
    (els['username-availability-wrap'].innerHTML || '').indexOf('30 days') !== -1);
  // Find people by exact @username through the real New chat flow.
  ctx.openRealNewChat();
  check('username: find-people copy mentions @username',
    (els['modal-card'].innerHTML || '').indexOf('@username, phone or email') !== -1);
  ctx.document.getElementById('real-search-input').value = '@friend_handle';
  ctx.searchRealUser();
  await sleep(10);
  check('username: exact search hit renders result handler',
    (els['real-search-results'].innerHTML || '').indexOf('Friend') !== -1 &&
    (els['real-search-results'].innerHTML || '').indexOf('@friend_handle') !== -1 &&
    (els['real-search-results'].innerHTML || '').indexOf('usernameOpenResult()') !== -1);
  ctx.usernameOpenResult();
  await sleep(10);
  check('username: result tap opens the DM', ctx.currentChatId === 'dm_u1_u2');
  ctx.openRealNewChat();
  ctx.document.getElementById('real-search-input').value = '@nobody_here';
  ctx.searchRealUser();
  await sleep(10);
  check('username: exact search miss is honest',
    (els['real-search-results'].innerHTML || '').indexOf('No Ksri user found for <b>@nobody_here</b>') !== -1);
  // Block respect: blocked person's handle offers unblock, never chat.
  ctx.state.blockedUsers = (ctx.state.blockedUsers || []).concat([{ uid: 'u3', name: 'Third' }]);
  ctx.document.getElementById('real-search-input').value = '@third_handle';
  ctx.searchRealUser();
  await sleep(10);
  check('username: blocked result offers unblock only',
    (els['real-search-results'].innerHTML || '').indexOf('You blocked Third') !== -1 &&
    (els['real-search-results'].innerHTML || '').indexOf('usernameUnblockAndChat()') !== -1 &&
    (els['real-search-results'].innerHTML || '').indexOf('usernameOpenResult()') === -1);
  ctx.state.blockedUsers = ctx.state.blockedUsers.filter((b) => b.uid !== 'u3');
  // Rules not published yet: honest degradation, nothing half-claimed.
  ctx._usernameRulesDenied = true;
  ctx.openUsernameSettings();
  await sleep(10);
  check('username: pre-publish rules degrade honestly',
    (els['modal-card'].innerHTML || '').indexOf('not available yet') !== -1 &&
    (els['modal-card'].innerHTML || '').indexOf('Your username is') === -1);
  ctx.openRealNewChat();
  ctx.document.getElementById('real-search-input').value = '@friend_handle';
  ctx.searchRealUser();
  await sleep(10);
  check('username: pre-publish search says needs rules',
    (els['real-search-results'].innerHTML || '').indexOf('not available yet') !== -1);
  ctx._usernameRulesDenied = false;
  ctx.closeModal();
  // ===== USERNAME-HANDLES checks END =====

  // Boot reconciliation: stale globals from a WebView reload are
  // cleared on enterApp, not resurrected.
  ctx.startRealCall(stuckDm, 'voice');
  await sleep(20);
  ctx.realCall.pc.connectionState = 'closed';
  els['call-screen']._cls.add('hidden');
  ctx.enterApp();
  await sleep(20);
  check('boot reconciliation clears stale call state', ctx.realCall === null && ctx.callSetupReservation === null);


  /* ==== MODULE11-BATCH5 (2026-12-19): Learning Module 11 render + progress ==== */
  ctx.openLearningHub();
  hubHtml = els['learning-screen'].innerHTML || '';
  check('module11: hub lists Module 11 — Advanced Writing after Module 10',
    hubHtml.indexOf('Module 10 — Daily Conversation') !== -1 &&
    hubHtml.indexOf('Module 10 — Daily Conversation') < hubHtml.indexOf('Module 11 — Advanced Writing'));
  check('module11: course total is 100 lessons', ctx.learningTotalLessons() === 100);
  ctx.showLearningStage('c1-advanced-writing');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('module11: stage lists writing lessons at 0 of 10',
    hubHtml.indexOf('Professional Email Structure') !== -1 &&
    hubHtml.indexOf('CV &amp; Cover Letter') !== -1 &&
    hubHtml.indexOf('Editing Your Own Writing') !== -1 &&
    hubHtml.indexOf('0 of 10 complete') !== -1);
  ctx.showLearningLesson('c1-advanced-writing', 'c1-write-complaints');
  hubHtml = els['learning-screen'].innerHTML || '';
  check('module11: lesson renders items + dialogue + Listen + practice + Mark complete',
    hubHtml.indexOf('I would appreciate a full refund') !== -1 &&
    hubHtml.indexOf('Listen') !== -1 &&
    hubHtml.indexOf('Speaking practice') !== -1 &&
    hubHtml.indexOf('Mark complete') !== -1);
  const m11DoneBefore = ctx.learningProgressCount();
  const m11ProgressBefore = JSON.parse(ctx.localStorage.getItem('ksri_learning_progress') || '{}');
  ctx.toggleLearningLessonDone('c1-advanced-writing', 'c1-write-complaints');
  const m11ProgressAfter = JSON.parse(ctx.localStorage.getItem('ksri_learning_progress') || '{}');
  check('module11: marking complete persists under ksri_learning_progress, prior progress kept',
    ctx.learningProgressCount() === m11DoneBefore + 1 &&
    !!m11ProgressAfter['c1-write-complaints'] &&
    Object.keys(m11ProgressBefore).every((k) => !!m11ProgressAfter[k]));
  ctx.toggleLearningLessonDone('c1-advanced-writing', 'c1-write-complaints');
  ctx.closeLearningHub();
  /* ==== END MODULE11-BATCH5 ==== */

  /* ==== MESSAGE REMINDERS + SMART FOLDERS (www/reminders.js) ==== */
  {
    const MR = ctx.KsriReminders;
    check('reminders: module loaded with 770000 id band', !!MR && MR.ID_BASE === 770000);
    const savedChats = ctx.state.chats;
    const savedFolder = ctx.state.folder;
    const savedUnlocked = ctx.state.unlocked;
    const savedArchived = ctx.state.showArchived;
    const savedRealMode = ctx.realMode;
    const savedReminders = ctx.state.reminders;
    const savedCap = ctx.Capacitor;
    const savedLockOn = ctx.state.settings.appLockEnabled;
    const savedLockPin = ctx.state.settings.appLockPin;
    ctx.localStorage.removeItem('ksri_message_reminders_v1');
    const mkMsg = (id, from, text) => ({ id, from, text, time: Date.now() - 60000, type: 'text', ticks: 2, starred: false, reactions: {}, deleted: false });
    const mkChat = (id, name, extra) => Object.assign({
      id, name, color: '#123456', folder: 'personal', pinned: false, muted: false,
      archived: false, locked: false, online: false, unread: 0, markedUnread: false,
      draft: '', isGroup: false, messages: [mkMsg(id + '-m1', name, 'hello from ' + name)]
    }, extra || {});
    const cPersonal = mkChat('mr-personal', 'Asha', { unread: 2 });
    const cWork = mkChat('mr-work', 'Boss', { folder: 'work' });
    const cGroup = mkChat('mr-group', 'Family', { folder: 'groups', isGroup: true, unread: 1 });
    const cArch = mkChat('mr-arch', 'Old Friend', { archived: true, unread: 5 });
    const cLocked = mkChat('mr-locked', 'Secret', { locked: true, unread: 3 });
    ctx.state.chats = [cPersonal, cWork, cGroup, cArch, cLocked];
    ctx.state.unlocked = false;
    ctx.state.showArchived = false;
    ctx.realMode = false;
    els['global-search-input'].value = '';

    // Counts: archived never counts, locked does not count while hidden.
    const counts = MR.folderCounts(ctx.state.chats, { realMode: false, unlocked: false });
    check('folders: counts exclude archived + hidden locked',
      counts.all === 3 && counts.unread === 2 && counts.personal === 1 && counts.work === 1 && counts.groups === 1);
    const countsUnlocked = MR.folderCounts(ctx.state.chats, { realMode: false, unlocked: true });
    check('folders: unlocked locked chats count again', countsUnlocked.all === 4 && countsUnlocked.unread === 3);
    check('folders: archived unread does not resurrect into Unread',
      MR.filterFolderChats(ctx.state.chats, 'unread', {}).every((c) => c.id !== 'mr-arch'));

    // Rendered list follows the folder; archived stays below, unfiltered.
    ctx.switchTab('chats'); /* hidden Chats tab is badge-only now */
    ctx.setFolder('unread');
    let listHtml = els['chat-list'].innerHTML;
    check('folders: Unread list shows unread chats only',
      listHtml.indexOf('Asha') !== -1 && listHtml.indexOf('Family') !== -1 &&
      listHtml.indexOf('Boss') === -1 && listHtml.indexOf('Old Friend') === -1 && listHtml.indexOf('Secret') === -1);
    check('folders: archived row still separate', els['archived-row'].innerHTML.indexOf('Archived (1)') !== -1);
    check('folders: selection persists in saved state',
      JSON.parse(ctx.localStorage.getItem('ksri_v1')).folder === 'unread');
    ctx.setFolder('groups');
    check('folders: Groups list shows the group only',
      els['chat-list'].innerHTML.indexOf('Family') !== -1 && els['chat-list'].innerHTML.indexOf('Asha') === -1);
    // Search narrows within the folder, empty state names both.
    ctx.setFolder('work');
    els['global-search-input'].value = 'zzz-no-match';
    ctx.renderChats();
    check('folders: search empty state names folder + archived rule',
      els['chat-list'].innerHTML.indexOf('No chats match') !== -1 &&
      els['chat-list'].innerHTML.indexOf('in Work') !== -1 &&
      els['chat-list'].innerHTML.indexOf('Archived chats are below') !== -1);
    els['global-search-input'].value = '';
    ctx.setFolder('bogus-folder');
    check('folders: unknown saved folder falls back to All', ctx.state.folder === 'all');

    // Fake native notifications capturing schedule/cancel.
    const mrScheduled = [];
    const mrCancelled = [];
    let mrPerm = 'granted';
    const fakeMR = {
      checkPermissions: () => Promise.resolve({ display: mrPerm }),
      requestPermissions: () => Promise.resolve({ display: mrPerm }),
      schedule: (opts) => { (opts.notifications || []).forEach((n) => mrScheduled.push(n)); return Promise.resolve(); },
      cancel: (opts) => { (opts.notifications || []).forEach((n) => mrCancelled.push(n.id)); return Promise.resolve(); },
      addListener: () => Promise.resolve()
    };
    ctx.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: fakeMR } };

    // Long-press menu + picker render the real handlers.
    ctx.openChat('mr-personal');
    ctx.openMessageMenu('mr-personal-m1');
    check('reminders: message menu offers Remind me',
      els['modal-card'].innerHTML.indexOf("remindMessage('mr-personal-m1')") !== -1 &&
      els['modal-card'].innerHTML.indexOf('Remind me about this') !== -1);
    ctx.remindMessage('mr-personal-m1');
    const pickerHtml = els['modal-card'].innerHTML;
    check('reminders: picker renders 1h / tomorrow 9am / custom handlers',
      pickerHtml.indexOf("setMessageReminderChoice('hour')") !== -1 &&
      pickerHtml.indexOf("setMessageReminderChoice('tomorrow')") !== -1 &&
      pickerHtml.indexOf('Tomorrow morning (9:00 AM)') !== -1 &&
      pickerHtml.indexOf('id="msg-rem-custom"') !== -1 &&
      pickerHtml.indexOf('setMessageReminderCustom()') !== -1 &&
      pickerHtml.indexOf('force-stopped') !== -1);

    const beforeHour = Date.now();
    await ctx.setMessageReminderChoice('hour');
    let entry = MR.forMessage('mr-personal', 'mr-personal-m1');
    check('reminders: 1-hour reminder stored + scheduled in 770000 band',
      !!entry && entry.native === true && entry.notifId >= 770000 && entry.notifId < 779000 &&
      Math.abs(entry.at - (beforeHour + 3600000)) < 10000 &&
      mrScheduled.length === 1 && mrScheduled[0].id === entry.notifId &&
      mrScheduled[0].extra.kind === 'message-reminder' &&
      mrScheduled[0].body.indexOf('hello from Asha') !== -1);
    check('reminders: entry persists in localStorage store',
      (ctx.localStorage.getItem('ksri_message_reminders_v1') || '').indexOf('mr-personal-m1') !== -1);
    const firstNotifId = entry.notifId;

    // Re-setting replaces (same id, still one entry): tomorrow 9:00 AM.
    ctx.remindMessage('mr-personal-m1');
    check('reminders: picker shows the existing reminder + cancel handler',
      els['modal-card'].innerHTML.indexOf('Reminder set for') !== -1 &&
      els['modal-card'].innerHTML.indexOf('cancelMessageReminder(') !== -1);
    await ctx.setMessageReminderChoice('tomorrow');
    entry = MR.forMessage('mr-personal', 'mr-personal-m1');
    const tomorrow9 = new Date(entry.at);
    check('reminders: tomorrow morning is next day 9:00, replacing not stacking',
      MR.count() === 1 && entry.notifId === firstNotifId &&
      tomorrow9.getHours() === 9 && tomorrow9.getMinutes() === 0 && entry.at > Date.now());

    // Custom time, then a past custom time is refused without changes.
    ctx.remindMessage('mr-personal-m1');
    const custom = new Date(Date.now() + 2 * 3600000);
    const pad = (n) => ('0' + n).slice(-2);
    ctx.document.getElementById('msg-rem-custom').value = custom.getFullYear() + '-' + pad(custom.getMonth() + 1) + '-' +
      pad(custom.getDate()) + 'T' + pad(custom.getHours()) + ':' + pad(custom.getMinutes());
    await ctx.setMessageReminderCustom();
    entry = MR.forMessage('mr-personal', 'mr-personal-m1');
    check('reminders: custom date/time stored', Math.abs(entry.at - custom.getTime()) < 60000);
    ctx.remindMessage('mr-personal-m1');
    ctx.document.getElementById('msg-rem-custom').value = '2020-01-01T09:00';
    await ctx.setMessageReminderCustom();
    check('reminders: past custom time refused, entry unchanged',
      Math.abs(MR.forMessage('mr-personal', 'mr-personal-m1').at - custom.getTime()) < 60000 &&
      els['toast'].textContent.indexOf('already passed') !== -1);
    ctx.closeModal();

    // List renders Open/Cancel handlers; reschedule-on-boot re-schedules.
    ctx.openMessageReminders();
    check('reminders: list renders preview + Open/Cancel handlers',
      els['modal-card'].innerHTML.indexOf('hello from Asha') !== -1 &&
      els['modal-card'].innerHTML.indexOf('openMessageReminderById(') !== -1 &&
      els['modal-card'].innerHTML.indexOf('cancelMessageReminder(') !== -1);
    ctx.closeModal();
    mrScheduled.length = 0;
    await MR.rescheduleAll();
    check('reminders: reschedule on boot re-schedules pending reminder',
      mrScheduled.length === 1 && mrScheduled[0].id === firstNotifId);

    // Permission denied: stored, in-app fallback fires once when due.
    mrPerm = 'denied';
    const denied = await MR.setForMessage(cWork, cWork.messages[0], Date.now() + 3600000);
    check('reminders: permission denied stores in-app-only reminder',
      denied.ok && denied.native === false && !!MR.forMessage('mr-work', 'mr-work-m1'));
    mrPerm = 'granted';
    const storedList = JSON.parse(ctx.localStorage.getItem('ksri_message_reminders_v1'));
    storedList.forEach((e) => { if (e.chatId === 'mr-work') { e.at = Date.now() - 1000; e.fired = false; } });
    ctx.localStorage.setItem('ksri_message_reminders_v1', JSON.stringify(storedList));
    check('reminders: due in-app reminder fires once',
      MR.checkDue() === 1 && MR.checkDue() === 0 &&
      els['toast'].textContent.indexOf('Reminder') !== -1);

    // Tap routing: due reminder jumps to the message and is consumed.
    ctx.openChat('mr-work');
    await MR.openMessageReminder({ reminderId: '', chatId: 'mr-work', msgId: 'mr-work-m1' });
    await sleep(90);
    check('reminders: tap jumps to the chat/message and consumes the reminder',
      ctx.currentChatId === 'mr-work' && !MR.forMessage('mr-work', 'mr-work-m1'));

    // Deleted message: lands in chat with honest toast.
    await MR.setForMessage(cGroup, cGroup.messages[0], Date.now() + 3600000);
    const gStored = JSON.parse(ctx.localStorage.getItem('ksri_message_reminders_v1'));
    gStored.forEach((e) => { if (e.chatId === 'mr-group') e.at = Date.now() - 1000; });
    ctx.localStorage.setItem('ksri_message_reminders_v1', JSON.stringify(gStored));
    cGroup.messages[0].deleted = true;
    await MR.openMessageReminder({ chatId: 'mr-group', msgId: 'mr-group-m1' });
    check('reminders: deleted message lands in chat with honest toast',
      ctx.currentChatId === 'mr-group' &&
      els['toast'].textContent.indexOf('was deleted') !== -1 &&
      !MR.forMessage('mr-group', 'mr-group-m1'));
    cGroup.messages[0].deleted = false;

    // Chat gone: cleared with honest toast.
    await MR.setForMessage(mkChat('mr-gone', 'Gone'), mkMsg('mr-gone-m1', 'Gone', 'bye'), Date.now() + 3600000);
    await MR.openMessageReminder({ chatId: 'mr-gone', msgId: 'mr-gone-m1' });
    check('reminders: gone chat clears reminder with honest toast',
      els['toast'].textContent.indexOf('no longer on this phone') !== -1 &&
      !MR.forMessage('mr-gone', 'mr-gone-m1'));

    // App Lock: generic notification body, tap stashes, unlock replays.
    ctx.state.settings.appLockEnabled = true;
    ctx.state.settings.appLockPin = '1234';
    mrScheduled.length = 0;
    await MR.rescheduleAll();
    check('reminders: App Lock on hides sender/preview in notification',
      mrScheduled.length >= 1 &&
      mrScheduled.every((n) => n.body.indexOf('hello from Asha') === -1) &&
      mrScheduled.some((n) => n.body.indexOf('You have a message reminder') !== -1));
    ctx.openChat('mr-work');
    ctx.lockAppNow();
    const pStored = JSON.parse(ctx.localStorage.getItem('ksri_message_reminders_v1'));
    pStored.forEach((e) => { if (e.chatId === 'mr-personal') e.at = Date.now() - 1000; });
    ctx.localStorage.setItem('ksri_message_reminders_v1', JSON.stringify(pStored));
    await MR.openMessageReminder({ chatId: 'mr-personal', msgId: 'mr-personal-m1' });
    check('reminders: tap never navigates behind App Lock',
      MR.hasPending() === true && ctx.currentChatId === 'mr-work');
    ctx.unlockAppLock();
    await sleep(90);
    check('reminders: unlock replays the stashed tap to the message',
      MR.hasPending() === false && ctx.currentChatId === 'mr-personal' &&
      !MR.forMessage('mr-personal', 'mr-personal-m1'));
    ctx.state.settings.appLockEnabled = savedLockOn;
    ctx.state.settings.appLockPin = savedLockPin;

    // Delete-for-me cancels the reminder.
    await MR.setForMessage(cPersonal, cPersonal.messages[0], Date.now() + 3600000);
    check('reminders: reminder set before delete', !!MR.forMessage('mr-personal', 'mr-personal-m1'));
    ctx.openChat('mr-personal');
    ctx.deleteMessage('mr-personal-m1', false);
    check('reminders: delete-for-me cancels the reminder',
      !MR.forMessage('mr-personal', 'mr-personal-m1') && mrCancelled.length >= 1);

    // Legacy in-app reminder migrates into the store on reschedule.
    ctx.state.reminders = [{ id: 'legacy1', chatId: 'mr-work', msgId: 'mr-work-m1', at: Date.now() + 7200000, text: 'hello from Boss', fired: false }];
    await MR.rescheduleAll();
    check('reminders: legacy in-app reminder migrates to the store',
      !!MR.forMessage('mr-work', 'mr-work-m1') && ctx.state.reminders.length === 0);

    // Cancel from the list handler.
    const legacyEntry = MR.forMessage('mr-work', 'mr-work-m1');
    ctx.cancelMessageReminder(legacyEntry.id);
    check('reminders: cancel handler removes entry + shows empty list',
      MR.count() === 0 && els['modal-card'].innerHTML.indexOf('No message reminders') !== -1);

    // Restore the harness world.
    ctx.closeModal();
    ctx.closeChat();
    ctx.state.chats = savedChats;
    ctx.state.folder = savedFolder;
    ctx.state.unlocked = savedUnlocked;
    ctx.state.showArchived = savedArchived;
    ctx.state.reminders = savedReminders;
    ctx.realMode = savedRealMode;
    if (savedCap) ctx.Capacitor = savedCap; else delete ctx.Capacitor;
    ctx.localStorage.removeItem('ksri_message_reminders_v1');
    els['global-search-input'].value = '';
    ctx.renderChats();
  }
  /* ==== END MESSAGE REMINDERS + SMART FOLDERS ==== */

  /* ==== C2 STORIES ==== */
  check('c2 stories: data loads with exactly 100 stories',
    Array.isArray(ctx.KSRI_C2_STORIES) && ctx.KSRI_C2_STORIES.length === 100);
  ctx.openLearningHub();
  check('c2 stories: hub row shows C2 Stories with count 100 + handler',
    (els['learning-screen'].innerHTML || '').indexOf('C2 Stories') !== -1 &&
    (els['learning-screen'].innerHTML || '').indexOf('100 stories') !== -1 &&
    (els['learning-screen'].innerHTML || '').indexOf('openC2Stories()') !== -1);
  ctx.openC2Stories();
  check('c2 stories: list renders 100 rows grouped by theme with authored note',
    ((els['learning-screen'].innerHTML || '').match(/showC2Story\(/g) || []).length === 100 &&
    (els['learning-screen'].innerHTML || '').indexOf('Business Meetings · 10 stories') !== -1 &&
    (els['learning-screen'].innerHTML || '').indexOf('authored reference material, levels approximate') !== -1);
  ctx.setC2StoryTheme(encodeURIComponent('Negotiation'));
  check('c2 stories: theme filter narrows the list to that theme',
    ((els['learning-screen'].innerHTML || '').match(/showC2Story\(/g) || []).length === 10 &&
    (els['learning-screen'].innerHTML || '').indexOf('Negotiation · 10 stories') !== -1);
  ctx.setC2StoryTheme('');
  ctx.onC2StorySearchInput('consensus');
  check('c2 stories: search by vocab term finds its story',
    (els['learning-screen'].innerHTML || '').indexOf("showC2Story('c2s-001')") !== -1);
  ctx.openC2Stories();
  ctx.showC2Story('c2s-001');
  check('c2 stories: story renders highlighted vocab + meanings + Listen handler',
    (els['learning-screen'].innerHTML || '').indexOf('<mark class="c2-vocab">') !== -1 &&
    (els['learning-screen'].innerHTML || '').indexOf('general agreement among a group') !== -1 &&
    (els['learning-screen'].innerHTML || '').indexOf("speakC2Story('c2s-001')") !== -1 &&
    (els['learning-screen'].innerHTML || '').indexOf("showC2Story('c2s-002')") !== -1);
  let c2Spoken = null;
  const realSpeak = ctx.speakLearningText;
  ctx.speakLearningText = (t) => { c2Spoken = t; };
  ctx.speakC2Story('c2s-001');
  ctx.speakLearningText = realSpeak;
  check('c2 stories: Listen calls speakLearningText with the exact story text',
    c2Spoken === ctx.KSRI_C2_STORIES[0].text);
  ctx.learningBack();
  check('c2 stories: back from story returns to the list',
    (els['learning-screen'].innerHTML || '').indexOf('c2-chips') !== -1);
  ctx.closeLearningHub();
  /* ==== END C2 STORIES ==== */

  /* ==== ksri-shortcuts: app shortcuts & direct share ==== */
  {
    const scMsg = (t) => [{ id: 'm' + t, from: 'me', text: 'x', time: t }];
    const scList = [
      { id: 'sc-family', name: 'Family', isGroup: true, real: true, messages: scMsg(100) },
      { id: 'sc-office', name: 'Office', isGroup: true, real: true, messages: scMsg(900) },
      { id: 'sc-dm-new', name: 'New Friend', isGroup: false, real: true, messages: scMsg(800) },
      { id: 'sc-dm-old', name: 'Old Friend', isGroup: false, real: true, messages: scMsg(200) },
      { id: 'sc-dm-older', name: 'Older Friend', isGroup: false, real: true, messages: scMsg(50) },
      { id: 'sc-locked', name: 'Locked One', isGroup: false, real: true, locked: true, messages: scMsg(9999) },
      { id: 'sc-archived', name: 'Archived One', isGroup: false, real: true, archived: true, messages: scMsg(9998) },
      { id: 'sc-restored', name: 'Restored One', isGroup: false, real: true, restored: true, messages: scMsg(9997) }
    ];
    check('shortcuts: Family group wins the call shortcut over a newer group',
      ctx.shortcutFamilyChat(scList).id === 'sc-family');
    check('shortcuts: without Family, most recent group is used',
      ctx.shortcutFamilyChat(scList.filter((c) => c.id !== 'sc-family')).id === 'sc-office');
    check('shortcuts: no group means no call shortcut',
      ctx.shortcutFamilyChat(scList.filter((c) => !c.isGroup)) === null);
    check('shortcuts: direct-share targets are Family first, then recent, capped at 4, locked/archived/restored excluded',
      JSON.stringify(ctx.directShareTargetChats(scList).map((c) => c.id)) ===
        JSON.stringify(['sc-family', 'sc-office', 'sc-dm-new', 'sc-dm-old']));

    // Publish payload + privacy switch, against live state.
    const scPushed = scList.map((c) => Object.assign({ color: '#BC6C4A', unread: 0, participants: [] }, c));
    const scSavedChats = ctx.state.chats;
    ctx.state.chats = scPushed.slice();
    ctx.state.settings.shortcutChatNames = true;
    let scPayload = ctx.shortcutPublishPayload();
    check('shortcuts: payload labels the Family call and caps targets at 4',
      scPayload.family.chatId === 'sc-family' && scPayload.family.label === 'Family call' &&
      scPayload.shareTargets.length === 4 && scPayload.shareTargets[0].chatId === 'sc-family');
    ctx.state.chats = ctx.state.chats.filter((c) => c.id !== 'sc-family');
    scPayload = ctx.shortcutPublishPayload();
    check('shortcuts: non-Family group label is honest',
      scPayload.family.chatId === 'sc-office' && scPayload.family.label === 'Office call' &&
      scPayload.family.longLabel === 'Call Office');
    ctx.state.settings.shortcutChatNames = false;
    scPayload = ctx.shortcutPublishPayload();
    check('shortcuts: chat names off withdraws targets and genericises the call label',
      scPayload.showChatNames === false && scPayload.shareTargets.length === 0 &&
      scPayload.family.label === 'Group call');
    ctx.state.settings.shortcutChatNames = true;

    // Publish through the plugin seam; signature dedupe.
    const scPublishes = [];
    ctx.Capacitor = ctx.Capacitor || { Plugins: {} };
    ctx.Capacitor.Plugins = ctx.Capacitor.Plugins || {};
    ctx.Capacitor.Plugins.KsriShortcuts = {
      publishShortcuts: (p) => { scPublishes.push(p); return Promise.resolve({ published: true, shareTargetCount: p.shareTargets.length }); },
      consumePendingShortcutAction: () => Promise.resolve({ id: null, action: null, chatId: null }),
      consumePendingDirectShare: () => Promise.resolve({ id: null, chatId: null }),
      addListener: () => Promise.resolve()
    };
    ctx.lastShortcutsSignature = null; ctx.lastShortcutsAttemptAt = 0;
    ctx.syncShortcuts(true);
    const scAfterForce = scPublishes.length;
    ctx.syncShortcuts();
    check('shortcuts: sync publishes once and dedupes an unchanged set',
      scAfterForce >= 1 && scPublishes.length === scAfterForce);
    ctx.state.chats = scSavedChats;
    delete ctx.Capacitor.Plugins.KsriShortcuts;
    ctx.lastShortcutsSignature = null;

    // Routing + dedupe + app-lock stash/replay.
    ctx.closeLearningHub();
    ctx.handleShortcutAction({ id: 'sc-learn-1', action: 'learn', chatId: null });
    check('shortcuts: Learn tap opens the Learning hub',
      !els['learning-screen']._cls.has('hidden'));
    ctx.closeLearningHub();
    ctx.handleShortcutAction({ id: 'sc-learn-1', action: 'learn', chatId: null });
    check('shortcuts: duplicate Learn tap is deduped',
      els['learning-screen']._cls.has('hidden'));
    ctx.state.settings.appLockEnabled = true;
    ctx.state.settings.appLockPin = '1234';
    ctx.appLockUnlocked = false;
    ctx.handleShortcutAction({ id: 'sc-learn-locked', action: 'learn', chatId: null });
    check('shortcuts: tap never navigates behind app lock',
      els['learning-screen']._cls.has('hidden') && !!ctx.pendingShortcutAction);
    ctx.unlockAppLock();
    check('shortcuts: unlock replays the stashed tap into the hub',
      !els['learning-screen']._cls.has('hidden'));
    ctx.closeLearningHub();
    ctx.state.settings.appLockEnabled = false;
    ctx.state.settings.appLockPin = null;
    ctx.appLockUnlocked = true;

    // Direct-share preselection into the existing picker.
    const scDm = ctx.state.chats.find((c) => c.real && !c.isGroup && !c.locked && !c.restored);
    check('shortcuts: harness DM present for preselect test', !!scDm);
    if (scDm) {
      const scNow = Date.now();
      ctx.handleDirectSharePreselect({ id: 'sc-ds-1', chatId: scDm.id, receivedAt: scNow });
      ctx.handleIncomingShare({ id: 'sc-share-1', text: 'direct hello', subject: '', files: [], receivedAt: scNow });
      const scPicker = els['modal-card'].innerHTML || '';
      check('shortcuts: direct share preselects its chat in the picker',
        scPicker.indexOf('share-preselect') !== -1 &&
        scPicker.indexOf('Preselected from the share sheet') !== -1);
      ctx.cancelPendingShare();
      check('shortcuts: cancelling clears the preselection',
        ctx.pendingSharePreselect === null && ctx.pendingShare === null);
      ctx.handleDirectSharePreselect({ id: 'sc-ds-2', chatId: scDm.id, receivedAt: scNow - 3600000 });
      ctx.handleIncomingShare({ id: 'sc-share-2', text: 'plain hello', subject: '', files: [], receivedAt: scNow });
      check('shortcuts: stale preselection never applies to a later share',
        (els['modal-card'].innerHTML || '').indexOf('share-preselect') === -1);
      ctx.cancelPendingShare();
      ctx.handleShortcutAction({ id: 'sc-call-1', action: 'family-call', chatId: scDm.id });
      check('shortcuts: call tap opens that chat ready to call (no auto-dial)',
        ctx.currentChatId === scDm.id);
    }
  }
  /* ==== END ksri-shortcuts ==== */

  /* ==== CHANNELS BEGIN (www/channels.js) ==== */
  {
    if (!ctx.KsriFirebase.user) ctx.KsriFirebase.user = { uid: 'u1', displayName: 'Test User' };
    const chCalls = [];
    let chDenied = true;
    const pubChannel = { _id: 'chan-pub', name: 'Cricket', description: 'Match news',
      icon: null, color: '#128C7E', visibility: 'public', ownerUid: 'u2',
      admins: ['u2'], followers: ['u3'], followerListVisible: true,
      lastPostPreview: 'India won', lastPostAt: Date.now() };
    let myChDocs = [];
    const postsByChannel = { 'chan-pub': [{ _id: 'pp1', authorUid: 'u2',
      authorName: 'Friend', type: 'text', text: 'India won', dataUrl: null,
      voiceSecs: null, poll: null, pollVotes: {}, reactions: {},
      createdAt: Date.now() }] };
    const followersByChannel = { 'chan-pub': [{ uid: 'u3', displayName: 'Third', joinedAt: Date.now() }] };
    const postCbs = {};
    let myChCb = null;
    const fireMyCh = () => { if (myChCb && !chDenied) myChCb(myChDocs.slice()); };
    const findCh = (id) => myChDocs.concat([pubChannel]).find((c) => c._id === id) || null;
    const deniedErr = () => { const e = new Error('Missing or insufficient permissions.');
      e.code = 'permission-denied'; return e; };
    Object.assign(ctx.KsriFirebase, {
      listenToMyChannels: (cb) => { myChCb = cb; if (chDenied) cb([], deniedErr()); else cb(myChDocs.slice()); return () => {}; },
      listenToPublicChannels: (cb) => { if (chDenied) cb([], deniedErr()); else cb([pubChannel]); return () => {}; },
      listenToChannel: (id, cb) => { const c = findCh(id); cb(c, c ? null : deniedErr()); return () => {}; },
      listenToChannelPosts: (id, cb) => { postCbs[id] = cb; cb((postsByChannel[id] || []).slice()); return () => {}; },
      listenToChannelFollowers: (id, cb) => { cb((followersByChannel[id] || []).slice()); return () => {}; },
      createChannel: (data) => { chCalls.push(['createChannel', data.name, data.visibility]);
        const doc = Object.assign({ _id: 'chan-new', ownerUid: 'u1', admins: ['u1'],
          followers: [], lastPostPreview: '' }, data);
        myChDocs = [doc].concat(myChDocs); fireMyCh(); return Promise.resolve('chan-new'); },
      createChannelPost: (id, data) => { chCalls.push(['createChannelPost', id, data.type, data.text]);
        const post = Object.assign({ _id: 'post' + ((postsByChannel[id] || []).length + 1),
          authorUid: 'u1', reactions: {}, pollVotes: {}, createdAt: Date.now() }, data);
        postsByChannel[id] = (postsByChannel[id] || []).concat([post]);
        if (postCbs[id]) postCbs[id](postsByChannel[id].slice());
        return Promise.resolve(post._id); },
      followChannel: (id, name) => { chCalls.push(['followChannel', id]);
        let c = findCh(id);
        if (!c) { c = { _id: id, name: 'Secret family', description: '', icon: null,
          color: '#BC6C4A', visibility: 'private', ownerUid: 'u2', admins: ['u2'],
          followers: [], followerListVisible: true, lastPostPreview: '' }; }
        if (c.followers.indexOf('u1') === -1) c.followers.push('u1');
        followersByChannel[id] = (followersByChannel[id] || [])
          .filter((d) => d.uid !== 'u1').concat([{ uid: 'u1', displayName: name, joinedAt: Date.now() }]);
        if (!myChDocs.some((d) => d._id === id)) myChDocs = myChDocs.concat([c]);
        fireMyCh(); return Promise.resolve(); },
      unfollowChannel: (id) => { chCalls.push(['unfollowChannel', id]);
        const c = findCh(id);
        if (c) c.followers = c.followers.filter((u) => u !== 'u1');
        followersByChannel[id] = (followersByChannel[id] || []).filter((d) => d.uid !== 'u1');
        myChDocs = myChDocs.filter((d) => d._id !== id || d.admins.indexOf('u1') !== -1);
        fireMyCh(); return Promise.resolve(); },
      reactToChannelPost: (id, postId, emoji) => { chCalls.push(['reactToChannelPost', id, postId, emoji]);
        const p = (postsByChannel[id] || []).find((x) => x._id === postId);
        if (p) { if (emoji) p.reactions.u1 = emoji; else delete p.reactions.u1; }
        return Promise.resolve(); },
      voteChannelPoll: (id, postId, idx) => { chCalls.push(['voteChannelPoll', id, postId, idx]);
        const p = (postsByChannel[id] || []).find((x) => x._id === postId);
        if (p) { if (idx === null) delete p.pollVotes.u1; else p.pollVotes.u1 = idx; }
        return Promise.resolve(); },
      requestChannelJoin: (id, token) => { chCalls.push(['requestChannelJoin', id, token]); return Promise.resolve(); },
      deleteChannelPost: () => Promise.resolve(),
      updateChannelSettings: () => Promise.resolve(),
      setChannelAdmins: () => Promise.resolve(),
      deleteChannel: () => Promise.resolve(),
      getChannelInvite: () => Promise.resolve(null),
      setChannelInvite: () => Promise.resolve()
    });
    // Degradation: live rules deny everything -> honest state, no fake rows.
    ctx.retryChannels();
    ctx.renderStatus();
    check('channels rules-pending state renders honestly',
      (els['channels-section'].innerHTML || '').indexOf('latest Firestore rules published') !== -1 &&
      (els['channels-section'].innerHTML || '').indexOf('does not invent channels') !== -1 &&
      (els['channels-section'].innerHTML || '').indexOf('retryChannels()') !== -1);
    check('channels section has Discover + Create handlers',
      (els['channels-section'].innerHTML || '').indexOf('openChannelsDiscover()') !== -1 &&
      (els['channels-section'].innerHTML || '').indexOf('openChannelCreate()') !== -1);
    // Rules published: create a channel through the rendered modal.
    chDenied = false;
    ctx.retryChannels();
    ctx.openChannelCreate();
    check('channel create modal renders save handler',
      (els['modal-card'].innerHTML || '').indexOf('saveChannelCreate()') !== -1);
    ctx.document.getElementById('ch-create-name').value = 'Family updates';
    ctx.document.getElementById('ch-create-desc').value = 'News for everyone';
    ctx.document.getElementById('ch-create-visibility').value = 'public';
    ctx.document.getElementById('ch-create-list').checked = true;
    await ctx.saveChannelCreate();
    await sleep(10);
    check('channel created via handler', chCalls.some((c) => c[0] === 'createChannel' && c[1] === 'Family updates'));
    check('new channel opens with admin composer + real zero followers',
      (els['channels-screen'].innerHTML || '').indexOf('Family updates') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf('0 followers') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf('channelPostText()') !== -1);
    // Admin posts text; it renders from the posts listener.
    ctx.document.getElementById('ch-composer-input').value = 'Hello family';
    await ctx.channelPostText();
    await sleep(10);
    check('admin text post written + rendered',
      chCalls.some((c) => c[0] === 'createChannelPost' && c[3] === 'Hello family') &&
      (els['channels-screen'].innerHTML || '').indexOf('Hello family') !== -1);
    // React: own key only, count renders.
    await ctx.reactChannelPost('chan-new', 'post1', '❤️');
    check('reaction written + counted',
      chCalls.some((c) => c[0] === 'reactToChannelPost' && c[3] === '❤️') &&
      (els['channels-screen'].innerHTML || '').indexOf('❤️ 1') !== -1);
    // Poll post + vote through rendered handlers.
    const realQsa = ctx.document.querySelectorAll;
    ctx.document.querySelectorAll = (sel) => sel === '.ch-poll-opt-input'
      ? [{ value: 'Saturday' }, { value: 'Sunday' }, { value: '' }, { value: '' }] : [];
    ctx.openChannelPollCreator();
    ctx.document.getElementById('ch-poll-q').value = 'When should we meet?';
    await ctx.saveChannelPoll();
    ctx.document.querySelectorAll = realQsa;
    await sleep(10);
    check('poll post renders vote handlers',
      (els['channels-screen'].innerHTML || '').indexOf('When should we meet?') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf("voteChannelPollUi('chan-new','post2',0)") !== -1);
    await ctx.voteChannelPollUi('chan-new', 'post2', 0);
    check('poll vote written + counted',
      chCalls.some((c) => c[0] === 'voteChannelPoll' && c[3] === 0) &&
      (els['channels-screen'].innerHTML || '').indexOf('1 vote') !== -1);
    // Discovery: follow a public channel; count comes from follower docs.
    ctx.openChannelsDiscover();
    await sleep(10);
    check('discovery renders public channel + Follow handler + real count',
      (els['channels-screen'].innerHTML || '').indexOf('Cricket') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf("followChannelUi('chan-pub')") !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf('1 follower') !== -1);
    await ctx.followChannelUi('chan-pub');
    ctx.openChannel('chan-pub');
    await sleep(10);
    check('followed channel shows doc-count 2 + Unfollow, no composer (admin-only)',
      (els['channels-screen'].innerHTML || '').indexOf('2 followers') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf("unfollowChannelUi('chan-pub')") !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf('Only admins can post') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf('ch-composer-input') === -1);
    const postsBefore = chCalls.filter((c) => c[0] === 'createChannelPost').length;
    await ctx.channelPostText();
    check('non-admin post attempt writes nothing',
      chCalls.filter((c) => c[0] === 'createChannelPost').length === postsBefore);
    await ctx.unfollowChannelUi('chan-pub');
    ctx.openChannel('chan-pub');
    await sleep(10);
    check('unfollow drops the real count back to 1',
      (els['channels-screen'].innerHTML || '').indexOf('1 follower') !== -1 &&
      (els['channels-screen'].innerHTML || '').indexOf("followChannelUi('chan-pub')") !== -1);
    // Private invite: token proof first, then follow, then it opens.
    const token = 'a'.repeat(32);
    await ctx.joinChannelWithInvite('ksri://channel/chan-priv/' + token);
    await sleep(10);
    const reqIdx = chCalls.findIndex((c) => c[0] === 'requestChannelJoin');
    const folIdx = chCalls.findIndex((c) => c[0] === 'followChannel' && c[1] === 'chan-priv');
    check('private invite joins via token proof then follow',
      reqIdx !== -1 && folIdx > reqIdx && chCalls[reqIdx][2] === token &&
      (els['channels-screen'].innerHTML || '').indexOf('Secret family') !== -1);
    ctx.closeChannelsScreen();
    ctx.renderStatus();
    check('channels section lists my channels with open handlers',
      (els['channels-section'].innerHTML || '').indexOf("openChannel('chan-new')") !== -1 &&
      (els['channels-section'].innerHTML || '').indexOf('Family updates') !== -1);
  }
  /* ==== END CHANNELS ==== */

  /* ==== CONNECTION RESILIENCE (www/connection.js) ==== */
  {
    // Offline with a queued change: banner renders with the
    // waiting count and a real Reconnect button.
    ctx._connState = { state: 'offline', online: false, pendingWrites: 2 };
    ctx.KsriConnection.refresh();
    check('connection: offline banner shows waiting count + Reconnect button',
      (els['connection-banner'].innerHTML || '').indexOf('Offline — 2 changes waiting') !== -1 &&
      (els['connection-banner'].innerHTML || '').indexOf('onclick="ksriReconnect()"') !== -1 &&
      !els['connection-banner'].classList.contains('hidden'));
    // Settings row carries the live label; the modal renders the
    // same Reconnect button.
    ctx.renderSettings();
    check('connection: settings row shows live offline label',
      (els['settings-list'].innerHTML || '').indexOf('id="connection-settings-value"') !== -1 &&
      (els['settings-list'].innerHTML || '').indexOf('Offline — 2 changes waiting') !== -1);
    ctx.openModeInfo();
    check('connection: modal renders state + Reconnect button',
      (els['modal-card'].innerHTML || '').indexOf('Offline — 2 changes waiting') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('onclick="ksriReconnect()"') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('will sync when the connection returns') !== -1);
    ctx.closeModal();
    // One-tap reconnect: proved-connected toast, banner hides.
    await ctx.ksriReconnect();
    check('connection: reconnect tap proves connected and hides banner',
      calls.some((c) => c[0] === 'reconnect') &&
      (els['toast'].textContent || '').indexOf('Connected — Ksri reached its server.') !== -1 &&
      els['connection-banner'].classList.contains('hidden'));
    ctx.renderSettings();
    check('connection: settings row back to Connected, no waiting count',
      (els['settings-list'].innerHTML || '').indexOf('>Connected</span>') !== -1);
  }
  /* ==== END CONNECTION RESILIENCE ==== */

  /* ==== PINNED MESSAGES + CALL LINKS ==== */
  {
    if (!ctx.crypto) ctx.crypto = require('node:crypto').webcrypto;
    // --- Pinned: menu button, pin, banner, jump, cap, deleted ---
    const pinChat = {
      id: 'dm_pin', real: true, isGroup: false, participants: ['u1', 'u2'],
      otherUid: 'u2', name: 'Friend', color: '#29B6F6', pinned: false,
      muted: false, archived: false, locked: false, online: true,
      typing: false, unread: 0, disappearing: 'off', wallpaper: 'default',
      folder: 'personal', pinnedMessages: [],
      messages: [
        { id: 'pm1', from: 'Friend', senderId: 'u2', text: 'Pin me please', time: Date.now() - 4000, type: 'text', reactions: {} },
        { id: 'pm2', from: 'me', senderId: 'u1', text: 'second message', time: Date.now() - 3000, type: 'text', reactions: {} },
        { id: 'pm3', from: 'Friend', senderId: 'u2', text: 'third message', time: Date.now() - 2000, type: 'text', reactions: {} },
        { id: 'pm4', from: 'Friend', senderId: 'u2', text: 'fourth message', time: Date.now() - 1000, type: 'text', reactions: {} }
      ]
    };
    ctx.state.chats = ctx.state.chats.filter((c) => c.id !== 'dm_pin');
    ctx.state.chats.unshift(pinChat);
    ctx._pinnedByChat = {};
    const pinSeed = pinChat.messages.slice();
    ctx.openChat('dm_pin');
    // openChat resets to the listener window (fake delivers one
    // message); restore the seed so the menu/banner see pm1-pm4.
    pinChat.messages = pinSeed.slice();
    ctx.renderMessages();
    ctx.openMessageMenu('pm1');
    check('pinned: message menu renders Pin message button',
      (els['modal-card'].innerHTML || '').indexOf('Pin message') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf("togglePinMessage('pm1')") !== -1);
    await ctx.togglePinMessage('pm1');
    check('pinned: pin writes the entry and shows the banner',
      calls.some((c) => c[0] === 'setPinnedMessages' && c[1] === 'dm_pin' &&
        c[2].length === 1 && c[2][0].id === 'pm1' && c[2][0].by === 'u1') &&
      (els['pinned-banner'].innerHTML || '').indexOf('Pinned message') !== -1 &&
      (els['pinned-banner'].innerHTML || '').indexOf('Pin me please') !== -1 &&
      (els['pinned-banner'].innerHTML || '').indexOf("jumpToMessage('dm_pin','pm1')") !== -1 &&
      (els['pinned-banner'].innerHTML || '').indexOf("unpinPinnedMessage('pm1')") !== -1 &&
      !els['pinned-banner'].classList.contains('hidden'));
    ctx.openMessageMenu('pm1');
    check('pinned: menu now offers Unpin message',
      (els['modal-card'].innerHTML || '').indexOf('Unpin message') !== -1);
    ctx.closeModal();
    await ctx.togglePinMessage('pm2');
    await ctx.togglePinMessage('pm3');
    const pinWritesBefore = calls.filter((c) => c[0] === 'setPinnedMessages').length;
    const fourth = await ctx.togglePinMessage('pm4');
    check('pinned: 4th pin refused at the cap of 3, no write',
      fourth === false &&
      calls.filter((c) => c[0] === 'setPinnedMessages').length === pinWritesBefore &&
      (els['toast'].textContent || '').indexOf('up to 3') !== -1 &&
      pinChat.pinnedMessages.length === 3);
    // Deleted-for-everyone pinned message: placeholder, no old text.
    pinChat.messages[0].deleted = true;
    pinChat.messages[0].text = '';
    ctx.renderMessages();
    check('pinned: deleted pinned message shows unavailable placeholder',
      (els['pinned-banner'].innerHTML || '').indexOf('This pinned message is unavailable') !== -1 &&
      (els['pinned-banner'].innerHTML || '').indexOf('Pin me please') === -1);
    await ctx.unpinPinnedMessage('pm1');
    check('pinned: unpin from the banner removes the entry',
      pinChat.pinnedMessages.length === 2 &&
      (els['pinned-banner'].innerHTML || '').indexOf('unavailable') === -1);
    // Older pin outside the loaded window resolves by one read.
    ctx._pinnedDocs = { pm_old: { _id: 'pm_old', senderId: 'u2', text: 'old pinned text', type: 'text' } };
    pinChat.pinnedMessages = [{ id: 'pm_old', by: 'u2', at: Date.now(), kind: 'text' }];
    ctx.renderMessages();
    await sleep(10);
    check('pinned: older pin resolves preview via getChatMessage',
      calls.some((c) => c[0] === 'getChatMessage' && c[2] === 'pm_old') &&
      (els['pinned-banner'].innerHTML || '').indexOf('old pinned text') !== -1);
    // Pre-publish denial: honest needs-rules toast, no fake pin.
    ctx._pinnedDenied = true;
    pinChat.pinnedMessages = [];
    ctx._pinnedByChat = { dm_pin: [] };
    const deniedPin = await ctx.togglePinMessage('pm2');
    check('pinned: denied pin says needs updated rules, nothing faked',
      deniedPin === false &&
      (els['toast'].textContent || '').indexOf('not available yet') !== -1 &&
      (els['toast'].textContent || '').indexOf('Details: permission-denied') !== -1 &&
      pinChat.pinnedMessages.length === 0);
    ctx._pinnedDenied = false;
    ctx.closeChat();

    // --- Call links: needs-rules, create, detail, join, start ---
    ctx._callLinks = {};
    ctx._callLinksDenied = true;
    await ctx.openCallLinks();
    check('call links: pre-publish list shows needs-rules + Retry, no fake links',
      (els['modal-card'].innerHTML || '').indexOf('needs the updated Firestore rules') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('onclick="retryCallLinks()"') !== -1);
    ctx._callLinksDenied = false;
    await ctx.retryCallLinks();
    check('call links: list renders Create + Join buttons',
      (els['modal-card'].innerHTML || '').indexOf('onclick="openCallLinkCreate()"') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('onclick="openJoinCallLink()"') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('no guest or web join') !== -1);
    ctx.openCallLinkCreate();
    check('call links: create form renders type + expiry + Create button',
      (els['modal-card'].innerHTML || '').indexOf('id="call-link-name"') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('id="call-link-expiry"') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('onclick="createCallLinkUi()"') !== -1);
    ctx.document.getElementById('call-link-name').value = 'Family call';
    ctx.document.getElementById('call-link-expiry').value = '24h';
    await ctx.createCallLinkUi();
    const createdLink = Object.values(ctx._callLinks)[0];
    check('call links: create stores the link and opens its detail',
      !!createdLink && createdLink.groupName === 'Family call' &&
      createdLink.expiresAtMs > Date.now() &&
      (els['modal-card'].innerHTML || '').indexOf('ksri://call/' + createdLink.token) !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('Start or join call') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('Reset link') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('Revoke link') !== -1);
    // Join a live session someone else started: self-add as joined
    // after media, then the normal mesh join.
    const joinToken = 'd'.repeat(32);
    ctx._callLinks[joinToken] = {
      token: joinToken, _id: joinToken, ownerUid: 'u2', ownerName: 'Friend',
      groupChatId: null, groupName: 'Family call', type: 'voice',
      expiresAtMs: null, revoked: false, activeGroupCallId: 'gcall_link1',
      createdAtMs: Date.now()
    };
    ctx._linkSessionDoc = {
      _id: 'gcall_link1', status: 'ringing', hostUid: 'u2',
      groupChatId: null, groupName: 'Family call', type: 'voice',
      callLinkId: joinToken, participants: ['u2', 'u3'],
      members: { u2: 'joined', u3: 'joined' }
    };
    ctx._groupCallDocData = undefined;
    await ctx.KsriCallLinks.joinCallLinkWithText(
      'Join my Ksri call: ksri://call/' + joinToken);
    await sleep(20);
    check('call links: joiner self-adds and enters the mesh',
      calls.some((c) => c[0] === 'joinGroupCallWithLink' &&
        c[1] === 'gcall_link1' && c[2].join(',') === 'u2,u3,u1') &&
      !!ctx.realGroupCall && ctx.realGroupCall.groupCallId === 'gcall_link1' &&
      ctx.realGroupCall.callLinkId === joinToken &&
      ctx.realGroupCall.role === 'member' &&
      (els['call-screen'].innerHTML || '').indexOf('group-share-link-btn') !== -1);
    ctx.endGroupCall();
    await sleep(10);
    // Full session: named plainly, no join attempt.
    ctx._linkSessionDoc.participants = ['u2', 'u3', 'u4', 'u5', 'u6'];
    ctx._linkSessionDoc.members = { u2: 'joined', u3: 'joined', u4: 'joined', u5: 'joined', u6: 'ringing' };
    const joinWritesBefore = calls.filter((c) => c[0] === 'joinGroupCallWithLink').length;
    await ctx.KsriCallLinks.startOrJoinCallLink(joinToken);
    check('call links: full session (5) is named, no self-add attempted',
      (els['toast'].textContent || '').indexOf('already has 5 people') !== -1 &&
      calls.filter((c) => c[0] === 'joinGroupCallWithLink').length === joinWritesBefore &&
      !ctx.realGroupCall);
    // Revoked + expired links are named from server truth.
    ctx._callLinks[joinToken].revoked = true;
    await ctx.KsriCallLinks.startOrJoinCallLink(joinToken);
    check('call links: revoked link is named',
      (els['toast'].textContent || '').indexOf('revoked') !== -1 && !ctx.realGroupCall);
    ctx._callLinks[joinToken].revoked = false;
    ctx._callLinks[joinToken].expiresAtMs = Date.now() - 1000;
    await ctx.KsriCallLinks.startOrJoinCallLink(joinToken);
    check('call links: expired link is named',
      (els['toast'].textContent || '').indexOf('expired') !== -1 && !ctx.realGroupCall);
    ctx._callLinks[joinToken].expiresAtMs = null;
    // No live session: holder starts one, pointer moves to it.
    ctx._callLinks[joinToken].activeGroupCallId = null;
    ctx._linkSessionDoc = null;
    ctx._nextGroupCallId = 'gcall_link2';
    await ctx.KsriCallLinks.startOrJoinCallLink(joinToken);
    await sleep(20);
    check('call links: first holder starts the session and points the link at it',
      calls.some((c) => c[0] === 'createGroupCall' && c[3] === 1 && c[4] === joinToken) &&
      calls.some((c) => c[0] === 'updateCallLink' && c[1] === joinToken &&
        c[2].activeGroupCallId === 'gcall_link2') &&
      !!ctx.realGroupCall && ctx.realGroupCall.role === 'host' &&
      ctx.realGroupCall.callLinkId === joinToken &&
      (els['call-screen'].innerHTML || '').indexOf('Share link') !== -1);
    ctx.endGroupCall();
    await sleep(10);
    ctx._nextGroupCallId = null;
    ctx.closeModal();
  }
  /* ==== END PINNED MESSAGES + CALL LINKS ==== */


  /* ==== EXPORT + CONTACT CARD + LEARNING RECORD + BATCH 6 ==== */
  {
    // --- Export: menu buttons, warning dialog, paged download ---
    const expChat = {
      id: 'dm_export', real: true, isGroup: false,
      participants: ['u1', 'u2'], otherUid: 'u2', name: 'Friend',
      color: '#29B6F6', pinned: false, muted: false, archived: false,
      locked: false, online: true, typing: false, unread: 0,
      disappearing: 'off', wallpaper: 'default', folder: 'personal',
      pinnedMessages: [],
      messages: [
        { id: 'ex2', from: 'me', senderId: 'u1', text: 'newest line', time: Date.now() - 1000, type: 'text', reactions: {} },
        { id: 'ex3', from: 'Friend', senderId: 'u2', text: 'deleted secret', time: Date.now() - 500, type: 'text', deleted: true, reactions: {} }
      ]
    };
    ctx.state.chats = ctx.state.chats.filter((c) => c.id !== 'dm_export');
    ctx.state.chats.unshift(expChat);
    ctx.openChat('dm_export');
    expChat.messages = [
      { id: 'ex2', from: 'me', senderId: 'u1', text: 'newest line', time: Date.now() - 1000, type: 'text', reactions: {} },
      { id: 'ex3', from: 'Friend', senderId: 'u2', text: 'deleted secret', time: Date.now() - 500, type: 'text', deleted: true, reactions: {} }
    ];
    ctx.openChatMenuFor('dm_export');
    check('export: chat menu renders Export + Share contact card buttons',
      (els['modal-card'].innerHTML || '').indexOf("openExportChat('dm_export')") !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf("openShareContactCard('dm_export')") !== -1);
    ctx.openExportChat('dm_export');
    check('export: plain-text warning + scope + download button render',
      (els['modal-card'].innerHTML || '').indexOf('Plain-text warning') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('anyone who gets the file can read') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('newest 5,000 messages') !== -1 &&
      ((els['modal-card'].innerHTML || '').indexOf("doExportChat('dm_export','download')") !== -1 ||
       (els['modal-card'].innerHTML || '').indexOf("doExportChat('dm_export','share')") !== -1));
    ctx._olderPage = { docs: [
      { _id: 'ex1', senderId: 'u2', text: 'oldest line', type: 'text', createdAt: Date.now() - 9000 },
      { _id: 'ex0', senderId: 'u2', text: '', type: 'image', createdAt: Date.now() - 9500 }
    ], hasMoreOlder: false };
    const expOk = await ctx.doExportChat('dm_export', 'download');
    check('export: paged download completes with honest scope + count',
      expOk === true &&
      (els['modal-card'].innerHTML || '').indexOf('Chat exported') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('3 messages') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('Full chat history') !== -1 &&
      calls.some((c) => c[0] === 'loadOlderMessages' && c[1] === 'dm_export'));
    ctx._olderPage = { docs: [], hasMoreOlder: false };

    // --- Contact card: picker, preview QR, send into chat ---
    const realListUsers = ctx.KsriFirebase.listUsers;
    ctx.KsriFirebase.listUsers = () => Promise.resolve([
      { uid: 'user2uid', displayName: 'Friend', username: 'friend_1' },
      { uid: 'user3uid', displayName: 'Third' }]);
    await ctx.openShareContactCard('dm_export');
    check('card: picker renders people with username only when set',
      (els['modal-card'].innerHTML || '').indexOf("openContactCard('user2uid')") !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('@friend_1') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf('No phone number or email') !== -1);
    ctx.openContactCard('user2uid');
    check('card: preview renders QR + Send + Share via buttons',
      (els['modal-card'].innerHTML || '').indexOf('<svg') !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf("sendContactCard('user2uid')") !== -1 &&
      (els['modal-card'].innerHTML || '').indexOf("shareContactCardSheet('user2uid')") !== -1);
    const sendsBefore = calls.filter((c) => c[0] === 'sendChatMessage').length;
    const cardOk = await ctx.sendContactCard('user2uid');
    const cardSend = calls.filter((c) => c[0] === 'sendChatMessage').slice(-1)[0];
    check('card: sent into chat with caption payload (text-only, no canvas here)',
      cardOk === true &&
      calls.filter((c) => c[0] === 'sendChatMessage').length === sendsBefore + 1 &&
      cardSend[1] === 'dm_export' &&
      cardSend[2].indexOf('@friend_1') !== -1 &&
      cardSend[2].indexOf('ksri://add/v1/user2uid?n=Friend&u=friend_1') !== -1 &&
      cardSend[2].indexOf('QR image could not be created') !== -1);
    ctx.KsriFirebase.listUsers = realListUsers;
    ctx.closeModal();
    ctx.closeChat();

    // --- Learning record: rendered controls on lesson/convo/C2 ---
    ctx.openLearningHub();
    const course = ctx.KSRI_LEARNING_COURSE;
    const stage0 = course.stages.find((st) =>
      (st.lessons || []).some((l) => l.dialogue && l.dialogue.lines.length));
    const lesson0 = stage0.lessons.find((l) => l.dialogue && l.dialogue.lines.length);
    ctx.showLearningLesson(stage0.id, lesson0.id);
    let hub = els['learning-screen'].innerHTML || '';
    const lineKey = 'lesson:' + stage0.id + ':' + lesson0.id + ':line:0';
    check('record: lesson dialogue lines render Record + honest note',
      hub.indexOf("learningRecordStart('" + lineKey + "')") !== -1 &&
      hub.indexOf('Self-comparison only') !== -1 &&
      hub.indexOf('never uploaded') !== -1);
    const convoCat = ctx.KSRI_LEARNING_CONTENT.categories
      .find((c) => c.kind === 'conversations');
    ctx.showLearningCategory('conversations');
    ctx.showLearningConversation(convoCat.conversations[0].id);
    hub = els['learning-screen'].innerHTML || '';
    check('record: conversation lines render Record controls',
      hub.indexOf("learningRecordStart('convo:" +
        convoCat.conversations[0].id + ":line:0')") !== -1);
    ctx.openC2Stories();
    ctx.showC2Story(ctx.KSRI_C2_STORIES[0].id);
    hub = els['learning-screen'].innerHTML || '';
    check('record: C2 story renders Record & compare panel',
      hub.indexOf('Record &amp; compare') !== -1 &&
      hub.indexOf("learningRecordStart('c2:" +
        ctx.KSRI_C2_STORIES[0].id + "')") !== -1);

    // Record -> save (memory-only here: no IndexedDB in harness,
    // stated honestly) -> play -> delete, on the lesson line.
    ctx.showLearningLesson(stage0.id, lesson0.id);
    const realRequestMedia = ctx.requestMedia;
    ctx.requestMedia = () => Promise.resolve({
      getTracks: () => [{ stop: () => {} }] });
    ctx.MediaRecorder = class {
      constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        if (this.ondataavailable) {
          this.ondataavailable({ data: new Blob(['take']) });
        }
        if (this.onstop) this.onstop();
      }
    };
    ctx.Audio = class {
      play() { return Promise.resolve(); }
      pause() {}
    };
    const started = await ctx.learningRecordStart(lineKey);
    hub = els['learning-screen'].innerHTML || '';
    check('record: recording state renders Stop + Cancel',
      started === true &&
      hub.indexOf('learningRecordStop()') !== -1 &&
      hub.indexOf('learningRecordCancel()') !== -1);
    await sleep(450);
    const stopped = await ctx.learningRecordStop();
    hub = els['learning-screen'].innerHTML || '';
    check('record: take saved (session-only here) with Play/Delete controls',
      stopped === true &&
      hub.indexOf("learningRecordPlay('" + lineKey + "')") !== -1 &&
      hub.indexOf("learningRecordDelete('" + lineKey + "')") !== -1 &&
      hub.indexOf('Re-record') !== -1 &&
      (els['toast'].textContent || '').indexOf('session only') !== -1);
    const played = await ctx.learningRecordPlay(lineKey);
    hub = els['learning-screen'].innerHTML || '';
    check('record: playback renders Stop mine',
      played === true && hub.indexOf('Stop mine') !== -1);
    await ctx.learningRecordPlay(lineKey); // toggle stop
    await ctx.learningRecordDelete(lineKey);
    hub = els['learning-screen'].innerHTML || '';
    check('record: delete returns controls to plain Record',
      hub.indexOf("learningRecordStart('" + lineKey + "')") !== -1 &&
      hub.indexOf("learningRecordPlay('" + lineKey + "')") === -1);
    // Mic denial: honest guidance modal, no fake take.
    ctx.requestMedia = () => Promise.reject(new Error(
      'Ksri could not use your microphone — permission was denied. ' +
      'Allow it in Android Settings → Apps → Ksri → Permissions.'));
    const denied = await ctx.learningRecordStart(lineKey);
    check('record: mic denial shows permission guidance, nothing saved',
      denied === false &&
      (els['modal-card'].innerHTML || '').indexOf('Microphone permission needed') !== -1 &&
      (els['learning-screen'].innerHTML || '')
        .indexOf("learningRecordPlay('" + lineKey + "')") === -1);
    ctx.requestMedia = realRequestMedia;
    ctx.closeModal();
    ctx.closeLearningHub();
  }
  /* ==== END EXPORT + CONTACT CARD + LEARNING RECORD + BATCH 6 ==== */

  /* ==== MATTE FINISH THEME (2026-12-30, ex-metallic): rendered Settings
     toggle, default on, off restores, choice persists ==== */
  {
    ctx.renderSettings();
    let html = els['settings-list'].innerHTML || '';
    check('matte finish: Settings row rendered, default on',
      html.indexOf('Matte finish theme') !== -1 &&
      html.indexOf('Flat matte finish is on') !== -1 &&
      ctx.cityThemeOn() === true);
    ctx.toggleCityTheme();
    html = els['settings-list'].innerHTML || '';
    check('matte finish: toggle off persists + row flips',
      ctx.localStorage.getItem('ksri_city_theme_v1') === '{"enabled":false}' &&
      html.indexOf('Previous look is on') !== -1 &&
      ctx.cityThemeOn() === false);
    ctx.toggleCityTheme();
    check('matte finish: toggle back on persists',
      ctx.localStorage.getItem('ksri_city_theme_v1') === '{"enabled":true}' &&
      ctx.cityThemeOn() === true);
    check('matte finish: module wired before app.js',
      !!ctx.KsriCityTheme && ctx.KsriCityTheme.STORAGE_KEY === 'ksri_city_theme_v1');
    check('matte finish: KsriMatteTheme alias exported',
      !!ctx.KsriMatteTheme && ctx.KsriMatteTheme === ctx.KsriCityTheme &&
      !!ctx.KsriMetallicTheme);
    /* Search overlay regression (build-174 oval): rendered
       results are structured fitted rows, compact dates. */
    const gsHtml = ctx.KsriGlobalSearch.resultRowHtml({
      kind: 'message', chatId: 'c1', messageId: 'm1',
      containerName: 'bbp250126@gmail.com', senderName: 'You',
      text: 'install chesava?', snippet: 'install chesava?',
      timestamp: new Date(2026, 10, 29, 22, 35).getTime() });
    check('matte finish: search results render fitted gs rows',
      gsHtml.indexOf('class="gs-top"') !== -1 &&
      gsHtml.indexOf('class="gs-name"') !== -1 &&
      gsHtml.indexOf('class="muted tiny gs-when">29/11/26<') !== -1 &&
      gsHtml.indexOf('29/11/2026') === -1);
  }

  /* ==== CHAT SCREEN LAYOUT FIX (2026-12-31): + overflow menu
     renders secondary actions; composer resize floors ==== */
  {
    ctx.openComposerMore();
    const menu = els['modal-card'].innerHTML || '';
    check('chat layout: + overflow renders stickers/schedule/poll/lists',
      menu.indexOf('Stickers') !== -1 &&
      menu.indexOf('Schedule message') !== -1 &&
      menu.indexOf('Poll') !== -1 &&
      menu.indexOf('Lists and events') !== -1);
    ctx.closeModal();
    els['msg-input'].value = 'line one\nline two\nline three';
    els['msg-input'].scrollHeight = 90;
    ctx.resizeComposerInput();
    check('chat layout: composer grows with multiline draft',
      els['msg-input'].style.height === '90px');
    els['msg-input'].value = '';
    els['msg-input'].scrollHeight = 20;
    ctx.resizeComposerInput();
    check('chat layout: composer floors at 48px, never collapses',
      els['msg-input'].style.height === '48px');
  }

  /* ==== RENDER COALESCING + PROFILE SCOPING (2026-12-31) ==== */
  {
    els['tab-chats']._cls.delete('hidden');
    if (els['global-search-input']) els['global-search-input'].value = '';
    ctx.renderChats();
    const builds1 = ctx.chatRowBuildCount;
    ctx.renderChats();
    check('coalescing: unchanged rows are signature-skipped',
      ctx.chatRowBuildCount === builds1);
    const dm = ctx.getChat('dm_u1_u2');
    const oldUnread = dm.unread;
    dm.unread = oldUnread + 1;
    ctx.renderChats();
    check('coalescing: a changed row rebuilds',
      ctx.chatRowBuildCount > builds1);
    dm.unread = oldUnread;
    const renders1 = ctx.renderChatsCount;
    ctx.scheduleRenderChats(); ctx.scheduleRenderChats();
    ctx.scheduleRenderChats(); ctx.scheduleRenderChats();
    ctx.scheduleRenderChats();
    await sleep(20);
    check('coalescing: a burst of schedules renders once',
      ctx.renderChatsCount === renders1 + 1);
    /* Hidden Chats tab: badge only, list untouched. */
    els['chat-list'].innerHTML = 'SENTINEL';
    els['tab-chats']._cls.add('hidden');
    dm.unread = 3;
    const renders2 = ctx.renderChatsCount;
    ctx.renderChats();
    const expectedUnread = ctx.state.chats.reduce(
      (s, c) => s + (c.archived ? 0 : (c.unread || 0)), 0);
    check('coalescing: hidden tab updates only the unread badge',
      els['chat-list'].innerHTML === 'SENTINEL' &&
      ctx.renderChatsCount === renders2 &&
      Number(els['nav-unread'].textContent) === expectedUnread);
    dm.unread = oldUnread;
    els['tab-chats']._cls.delete('hidden');
    ctx.renderChats();
    check('coalescing: returning to Chats renders the list again',
      els['chat-list'].innerHTML !== 'SENTINEL');
    /* Profile scoping: group members subscribe only while open. */
    ctx.KsriFirebase.user = { uid: 'u1', email: 'returning@ksri.app' };
    ctx.upsertRealChat({ _id: 'gScope', participants: ['u1', 'uScopeA', 'uScopeB'],
      type: 'group', name: 'Scope Group', lastMessage: '',
      updatedAt: { toMillis: () => Date.now() }, typing: {} });
    check('profile scope: closed group members hold no listeners',
      !ctx.profileUnsubs['uScopeA'] && !ctx.profileUnsubs['uScopeB']);
    check('profile scope: 1:1 contact stays subscribed',
      !!ctx.profileUnsubs['u2']);
    const gScope = ctx.getChat('gScope');
    gScope.messages.push({ id: 'gs1', from: 'Old Name', senderId: 'uScopeA',
      text: 'hello group', time: Date.now(), type: 'text', ticks: 2,
      starred: false, reactions: {} });
    ctx.openChat('gScope');
    gScope.messages.push({ id: 'gs2', from: 'Old Name', senderId: 'uScopeA',
      text: 'hello again', time: Date.now(), type: 'text', ticks: 2,
      starred: false, reactions: {} });
    check('profile scope: opening the group subscribes members',
      !!ctx.profileUnsubs['uScopeA'] && !!ctx.profileUnsubs['uScopeB']);
    ctx.applyProfileUpdate('uScopeA',
      { displayName: 'New Name', avatarColor: '#123456', online: true, lastSeen: Date.now() });
    check('profile scope: rename lands in the open group',
      gScope.messages[gScope.messages.length - 1].from === 'New Name' &&
      (els['messages'].innerHTML || '').indexOf('New Name') !== -1);
    ctx.closeChat();
    check('profile scope: leaving the group unsubscribes members',
      !ctx.profileUnsubs['uScopeA'] && !ctx.profileUnsubs['uScopeB'] &&
      !!ctx.profileUnsubs['u2']);
    ctx.openChatInfoFor('gScope');
    check('profile scope: group info subscribes members',
      !!ctx.profileUnsubs['uScopeA'] && !!ctx.profileUnsubs['uScopeB']);
    ctx.closeModal();
    check('profile scope: closing group info unsubscribes members',
      !ctx.profileUnsubs['uScopeA'] && !ctx.profileUnsubs['uScopeB']);
  }

  /* ==== BIRTHDAYS (2026-12-31) ==== */
  {
    const now = new Date();
    const dm = ctx.getChat('dm_u1_u2');
    dm.draft = '';
    ctx.saveBirthdayStore({ items: [
      { id: 'bday1', name: 'Friend', day: now.getDate(), month: now.getMonth() + 1,
        year: now.getFullYear() - 30, chatId: 'dm_u1_u2', note: 'Loves cake' },
      { id: 'bday2', name: 'Second', day: now.getDate(), month: now.getMonth() + 1,
        year: null, chatId: null, note: '' },
      { id: 'bday3', name: 'Leap', day: 29, month: 2, year: 2000, chatId: null, note: '' }
    ], seen: {}, snoozed: {} });
    check('birthdays: leap day falls back to 28 Feb',
      ctx.birthdayOccurrence({ day: 29, month: 2 }, 2027).getDate() === 28);
    ctx.renderBirthdays();
    check('birthdays: upcoming list shows today + age',
      els['birthday-list'].innerHTML.indexOf('Friend') !== -1 &&
      els['birthday-list'].innerHTML.indexOf('turns 30') !== -1);
    ctx.checkBirthdayCelebration();
    check('birthdays: celebration overlay on open',
      els['birthday-overlay'].innerHTML.indexOf('Happy Birthday, Friend!') !== -1 &&
      els['birthday-overlay'].innerHTML.indexOf('Send message') !== -1 &&
      !els['birthday-overlay']._cls.has('hidden'));
    ctx.snoozeBirthday();
    check('birthdays: remind later queues next birthday',
      els['birthday-overlay'].innerHTML.indexOf('Happy Birthday, Second!') !== -1);
    ctx.closeBirthdayCelebration();
    check('birthdays: queue drains and overlay hides',
      els['birthday-overlay']._cls.has('hidden'));
    ctx.checkBirthdayCelebration();
    check('birthdays: handled birthdays do not re-spam same day',
      els['birthday-overlay']._cls.has('hidden'));
    ctx.sendBirthdayWish('bday1');
    check('birthdays: send wish prefills editable draft',
      dm.draft.indexOf('Happy Birthday, Friend!') !== -1 &&
      els['msg-input'].value === dm.draft);
    dm.draft = '';
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
