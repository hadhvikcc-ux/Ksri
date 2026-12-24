/* ============================================================
   Ksri Elder mode — www/elder-mode.js
   (docs/ELDER_MODE.md)

   One switch for older / low-vision users: extra-large text,
   big tap targets, high contrast, and a simplified home where
   non-essential navigation is hidden. Plus read-aloud for a
   message, through the same speech path Learning uses.

   How it works, and its limits — stated plainly:
   - Persisted in its own localStorage key, ksri_elder_mode_v1
     ({enabled: true|false}), separate from ksri_v1 like the
     sticker store, so toggling never re-serialises every chat
     and the setting can travel in a complete backup
     (www/backup-complete.js includes this key).
   - apply() toggles the `elder-mode` class on <body> and
     injects ONE <style> element (id ksri-elder-mode-style)
     whose rules are all scoped under body.elder-mode. Turning
     Elder mode off removes the class; the style element stays
     but matches nothing. No app CSS file is edited and no DOM
     node is ever removed — simplified home is display:none via
     the [data-elder-hide] attribute the coordinator puts on
     non-essential nav, so turning the mode off restores the
     exact same screen, state and listeners.
   - Text: 22px base (the app's own Font size setting tops out
     at 18px in applyFontSize), the --fs-* scale bumped, and
     the small/tiny helper classes raised so captions and
     timestamps stay readable. This is CSS scaling of the
     existing layout, not a separate elder UI: very long
     labels may wrap to two lines, which is intended.
   - Tap targets: buttons, menu items, settings rows, chat
     rows and nav pills get a 56px minimum height (and nav
     pills a 56px minimum width).
   - Contrast: the theme variables are overridden to near-
     black on white in light mode and white on black in dark
     mode (body.dark.elder-mode), muted text darkened/lightened
     to stay legible, borders strengthened, focus outlines
     thickened. Chat wallpaper / bubble colours the user picked
     are not repainted beyond the text variables.
   - Read aloud: readAloud(text, deps) prefers deps.speak —
     the coordinator passes speakLearningText from app.js, so
     the native-TTS-first, WebView-second order (the phone's
     WebView has no usable speechSynthesis) is preserved.
     Without deps.speak it tries window.speechSynthesis
     directly. When neither can speak it returns false and
     says nothing itself; the caller shows the honest toast.
     It never pretends speech happened.

   Load order: before app.js (like global-search.js). On load
   in a browser it applies the persisted setting immediately,
   so a restart comes up already in Elder mode; the
   coordinator still calls apply() after a backup restore.
   In Node it is inert until called with injected deps.

   Browser:  window.KsriElderMode
   Node:     const EM = require('./elder-mode.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_elder_mode_v1';
  var BODY_CLASS = 'elder-mode';
  var STYLE_ID = 'ksri-elder-mode-style';
  var TOGGLE_ACTION = 'elder-mode-toggle';
  var READ_ALOUD_ACTION = 'elder-read-aloud';

  var COPY = {
    label: 'Elder mode',
    on: 'Extra-large text, big buttons, simpler home screen',
    off: 'Extra-large text, big buttons and a simpler home screen',
    readAloud: 'Read aloud',
    noAudio: 'Audio is not available on this device, so this ' +
      'message cannot be read aloud.'
  };

  /* All rules scoped under body.elder-mode: with the class off
     this stylesheet changes nothing. Sizes are deliberately
     absolute px (not rem) so the app's Font size setting,
     which sets documentElement.style.fontSize, cannot shrink
     Elder mode back down. */
  var CSS = [
    'body.elder-mode{font-size:22px;line-height:1.5;',
    /* Accent darkened for elder mode: the brand #BC6C4A is only
       ~3.9:1 against white; #8A4A2B is ~6.8:1 both as button
       background under white text and as text on white. */
    '  --green:#8A4A2B;--green-dark:#5E2F18;',
    '  --text:#000000;--muted:#333333;--bg:#ffffff;--card:#ffffff;',
    '  --card-hi:#ffffff;--border:#555555;--input-bg:#ffffff;',
    '  --bubble-in:#ffffff;--bubble-in-hi:#ffffff;',
    '  --bubble-out:#ffe0b2;--bubble-out-hi:#ffe0b2;',
    '  --chat-bg:#ffffff;--nav:#ffffff;--danger:#8f1d00;',
    '  --fs-11:15px;--fs-12:16px;--fs-13:18px;--fs-15:20px;',
    '  --fs-17:22px;--fs-20:26px;--fs-28:34px;--fs-34:40px;--fs-40:46px}',
    /* Dark elder accent: #B95A38 is ~4.6:1 against both white
       (button text on it) and black (it as text on the page). */
    'body.dark.elder-mode{--green:#B95A38;',
    '  --text:#ffffff;--muted:#e0e0e0;',
    '  --bg:#000000;--card:#000000;--card-hi:#111111;',
    '  --border:#bbbbbb;--input-bg:#000000;--bubble-in:#111111;',
    '  --bubble-in-hi:#111111;--bubble-out:#4a2c00;',
    '  --bubble-out-hi:#4a2c00;--chat-bg:#000000;--nav:#000000;',
    '  --danger:#ffb59d}',
    'body.elder-mode .small{font-size:18px !important}',
    'body.elder-mode .tiny{font-size:16px !important}',
    'body.elder-mode .muted{color:var(--muted)}',
    'body.elder-mode button,body.elder-mode .menu-item,',
    'body.elder-mode .settings-row,body.elder-mode .row,',
    'body.elder-mode .chip,body.elder-mode .icon-btn,',
    'body.elder-mode input,body.elder-mode textarea,',
    'body.elder-mode select{min-height:56px;font-size:20px}',
    'body.elder-mode .pill-btn{min-height:56px;min-width:56px}',
    'body.elder-mode .settings-row .lbl{font-size:22px}',
    'body.elder-mode .settings-row .val{font-size:18px}',
    'body.elder-mode .row .name{font-size:22px}',
    'body.elder-mode .row .sub{font-size:19px}',
    'body.elder-mode .row .time{font-size:16px}',
    'body.elder-mode .toggle{width:64px;height:38px}',
    'body.elder-mode .toggle::after{width:30px;height:30px}',
    'body.elder-mode .toggle.on::after{left:31px}',
    'body.elder-mode .ic{width:26px;height:26px}',
    'body.elder-mode :focus-visible{outline:3px solid var(--text);',
    '  outline-offset:2px}',
    /* Simplified home: coordinator tags non-essential nav with
       data-elder-hide. Hidden, never removed — the nodes, their
       state and their listeners all survive toggling. */
    'body.elder-mode [data-elder-hide]{display:none !important}'
  ].join('\n');

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }

  function esc(s) {
    if (global && typeof global.esc === 'function') return global.esc(s);
    return str(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function storageOf(deps) {
    var d = isObj(deps) ? deps : {};
    if (d.storage && typeof d.storage.getItem === 'function') return d.storage;
    if (d.localStorage && typeof d.localStorage.getItem === 'function') {
      return d.localStorage;
    }
    try {
      if (global && global.localStorage) return global.localStorage;
    } catch (e) { /* blocked storage */ }
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) { /* blocked storage */ }
    return null;
  }

  function documentOf(deps) {
    var d = isObj(deps) ? deps : {};
    if (d.document) return d.document;
    if (global && global.document) return global.document;
    return (typeof document !== 'undefined') ? document : null;
  }

  /* ---------------- persisted setting ---------------- */

  /* isEnabled(deps?) -> boolean. Corrupt/absent storage reads
     as off; Elder mode must never break boot. */
  function isEnabled(deps) {
    try {
      var store = storageOf(deps);
      var raw = store ? store.getItem(STORAGE_KEY) : null;
      if (!raw) return false;
      var parsed = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      return !!(parsed && parsed.enabled === true);
    } catch (e) { return false; }
  }

  /* setEnabled(on, deps?) -> boolean (the new state).
     Persists {enabled} and applies immediately. If storage is
     full/blocked the mode still applies for this session and
     the return value says what is now on screen; persistence
     failure is not hidden from a caller that re-reads
     isEnabled(). */
  function setEnabled(on, deps) {
    var enabled = !!on;
    try {
      var store = storageOf(deps);
      if (store) {
        store.setItem(STORAGE_KEY, JSON.stringify({ enabled: enabled }));
      }
    } catch (e) { /* session-only, apply() below still runs */ }
    apply(deps, enabled);
    return enabled;
  }

  function toggle(deps) {
    return setEnabled(!isEnabled(deps), deps);
  }

  /* ---------------- applying the mode ---------------- */

  function ensureStyle(doc) {
    if (!doc || typeof doc.createElement !== 'function') return false;
    if (typeof doc.getElementById === 'function' &&
        doc.getElementById(STYLE_ID)) {
      return true; /* injected once, never duplicated */
    }
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    var parent = doc.head || doc.body;
    if (!parent || typeof parent.appendChild !== 'function') return false;
    parent.appendChild(style);
    return true;
  }

  /* apply(deps?, enabledOverride?) -> boolean enabled, or
     false when there is no document/body to apply to (Node,
     or a script running before <body> exists — the load-time
     hook below retries on DOMContentLoaded). */
  function apply(deps, enabledOverride) {
    var doc = documentOf(deps);
    if (!doc || !doc.body || !doc.body.classList) return false;
    var enabled = (typeof enabledOverride === 'boolean')
      ? enabledOverride : isEnabled(deps);
    ensureStyle(doc);
    doc.body.classList.toggle(BODY_CLASS, enabled);
    return enabled;
  }

  /* ---------------- render helper ---------------- */

  /* renderToggle(enabled?) -> settings-row HTML with the app's
     existing .toggle switch. The coordinator wires clicks on
     [data-action="elder-mode-toggle"] (delegated, like
     global-search) or calls toggle() from its own handler and
     re-renders settings. No inline onclick. */
  function renderToggle(enabled) {
    var on = (typeof enabled === 'boolean') ? enabled : isEnabled();
    return '<div class="settings-row elder-mode-row" role="switch" ' +
      'tabindex="0" aria-checked="' + on + '" ' +
      'aria-label="' + esc(COPY.label) + '" ' +
      'data-action="' + TOGGLE_ACTION + '" data-enabled="' + on + '">' +
      '<div><div class="lbl">' + esc(COPY.label) + '</div>' +
      '<div class="val">' + esc(on ? COPY.on : COPY.off) + '</div></div>' +
      '<div class="toggle' + (on ? ' on' : '') + '"></div></div>';
  }

  /* ---------------- read aloud ---------------- */

  /* readAloud(text, deps?) -> boolean
     True only when speech was actually handed to an engine.
     deps.speak (coordinator: speakLearningText) is preferred —
     it owns the native-TTS-first order and its own honest
     toast when no engine exists, so a provided speak that does
     not throw / return false counts as handed off. Without it,
     window.speechSynthesis is tried directly: no synth, no
     utterance constructor, or an empty voice list (the
     WebView case app.js already treats as unavailable) all
     return false. Empty text returns false. */
  function readAloud(text, deps) {
    var d = isObj(deps) ? deps : {};
    var clean = str(text).replace(/\s+/g, ' ').trim();
    if (!clean) return false;

    if (typeof d.speak === 'function') {
      try { return d.speak(clean) !== false; }
      catch (e) { return false; }
    }

    var synth = d.speechSynthesis ||
      (global && global.speechSynthesis) || null;
    var Utterance = d.utteranceCtor ||
      (global && global.SpeechSynthesisUtterance) ||
      (typeof SpeechSynthesisUtterance !== 'undefined'
        ? SpeechSynthesisUtterance : null);
    if (!synth || typeof synth.speak !== 'function' || !Utterance) {
      return false;
    }
    try {
      if (typeof synth.getVoices === 'function') {
        var voices = synth.getVoices() || [];
        if (!voices.length) return false; /* no usable engine */
      }
      if (typeof synth.cancel === 'function') synth.cancel();
      var u = new Utterance(clean);
      u.lang = str(d.lang) || 'en-US';
      u.rate = (typeof d.rate === 'number' && d.rate > 0) ? d.rate : 0.9;
      synth.speak(u);
      return true;
    } catch (e) { return false; }
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    BODY_CLASS: BODY_CLASS,
    STYLE_ID: STYLE_ID,
    TOGGLE_ACTION: TOGGLE_ACTION,
    READ_ALOUD_ACTION: READ_ALOUD_ACTION,
    COPY: COPY,
    CSS: CSS,
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    toggle: toggle,
    apply: apply,
    renderToggle: renderToggle,
    readAloud: readAloud,
    esc: esc
  };
  global.KsriElderMode = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  /* Come up in Elder mode on restart without waiting for the
     coordinator. Guarded so Node/tests stay inert. */
  try {
    var doc = documentOf(null);
    if (doc && doc.body) apply();
    else if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('DOMContentLoaded', function () { apply(); });
    }
  } catch (e) { /* never break boot */ }
})(typeof window !== 'undefined' ? window : globalThis);
