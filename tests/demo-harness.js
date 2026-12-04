// Demo-mode runtime harness for Ksri (no browser needed).
// Stubs DOM/localStorage, loads firebase-config.js + firebase.js +
// app.js, boots the app, and walks the demo sign-up flow.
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

function makeEl(id) {
  const cls = new Set();
  return {
    id, value: '', textContent: '', innerHTML: '',
    style: {}, dataset: {},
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
const ctx = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Date, JSON, Math, Object, Array, Promise, RegExp, Error,
  navigator: {},
  location: { href: 'file://' + path.join(__dirname, '..', 'www', 'index.html') },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  },
  CustomEvent: function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; },
  // Fake FileReader for attachFile tests: files carry a _dataUrl.
  FileReader: function () { this.readAsDataURL = (f) => { this.result = f._dataUrl || ''; if (this.onload) this.onload(); }; },
};
ctx.window = ctx;
ctx.document = {
  getElementById: (id) => {
    if (!els[id]) els[id] = makeEl(id);
    return els[id];
  },
  querySelectorAll: () => [],
  querySelector: () => null,
  createElement: () => makeEl('created'),
  addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  documentElement: { style: {} },
  body: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } }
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
// This harness tests DEMO mode, so force the placeholder config even
// though the committed config is now the real ksri-8974b project — the
// harness must not try to reach Firebase. Real mode is covered by
// tests/real-harness.js with its own fake backend.
ctx.KSRI_FIREBASE_CONFIG = {
  apiKey: 'PASTE_YOUR_API_KEY_HERE',
  authDomain: 'PASTE_YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'PASTE_YOUR_PROJECT_ID',
  storageBucket: 'PASTE_YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'PASTE_YOUR_SENDER_ID',
  appId: 'PASTE_YOUR_APP_ID'
};
ctx.KSRI_FIREBASE_CONFIGURED = false;
run('www/firebase.js');
run('www/app.js');

// firebase.js with placeholder config must settle as NOT ready (demo mode).
check('placeholder config -> KSRI_FIREBASE_CONFIGURED false', ctx.KSRI_FIREBASE_CONFIGURED === false);
check('firebase settled flag set', ctx.__ksriFirebaseSettled === true);
check('KsriFirebase.ready false (demo mode)', ctx.KsriFirebase.ready === false);

// Boot the app (DOMContentLoaded).
(listeners['DOMContentLoaded'] || []).forEach((fn) => fn());
check('firebaseReady false after boot', ctx.firebaseReady === false);
check('realMode false after boot', ctx.realMode === false);
check('auth screen shown (not hidden)', !els['auth-screen']._cls.has('hidden'));
check('mode badge says Demo mode', (els['mode-badge'].textContent || '').indexOf('Demo mode') !== -1);

// Demo sign-up: empty input -> sendOtp must advance to OTP step.
ctx.sendOtp();
check('sendOtp advances to OTP step', els['step-otp'] && !els['step-otp']._cls.has('hidden'));
check('demo OTP shown is 123456', els['demo-otp'] && els['demo-otp'].textContent === '123456');
check('demo OTP note says no SMS is sent', (els['otp-note'].textContent || '').indexOf('No SMS is sent') !== -1);
// Verify with the demo code -> profile step.
els['otp-input'].value = '123456';
ctx.verifyOtp();
check('verifyOtp(123456) advances to profile step', els['step-profile'] && !els['step-profile']._cls.has('hidden'));
// Wrong code stays on OTP step with error.
ctx.showStep('step-otp');
els['otp-input'].value = '000000';
ctx.verifyOtp();
check('wrong code shows error', els['otp-error'] && !els['otp-error']._cls.has('hidden'));
// Finish registration.
els['otp-input'].value = '123456';
ctx.verifyOtp();
ctx.document.getElementById('profile-name').value = 'Hadhvik';
ctx.document.getElementById('profile-bio').value = 'Testing';
ctx.finishRegistration();
check('user registered', ctx.state.user && ctx.state.user.name === 'Hadhvik');
check('app screen shown after registration', !els['app-screen']._cls.has('hidden'));
check('demo chats rendered (10 seeded)', Array.isArray(ctx.state.chats) && ctx.state.chats.length === 10);
check('state saved to localStorage', !!store['ksri_v1']);

// Send a demo message in the first chat; simulated reply arrives.
const chatId = ctx.state.chats[0].id;
ctx.openChat(chatId);
els['msg-input'].value = 'Hello demo';
const before = ctx.getChat(chatId).messages.length;
ctx.sendMessage();
check('demo message sent locally', ctx.getChat(chatId).messages.length === before + 1);

