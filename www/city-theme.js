/* ============================================================
   Ksri Matte Finish theme — www/city-theme.js
   (docs/UI_DESIGN.md, "Matte finish theme")

   Hadhvik asked (2026-12-30, build-174 screenshot): "Looks
   clumsy..make matt finish UI" — replacing the animated
   metallic paint. Flat matte surfaces, no sheen/gloss, soft
   low-contrast borders, minimal shadow, calm neutrals with
   a muted accent. The look itself
   is pure CSS/SVG in www/styles.css + the backdrop markup
   in index.html; this module only owns the on/off choice
   and the gentle parallax. Internal names (city-3d class,
   ksri_city_theme_v1 key, KsriCityTheme) are kept so the
   saved choice and complete backups carry over unchanged;
   KsriMatteTheme (and legacy KsriMetallicTheme) are aliases.

   - Persisted in its own localStorage key, ksri_city_theme_v1
     ({enabled: true|false}), like ksri_elder_mode_v1, so it can
     travel in a complete backup (www/backup-complete.js).
     ABSENT means ON: he asked for the app to look this way, so
     the first launch after updating shows the matte finish;
     turning it off in Settings restores the previous look
     exactly (every theme rule is scoped under body.city-3d).
   - Parallax is transform-only via two CSS variables
     (--city-px / --city-py, a few px), driven by pointer move
     and by scroll position, rAF-throttled, passive listeners,
     no layout reads in the hot path. It never runs when the
     theme is off, elder mode is on, Data Saver is on, or the
     OS asks for reduced motion; animations pause while the
     page is hidden (body.city-paused).
   - No behaviour/data change: this file touches only body
     classes and two CSS variables on #phone.

   Load order: before app.js. On load it applies the persisted
   choice immediately (body starts with class city-3d in the
   markup so the default-on first paint is already the city;
   a stored "off" removes it before app.js renders).
   In Node it is inert until called with injected deps.

   Browser:  window.KsriMatteTheme (aliases KsriCityTheme/KsriMetallicTheme)
   Node:     const CT = require('./city-theme.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_city_theme_v1';
  var BODY_CLASS = 'city-3d';
  var STILL_CLASS = 'city-still';
  var PAUSED_CLASS = 'city-paused';

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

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

  /* isEnabled(deps?) -> boolean. Absent/corrupt storage reads
     as ON (the requested default); only an explicit stored
     {enabled:false} turns the city off. */
  function isEnabled(deps) {
    try {
      var store = storageOf(deps);
      var raw = store ? store.getItem(STORAGE_KEY) : null;
      if (!raw) return true;
      var parsed = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      return !(parsed && parsed.enabled === false);
    } catch (e) { return true; }
  }

  /* Motion is allowed only when nothing asks for stillness:
     elder mode, Data Saver, or prefers-reduced-motion. deps
     may inject {elder, dataSaver, reducedMotion} booleans for
     tests; in the browser they are read live. */
  function motionAllowed(deps) {
    var d = isObj(deps) ? deps : {};
    if (typeof d.elder === 'boolean' && d.elder) return false;
    if (typeof d.dataSaver === 'boolean' && d.dataSaver) return false;
    if (typeof d.reducedMotion === 'boolean' && d.reducedMotion) return false;
    var doc = documentOf(deps);
    if (doc && doc.body && doc.body.classList &&
        typeof doc.body.classList.contains === 'function' &&
        doc.body.classList.contains('elder-mode')) return false;
    try {
      var store = storageOf(deps);
      var raw = store ? store.getItem('ksri_v1') : null;
      if (raw) {
        var state = (typeof raw === 'string') ? JSON.parse(raw) : raw;
        if (state && state.settings && state.settings.dataSaver === true) {
          return false;
        }
      }
    } catch (e) { /* unreadable state: motion stays allowed */ }
    try {
      if (global && typeof global.matchMedia === 'function' &&
          global.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return false;
      }
    } catch (e) { /* no matchMedia: CSS media query still guards */ }
    return true;
  }

  /* apply(deps?, enabled?) -> boolean now on screen. Toggles
     body.city-3d and body.city-still (still = city look, no
     animation/parallax). Never throws: a theme must not break
     boot. */
  function apply(deps, enabled) {
    var on = (typeof enabled === 'boolean') ? enabled : isEnabled(deps);
    try {
      var doc = documentOf(deps);
      if (doc && doc.body && doc.body.classList) {
        doc.body.classList.toggle(BODY_CLASS, on);
        doc.body.classList.toggle(STILL_CLASS, on && !motionAllowed(deps));
        if (!on) doc.body.classList.remove(PAUSED_CLASS);
      }
    } catch (e) { /* session keeps whatever is on screen */ }
    return on;
  }

  function setEnabled(on, deps) {
    var enabled = !!on;
    try {
      var store = storageOf(deps);
      if (store) {
        store.setItem(STORAGE_KEY, JSON.stringify({ enabled: enabled }));
      }
    } catch (e) { /* session-only; apply() below still runs */ }
    apply(deps, enabled);
    return enabled;
  }

  function toggle(deps) {
    return setEnabled(!isEnabled(deps), deps);
  }

  /* ---- gentle parallax (browser only) ---- */
  var parallaxWired = false;
  function wireParallax() {
    if (parallaxWired) return;
    var doc = documentOf(null);
    if (!doc || !doc.body || typeof doc.addEventListener !== 'function') return;
    parallaxWired = true;
    var raf = (global && typeof global.requestAnimationFrame === 'function')
      ? global.requestAnimationFrame.bind(global)
      : function (fn) { return setTimeout(fn, 16); };
    var pending = false;
    var px = 0, py = 0;
    function flush() {
      pending = false;
      var phone = doc.getElementById ? doc.getElementById('phone') : null;
      if (!phone || !phone.style || !phone.style.setProperty) return;
      phone.style.setProperty('--city-px', px.toFixed(2) + 'px');
      phone.style.setProperty('--city-py', py.toFixed(2) + 'px');
    }
    function hasClass(c) {
      return !!(doc.body.classList &&
        typeof doc.body.classList.contains === 'function' &&
        doc.body.classList.contains(c));
    }
    function queue(x, y) {
      if (!hasClass(BODY_CLASS) || hasClass(STILL_CLASS) ||
          hasClass(PAUSED_CLASS)) return;
      px = Math.max(-6, Math.min(6, x));
      py = Math.max(-4, Math.min(4, y));
      if (!pending) { pending = true; raf(flush); }
    }
    /* Pointer: layers drift a few px against the touch point.
       Passive: scrolling/tapping is never delayed or blocked. */
    doc.addEventListener('pointermove', function (ev) {
      var w = (global && global.innerWidth) || 400;
      var h = (global && global.innerHeight) || 800;
      queue(((ev.clientX / w) - 0.5) * -10, ((ev.clientY / h) - 0.5) * -6);
    }, { passive: true });
    /* Scroll: distant layers lag the list a little (depth).
       Capture phase sees every scroll container; only the
       scrollTop number is read, no layout. */
    doc.addEventListener('scroll', function (ev) {
      var t = ev && ev.target;
      var top = (t && typeof t.scrollTop === 'number') ? t.scrollTop : 0;
      queue(px, -Math.min(4, top / 240));
    }, { passive: true, capture: true });
    /* Pause every theme animation while the app is hidden. */
    doc.addEventListener('visibilitychange', function () {
      try {
        doc.body.classList.toggle(PAUSED_CLASS, !!doc.hidden);
      } catch (e) { /* ignore */ }
    });
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    BODY_CLASS: BODY_CLASS,
    STILL_CLASS: STILL_CLASS,
    PAUSED_CLASS: PAUSED_CLASS,
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    toggle: toggle,
    apply: apply,
    motionAllowed: motionAllowed
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.KsriCityTheme = api;
    global.KsriMetallicTheme = api;
    global.KsriMatteTheme = api;
    /* Apply the stored choice before app.js renders, and wire
       parallax once. Guarded so Node/tests stay inert. */
    try {
      if (global.document && global.document.body) {
        apply(null);
        wireParallax();
      }
    } catch (e) { /* theme never breaks boot */ }
  }
})(typeof window !== 'undefined' ? window : null);
