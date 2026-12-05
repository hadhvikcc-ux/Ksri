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
  URL: { createObjectURL: (b) => 'blob:fake-' + ((b && b.size) || 0), revokeObjectURL: () => {} },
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
  upsertUserProfile: (p) => { calls.push(['upsertUserProfile', p.displayName, p.email]); return Promise.resolve(); },
  getUserProfile: (uid) => Promise.resolve(uid === 'u2'
    ? { uid: 'u2', displayName: 'Friend', phone: '+918888888888', email: '', avatarColor: '#29B6F6', bio: 'hi' }
    : uid === 'u3' ? { uid: 'u3', displayName: 'Third', phone: '+917777777777', email: '', avatarColor: '#AB47BC', bio: '' }
    : uid === 'u9' ? null // brand-new user: no Firestore profile yet
    : { uid: 'u1', displayName: 'Test User', phone: '+919999999999', email: '', avatarColor: '#25D366', bio: 'Real user' }),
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
    cb([{ _id: 'm1', senderId: 'u2', text: 'Hey from Friend', createdAt: { toMillis: () => Date.now() }, status: 'read', type: 'text' }]);
    return () => {};
  },
  stopAllListeners: () => {},
  sendChatMessage: (chatId, text, extra) => { calls.push(['sendChatMessage', chatId, text, extra && extra.type, extra && extra.fileName ? extra.fileName : '', extra && extra.p2pTransferId ? extra.p2pTransferId : '']); return Promise.resolve(); },
  uploadChatFile: (chatId, file, fileId) => { calls.push(['uploadChatFile', chatId, file.name, fileId]); return Promise.resolve('https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/' + encodeURIComponent('chat-files/' + chatId + '/' + fileId + '/' + file.name)); },
  // ---- Real 1:1 calls (WebRTC signalling) ----
  createCall: (peerUid, type, offer) => { calls.push(['createCall', peerUid, type]); return Promise.resolve('call_123'); },
  answerCall: (callId, answer) => { calls.push(['answerCall', callId, answer && answer.type]); return Promise.resolve(); },
  updateCallOffer: (callId, offer) => { calls.push(['updateCallOffer', callId, offer && offer.type, offer && offer.sdp]); return Promise.resolve(); },
  updateCallAnswer: (callId, answer) => { calls.push(['updateCallAnswer', callId, answer && answer.type, answer && answer.sdp]); return Promise.resolve(); },
  declineCall: (callId) => { calls.push(['declineCall', callId]); return Promise.resolve(); },
  endCall: (callId) => { calls.push(['endCall', callId]); return Promise.resolve(); },
  listenToCall: (callId, cb) => { ctx._callDocCb = cb; return () => {}; },
  listenForIncomingCalls: (cb) => { ctx._incomingCb = cb; return () => {}; },
  sendIceCandidate: (callId, candidate) => { calls.push(['sendIceCandidate', callId]); return Promise.resolve(true); },
  listenToIceCandidates: (callId, cb) => { ctx._iceCb = cb; return () => {}; },
  // ---- Direct (P2P) file transfers (WebRTC data channel) ----
  // Transfer ids increment so a test can run several transfers.
  createTransfer: (toUid, chatId, meta) => { calls.push(['createTransfer', toUid, chatId, meta && meta.fileName]); return Promise.resolve('tr_' + (calls.filter((c) => c[0] === 'createTransfer').length)); },
  updateTransferOffer: (transferId, offer) => { calls.push(['updateTransferOffer', transferId, offer && offer.type]); return Promise.resolve(); },
  answerTransfer: (transferId, answer) => { calls.push(['answerTransfer', transferId, answer && answer.type]); return Promise.resolve(); },
  declineTransfer: (transferId) => { calls.push(['declineTransfer', transferId]); return Promise.resolve(); },
  endTransfer: (transferId, status) => { calls.push(['endTransfer', transferId, status]); return Promise.resolve(); },
  listenToTransfer: (transferId, cb) => { ctx._transferDocCb = cb; return () => {}; },
  listenForIncomingTransfers: (cb) => { ctx._incomingTransferCb = cb; return () => {}; },
  sendTransferCandidate: (transferId, candidate) => { calls.push(['sendTransferCandidate', transferId]); return Promise.resolve(true); },
  listenToTransferCandidates: (transferId, cb) => { ctx._transferCandCb = cb; return () => {}; },
  // ---- Real group calls (mesh WebRTC signalling) ----
  createGroupCall: (opts) => { calls.push(['createGroupCall', opts.groupName, opts.type, opts.participants && opts.participants.length]); return Promise.resolve('gcall_1'); },
  updateGroupCallMember: (groupCallId, uid, state) => { calls.push(['updateGroupCallMember', groupCallId, uid, state]); return Promise.resolve(); },
  endGroupCall: (groupCallId) => { calls.push(['endGroupCall', groupCallId]); return Promise.resolve(); },
  listenToGroupCall: (groupCallId, cb) => { ctx._groupCallCb = cb; return () => {}; },
  listenForIncomingGroupCalls: (cb) => { ctx._incomingGroupCb = cb; return () => {}; },
  createGroupPair: (groupCallId, pairId, fromUid, toUid, offer) => { calls.push(['createGroupPair', groupCallId, pairId, fromUid, toUid, offer && offer.type]); return Promise.resolve(); },
  answerGroupPair: (groupCallId, pairId, answer) => { calls.push(['answerGroupPair', groupCallId, pairId, answer && answer.type]); return Promise.resolve(); },
  listenToGroupPairs: (groupCallId, cb) => { ctx._groupPairsCb = cb; return () => {}; },
  sendGroupPairCandidate: (groupCallId, pairId, candidate) => { calls.push(['sendGroupPairCandidate', groupCallId, pairId]); return Promise.resolve(true); },
  listenToGroupPairCandidates: (groupCallId, pairId, cb) => { ctx._groupPairCandCb = ctx._groupPairCandCb || {}; ctx._groupPairCandCb[pairId] = cb; return () => {}; },
  markChatRead: (chatId) => { calls.push(['markChatRead', chatId]); return Promise.resolve(); },
  setTyping: () => {},
  reactToMessage: () => Promise.resolve(),
  editMessage: () => Promise.resolve(),
  deleteMessageForEveryone: () => Promise.resolve(),
  deleteMessageForMe: () => Promise.resolve(),
  updateMessageFields: (chatId, msgId, patch) => { calls.push(['updateMessageFields', chatId, msgId, patch]); return Promise.resolve(); },
};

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
  const fakeKA = {
    start: () => { kaCalls.push('start'); return Promise.resolve({ alreadyRunning: false }); },
    stop: () => { kaCalls.push('stop'); return Promise.resolve({}); },
    isRunning: () => Promise.resolve({ running: kaCalls[kaCalls.length - 1] === 'start' })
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
      if (urls.indexOf('openrelay') !== -1) cands.push('candidate:3 1 udp 41885439 198.51.100.7 7000 typ relay generation 0');
      if (urls.indexOf('matrix.org') !== -1) cands.push('candidate:4 1 udp 41885439 198.51.100.8 7001 typ relay generation 0');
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
  check('diagnostics finds the OpenRelay relay', diag && diag.openrelay === true);
  check('diagnostics finds the Matrix relay', diag && diag.matrix === true);
  check('diagnostics shows its results on screen', !els['modal']._cls.has('hidden') && (els['modal-card'].innerHTML || '').indexOf('Call connection test') !== -1);
  ctx.closeModal();
  ctx.RTCPeerConnection = SavedPC;
  // ---- Own relay (Metered) ----
  // With the app name + API key configured, the app fetches fresh
  // TURN credentials and uses them first; without them it falls back
  // to the public relays.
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
  // A failed fetch leaves the public relays in place.
  ctx.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve([]) });
  ctx.meteredIceServers = null;
  const meteredFail = await ctx.fetchMeteredIceServers();
  check('failed metered fetch resolves null', meteredFail === null);
  check('calls still work with the public relays', ctx.newPeerConnection().config.iceServers.some((s) => s.urls === 'turn:openrelay.metered.ca:80'));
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
  check('peer connection includes an OpenRelay TURN relay', iceServers.some((s) => (s.urls || '').indexOf('turn:openrelay.metered.ca:80') === 0 && s.username === 'openrelayproject' && s.credential === 'openrelayproject'));
  check('peer connection includes a TLS TURN relay', iceServers.some((s) => (s.urls || '').indexOf('turns:openrelay.metered.ca:443') === 0 && s.username === 'openrelayproject' && s.credential === 'openrelayproject'));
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
    stop() { this.stopped = true; }
  };
  const fakeCanvasStream = {
    getTracks: () => [canvasTrack],
    getVideoTracks: () => [canvasTrack],
    requestFrameCalls: 0,
    requestFrame() { this.requestFrameCalls++; }
  };
  const fakeCanvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage: (img, x, y, w, h) => { canvasDraws.push([img, w, h]); } }),
    captureStream: () => fakeCanvasStream
  };
  const origCreateElement = ctx.document.createElement;
  ctx.document.createElement = (tag) => (tag === 'canvas' ? fakeCanvas : origCreateElement(tag));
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
  // A frame from the plugin paints onto the canvas and becomes a
  // video frame (requestFrame, one per JPEG).
  nativePlugin.listeners.screenFrame[0]({ data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' });
  await sleep(10);
  check('plugin frame painted onto the canvas', canvasDraws.length === 1 && canvasDraws[0][1] === 640 && canvasDraws[0][2] === 360);
  check('painted frame requested as a video frame', fakeCanvasStream.requestFrameCalls === 1);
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
  ctx.document.createElement = origCreateElement;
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
  // Small photo: sent straight through to Firestore as an image message.
  const sentBefore = calls.filter((c) => c[0] === 'sendChatMessage' && c[3] === 'image').length;
  ctx.attachPhoto({ target: { files: [{ _dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(100) }], value: 'x' } });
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
  check('group peer connection carries the TURN relay', (pcU1.config.iceServers || []).some((s) => (s.urls || '').indexOf('turn:openrelay.metered.ca:80') === 0));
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

  // Ringing is not a media failure: nobody joins within 45s (60ms here).
  ctx.KSRI_RING_TIMEOUT_MS = 60;
  ctx.startRealGroupCall(groupChat, 'voice');
  await sleep(20);
  check('second group call ringing', ctx.realGroupCall !== null);
  await sleep(150);
  check('unanswered group call ends after the ring timeout', ctx.realGroupCall === null);
  check('unanswered group call says No answer plainly', (els['toast'].textContent || '').indexOf('No answer') !== -1);
  check('unanswered group call ends the Firestore doc', calls.filter((c) => c[0] === 'endGroupCall').length >= 2);
  check('unanswered group call logged as missed', ctx.state.calls[0].duration === 'Missed');
  delete ctx.KSRI_RING_TIMEOUT_MS;

  // Incoming: prompt, join the mesh, host ends for everyone.
  const incGroupDoc = (id, members) => ({ _id: id, hostUid: 'u1', groupChatId: 'g1', groupName: 'Test Group', type: 'voice', status: 'ringing', participants: ['u1', 'u2', 'u3'], members });
  ctx._incomingGroupCb([incGroupDoc('gcall_9', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  check('incoming group call prompt shown', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming group voice call') !== -1);
  check('incoming group call rings', ctx.ringtoneKind === 'incoming');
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
  // Unanswered for 45s (shortened here): ring stops, marked declined, Missed.
  ctx.KSRI_INCOMING_RING_TIMEOUT_MS = 60;
  ctx._incomingGroupCb([incGroupDoc('gcall_12', { u1: 'joined', u2: 'ringing', u3: 'ringing' })]);
  await sleep(10);
  check('timeout test incoming group rings', ctx.ringtoneKind === 'incoming');
  await sleep(150);
  check('unanswered incoming group stops ringing', ctx.ringtoneKind === null);
  check('unanswered incoming group dismissed', els['call-screen']._cls.has('hidden'));
  check('unanswered incoming group marked declined', calls.some((c) => c[0] === 'updateGroupCallMember' && c[1] === 'gcall_12' && c[2] === 'u2' && c[3] === 'declined'));
  check('unanswered incoming group logged as missed', ctx.state.calls[0].dir === 'missed');
  delete ctx.KSRI_INCOMING_RING_TIMEOUT_MS;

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
  check('stale heartbeat is not online', ctx.isProfileOnline({ online: true, lastSeen: Date.now() - 300000 }) === false);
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
    { _id: 'm-p2p1', senderId: ctx.myUid(), text: 'big-video.mp4', createdAt: { toMillis: () => Date.now() }, status: 'sent', type: 'file', fileName: 'big-video.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', p2pTransferId: 'tr_1', p2pStatus: 'sending' }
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
  // Let the rest flow: the gated second chunk releases, then the
  // transfer runs to completion on both sides.
  releaseSecond();
  await sleep(150);
  check('receiver got every byte', receiverT.received === 3000000);
  check('receiver saved the file to Documents/Ksri', calls.some((c) => c[0] === 'fsWriteFile' && c[1] === 'Ksri/big-video.mp4' && c[2] === 'DOCUMENTS'));
  check('transfer marked done', calls.some((c) => c[0] === 'endTransfer' && c[1] === 'tr_1' && c[2] === 'done'));
  check('sender marks the message delivered', calls.some((c) => c[0] === 'updateMessageFields' && c[2] === 'm-p2p1' && c[3] && c[3].p2pStatus === 'delivered'));
  check('received file plays in the chat from its blob', (els['messages'].innerHTML || '').indexOf('<video') !== -1 && (els['messages'].innerHTML || '').indexOf('blob:fake-3000000') !== -1);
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
  // A big file in a real group chat is refused plainly — 1:1 only.
  ctx.state.chats.push({ id: 'g-real', name: 'Family', color: '#BC6C4A', real: true, isGroup: true, participants: ['u1', 'u2'], messages: [], unread: 0 });
  ctx.currentChatId = 'g-real';
  ctx.attachFile({ target: { files: [makeP2pFile('group-video.mp4', 3000000, 'video/mp4')], value: 'x' } });
  await sleep(10);
  check('big file in a group refused plainly', (els['toast'].textContent || '').indexOf('too large to send in a group') !== -1);
  check('big file in a group starts no transfer', calls.filter((c) => c[0] === 'createTransfer').length === 3);
  ctx.currentChatId = 'dm_u1_u2';

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