// File attachments in demo mode: a small file goes inline and renders;
// a large file is refused plainly (no Storage in demo mode, no faked upload).
const fileBefore = ctx.getChat(chatId).messages.length;
ctx.attachFile({ target: { files: [{ name: 'notes.pdf', size: 2000, type: 'application/pdf', _dataUrl: 'data:application/pdf;base64,JVBERi0=' }], value: 'x' } });
check('demo small pdf sent inline', ctx.getChat(chatId).messages.length === fileBefore + 1 && ctx.getChat(chatId).messages[ctx.getChat(chatId).messages.length - 1].type === 'file');
ctx.renderMessages();
check('demo file message renders a card', (els['messages'].innerHTML || '').indexOf('notes.pdf') !== -1 && (els['messages'].innerHTML || '').indexOf('Save file') !== -1);
ctx.attachFile({ target: { files: [{ name: 'big.pdf', size: 3000000, type: 'application/pdf' }], value: 'x' } });
check('demo large file explains it needs the real app', (els['toast'].textContent || '').indexOf('real app') !== -1);
check('demo large file not sent', ctx.getChat(chatId).messages.length === fileBefore + 1);
// A small video is sent as a video message and renders a player.
ctx.attachFile({ target: { files: [{ name: 'clip.mp4', size: 1000, type: 'video/mp4', _dataUrl: 'data:video/mp4;base64,AAAA' }], value: 'x' } });
check('demo small video sent as video message', ctx.getChat(chatId).messages[ctx.getChat(chatId).messages.length - 1].type === 'video');
ctx.renderMessages();
check('demo video message shows a player', (els['messages'].innerHTML || '').indexOf('<video') !== -1);
check('demo auto-save toggle defaults on', ctx.state.settings.autoSaveAttachments === true);

// Settings mode row reflects demo mode.
ctx.renderSettings();
check('settings mentions Demo mode', (els['settings-list'].innerHTML || '').indexOf('Demo mode') !== -1);

// Logout asks for confirmation (in-page modal), then returns to auth screen.
ctx.logout();
check('logout asks for confirmation', !els['modal']._cls.has('hidden'));
ctx.ksriConfirmYes();
check('logout clears user', ctx.state.user === null);
check('auth screen shown after logout', !els['auth-screen']._cls.has('hidden'));

// Google sign-in in demo mode: never fakes an account — it explains
// Google needs the real app and offers the demo account instead.
ctx.signInWithGoogleFlow();
check('demo google explains instead of faking', !els['modal']._cls.has('hidden') && (els['modal-card'].innerHTML || '').indexOf('needs the real app') !== -1);
check('demo google does not sign anyone in', ctx.state.user === null);
ctx.closeModal();

