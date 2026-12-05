// No-connection runtime harness for Ksri (no browser needed).
// Stubs DOM/localStorage, loads firebase-config.js (placeholder) +
// firebase.js + app.js, and checks the boot/auth behaviour when
// Firebase can never be reached: a plain connection error with a
// Retry button, never a demo fallback — and Google-only sign-in.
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
// Force the placeholder config even though the committed config is
// now the real ksri-8974b project — this harness must never try to
// reach Firebase. Real mode is covered by tests/real-harness.js with
// its own fake backend.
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

// firebase.js with placeholder config must settle as NOT ready.
check('placeholder config -> KSRI_FIREBASE_CONFIGURED false', ctx.KSRI_FIREBASE_CONFIGURED === false);
check('firebase settled flag set', ctx.__ksriFirebaseSettled === true);
check('KsriFirebase.ready false (no connection)', ctx.KsriFirebase.ready === false);

// Boot the app (DOMContentLoaded): Firebase never settles, so the
// connection-error screen shows — auth and app stay hidden, and no
// demo content is ever offered.
(listeners['DOMContentLoaded'] || []).forEach((fn) => fn());
check('firebaseReady false after boot', ctx.firebaseReady === false);
check('boot-error shown when Firebase is unreachable', !els['boot-error']._cls.has('hidden'));
check('auth screen hidden behind the boot error', els['auth-screen']._cls.has('hidden'));
check('app screen hidden behind the boot error', els['app-screen']._cls.has('hidden'));
check('boot-loading hidden once the error shows', els['boot-loading']._cls.has('hidden'));

// Firebase becomes ready LATE, while the error is visible: the error
// hides and the sign-in screen shows (no user signed in).
ctx.window.dispatchEvent(new ctx.CustomEvent('ksri-firebase-ready', { detail: { ready: true, configured: true } }));
check('late ready hides the boot error', els['boot-error']._cls.has('hidden'));
check('late ready shows the auth screen', !els['auth-screen']._cls.has('hidden'));
check('late ready shows the Google sign-in step', !els['step-method']._cls.has('hidden'));
check('profile step hidden for a signed-out user', els['step-profile']._cls.has('hidden'));

// Retry: the error is back, init re-runs, ready -> sign-in again.
els['boot-error']._cls.delete('hidden');
els['auth-screen']._cls.add('hidden');
ctx.KsriFirebase.init = () => {
  ctx.KsriFirebase.ready = true;
  ctx.window.dispatchEvent(new ctx.CustomEvent('ksri-firebase-ready', { detail: { ready: true, configured: true } }));
};
ctx.retryBoot();
check('retryBoot hides the error once Firebase answers', els['boot-error']._cls.has('hidden'));
check('retryBoot shows the auth screen once Firebase answers', !els['auth-screen']._cls.has('hidden'));
check('retryBoot shows the Google step', !els['step-method']._cls.has('hidden'));

// Retry that still cannot reach Firebase: the error comes back.
els['boot-error']._cls.delete('hidden');
els['auth-screen']._cls.add('hidden');
ctx.KsriFirebase.init = () => {
  ctx.KsriFirebase.ready = false;
  ctx.window.dispatchEvent(new ctx.CustomEvent('ksri-firebase-ready', { detail: { ready: false, configured: false } }));
};
ctx.retryBoot();
check('retryBoot shows the error again when still unreachable', !els['boot-error']._cls.has('hidden'));
check('auth stays hidden while Firebase is unreachable', els['auth-screen']._cls.has('hidden'));

// Google-only sign-in: with Firebase unreachable the Google button
// says so plainly in the error line — no modal, nobody signed in.
els['modal']._cls.add('hidden');
ctx.firebaseReady = false;
ctx.signInWithGoogleFlow();
check('google with no Firebase sets the connection error', els['id-error'].textContent === "Couldn't reach Ksri — check your connection and try again.");
check('google with no Firebase shows the error', !els['id-error']._cls.has('hidden'));
check('google with no Firebase shows no modal', els['modal']._cls.has('hidden'));
check('google with no Firebase signs nobody in', ctx.state.user === null);

// The served markup itself is Google-only: the Google button is
// there, and no phone/email entry point, OTP step, demo code or mode
// badge exists anywhere reachable.
const indexHtml = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'www', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'www', 'styles.css'), 'utf8');
check('auth screen has the Google button', indexHtml.indexOf('id="google-signin-btn"') !== -1 && indexHtml.indexOf('onclick="signInWithGoogleFlow()"') !== -1);
check('no OTP step element in the markup', indexHtml.indexOf('step-otp') === -1);
check('no mode badge element in the markup', indexHtml.indexOf('mode-badge') === -1);
check('no demo-only gating in the markup', indexHtml.indexOf('demo-only') === -1);
check('no demo escape in the markup', indexHtml.indexOf('demo-escape') === -1);
check('no demo code 123456 in the markup or app source', indexHtml.indexOf('123456') === -1 && appJs.indexOf('123456') === -1);
check('no recaptcha container in the markup', indexHtml.indexOf('recaptcha-container') === -1);
check('no .demo-otp CSS rule', css.indexOf('.demo-otp') === -1);
check('no .mode-badge CSS rule', css.indexOf('.mode-badge') === -1);
check('retryBoot is published for the Retry button', typeof ctx.retryBoot === 'function');
check('signInWithGoogleFlow is published for the Google button', typeof ctx.signInWithGoogleFlow === 'function');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