// Demo calls stay simulated (no Firebase, no WebRTC) — the call screen
// still works end to end and logs history.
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
ctx.AudioContext = FakeAudioContext;
ctx.navigator.vibrate = (p) => { vibrateCalls.push(p); return true; };
ctx.startCall('Rahul Sharma', 'voice');
check('demo call shows simulated call screen', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Calling') !== -1);
check('demo outgoing call plays the ringback tone', ctx.ringtoneKind === 'ringback' && !!ctx.ringtoneCtx && ctx.ringtoneCtx.createdOscs.some((o) => o.frequency.value === 440));
ctx.endCall('Rahul Sharma', 'voice');
check('demo call ends and adds history', els['call-screen']._cls.has('hidden') && ctx.state.calls[0].name === 'Rahul Sharma' && ctx.state.calls[0].dir === 'outgoing');
check('demo end stops the ringtone', ctx.ringtoneKind === null && ctx.ringtoneCtx.createdOscs.every((o) => o.stopped));

// Incoming demo call rings (double-ring + vibration); accept stops it
// and dials out with the ringback; decline stops it and logs Missed.
const oscsBefore = ctx.ringtoneCtx.createdOscs.length;
ctx.simulateIncomingCall();
check('demo incoming call shows prompt', !els['call-screen']._cls.has('hidden') && (els['call-screen'].innerHTML || '').indexOf('Incoming voice call') !== -1);
check('demo incoming call rings two tones', ctx.ringtoneKind === 'incoming' && ctx.ringtoneCtx.createdOscs.length === oscsBefore + 2 && ctx.ringtoneCtx.createdOscs.slice(-2).map((o) => o.frequency.value).join(',') === '880,1320');
check('demo incoming call vibrates', vibrateCalls.some((p) => Array.isArray(p) && p.join(',') === '400,400,400,2000'));
ctx.acceptCall('Rahul Sharma');
check('demo accept stops the incoming ring and starts ringback', ctx.ringtoneKind === 'ringback');
ctx.endCall('Rahul Sharma', 'voice');
check('demo end after accept stops the ringback', ctx.ringtoneKind === null);
ctx.simulateIncomingCall();
ctx.declineCall();
check('demo decline stops the ring and logs missed', ctx.ringtoneKind === null && ctx.state.calls[0].dir === 'missed');

// Call screen Speaker button: its onclick is toast('Speaker on 🔊'),
// so toast must be a published global in sandboxed hosting —
// otherwise the button throws "toast is not defined" and does nothing.
ctx.startCall('Rahul Sharma', 'voice');
check('demo call screen has a Speaker button', (els['call-screen'].innerHTML || '').indexOf('Speaker') !== -1);
check('Speaker button calls toast', (els['call-screen'].innerHTML || '').indexOf("toast('Speaker on") !== -1);
check('Speaker handler (toast) is callable', typeof ctx.toast === 'function');
ctx.toast('Speaker on 🔊');
check('Speaker toast shows', els['toast'] && els['toast'].textContent === 'Speaker on 🔊');
ctx.endCall('Rahul Sharma', 'voice');

// Demo camera flip: the video call screen has a Flip button, and
// flipping swaps the simulated preview between front and back.
ctx.startCall('Rahul Sharma', 'video');
check('demo video call has a Flip button', (els['call-screen'].innerHTML || '').indexOf('flipDemoCallCamera') !== -1);
ctx.flipDemoCallCamera();
check('demo flip shows the back camera preview', els['demo-video-preview'] && (els['demo-video-preview'].innerHTML || '').indexOf('Back camera preview') !== -1);
check('demo flip toasts Back camera', els['toast'] && (els['toast'].textContent || '').indexOf('Back camera') !== -1);
ctx.flipDemoCallCamera();
check('demo flip back shows the front preview', els['demo-video-preview'] && (els['demo-video-preview'].innerHTML || '').indexOf('Your video preview') !== -1);
// In-call chat on the demo call: Chat button opens the floating
// window for the call's chat, the call keeps going underneath, and
// closing the window returns to the call.
check('demo call screen has a Chat button', (els['call-screen'].innerHTML || '').indexOf('openInCallChat()') !== -1);
ctx.openInCallChat();
check('demo in-call chat opens the floating window', !els['float-window']._cls.has('hidden') && ctx.floatChatId === 'c-rahul');
check('demo in-call chat does not end the call', !els['call-screen']._cls.has('hidden'));
els['float-input'].value = 'talking while calling';
ctx.sendFloatMessage();
check('demo in-call chat sends locally', ctx.getChat('c-rahul').messages.some((m) => m.text === 'talking while calling'));
check('demo in-call chat shows the sent message', (els['float-messages'].innerHTML || '').indexOf('talking while calling') !== -1);
// A URL in a demo message renders as a tappable link.
ctx.getChat('c-rahul').messages.push({ id: 'm-demo-url', from: 'u2', text: 'see https://example.com/demo', time: Date.now(), ticks: 2 });
ctx.renderFloatMessages();
check('demo message URL renders as a link', (els['float-messages'].innerHTML || '').indexOf('href="https://example.com/demo"') !== -1);
ctx.closeFloatingChat();
check('closing demo in-call chat shows the call again', !els['call-screen']._cls.has('hidden'));
// Floating the demo call: the small window appears, the call keeps
// going, Back restores it, and ending from the float ends the call.
check('demo call screen has a Float button', (els['call-screen'].innerHTML || '').indexOf('floatCall()') !== -1);
ctx.floatCall();
check('demo float hides the call screen and shows the window', els['call-screen']._cls.has('hidden') && !els['call-float']._cls.has('hidden'));
check('demo float shows the caller name', (els['call-float-name'].textContent || '') === 'Rahul Sharma');
check('demo float shows the voice strip (no real stream)', !els['call-float-voice']._cls.has('hidden'));
ctx.callFloatDragStart({ clientX: 300, clientY: 200, preventDefault: function () {} });
(listeners['pointermove'] || []).forEach(function (fn) { fn({ clientX: 320, clientY: 230 }); });
check('dragging moves the demo floating call window', els['call-float'].style.left === '20px' && els['call-float'].style.top === '30px');
(listeners['pointerup'] || []).forEach(function (fn) { fn({}); });
ctx.closeModal();
ctx.handleBackButton();
check('back restores the demo call screen', !els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden'));
ctx.floatCall();
ctx.endCallFromFloat();
check('ending the demo call from the float ends it', els['call-screen']._cls.has('hidden') && els['call-float']._cls.has('hidden') && ctx.state.calls[0].name === 'Rahul Sharma');
ctx.endCall('Rahul Sharma', 'video');

// Ringtone off: the prompt still shows, but nothing rings.
ctx.toggleRingtone();
check('ringtone toggle turns off', ctx.state.settings.ringtone === false);
const silentBefore = ctx.ringtoneCtx.createdOscs.length;
ctx.simulateIncomingCall();
check('ringtone off: incoming prompt shows but stays silent', !els['call-screen']._cls.has('hidden') && ctx.ringtoneKind === null && ctx.ringtoneCtx.createdOscs.length === silentBefore);
ctx.declineCall();
ctx.toggleRingtone();
check('ringtone toggle turns back on', ctx.state.settings.ringtone === true);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
