/* ============================================================
   Ksri connection health — www/connection.js

   The visible half of docs/CONNECTION_RESILIENCE.md. The state
   itself is tracked in www/firebase.js from real evidence only
   (navigator.onLine, snapshot metadata fromCache /
   hasPendingWrites, write acks, transport failures) and pushed
   here through KsriFirebase.onConnectionChange plus the
   'ksri-connection' window event. This module only renders it:

   - a small banner under the app header, shown ONLY when the
     state is reconnecting or offline (never a permanent strip
     while connected), with a one-tap Reconnect button;
   - the Settings -> Connection row value (always visible);
   - the Connection modal body (openModeInfo in app.js embeds
     modalHtml()) with the same Reconnect button.

   Honesty rules:
   - "Connected" is only ever rendered from a state firebase.js
     derived from a server snapshot / write ack. Before any
     evidence the label is "Checking connection…", never a
     guessed "Connected".
   - Pending writes are "N changes waiting" and the copy says
     they are saved on this phone and will sync when the
     connection returns. Reconnect cannot fix a dead network,
     and the toast after a tap says what actually happened
     (proved connected / still offline / still waiting), never
     a blanket "Reconnected!".
   Classic script, loads BEFORE app.js; app globals (toast,
   renderSettings) are read at call time via window.*.
   ============================================================ */
(function (global) {
  'use strict';

  var COPY = {
    connected: 'Connected',
    reconnecting: 'Reconnecting…',
    offline: 'Offline',
    unknown: 'Checking connection…',
    waitingOne: '1 change waiting',
    waitingMany: '{n} changes waiting',
    offlineDetail: 'You are offline. Changes are saved on this ' +
      'phone and will sync when the connection returns.',
    reconnectingDetail: 'Ksri is trying to reach its server. ' +
      'Changes are saved on this phone and will sync when the ' +
      'connection returns.',
    connectedDetail: 'Messages sync live. Anything you send ' +
      'while offline is saved on this phone and syncs when the ' +
      'connection returns.',
    unknownDetail: 'Ksri has not heard back from its server yet ' +
      'in this session.',
    reconnect: 'Reconnect',
    reconnectingButton: 'Reconnecting…'
  };

  function normalize(state) {
    var s = (state && typeof state === 'object') ? state : {};
    var kind = ['connected', 'reconnecting', 'offline', 'unknown']
      .indexOf(s.state) !== -1 ? s.state : 'unknown';
    var pending = Math.max(0, Math.floor(Number(s.pendingWrites) || 0));
    return {
      state: kind,
      online: s.online !== false,
      pendingWrites: pending,
      hasPendingWrites: pending > 0 || !!s.hasPendingWrites,
      lastErrorCode: s.lastErrorCode || null,
      lastRejected: (s.lastRejected &&
        typeof s.lastRejected === 'object') ? s.lastRejected : null
    };
  }
  function waitingText(pending) {
    if (!pending) return '';
    return pending === 1 ? COPY.waitingOne
      : COPY.waitingMany.replace('{n}', String(pending));
  }
  /* "Connected" / "Reconnecting… — 2 changes waiting" /
     "Offline — 1 change waiting". */
  function label(state) {
    var s = normalize(state);
    var base = COPY[s.state];
    var waiting = waitingText(s.pendingWrites);
    return waiting ? base + ' — ' + waiting : base;
  }
  function detail(state) {
    var s = normalize(state);
    if (s.state === 'offline') return COPY.offlineDetail;
    if (s.state === 'reconnecting') return COPY.reconnectingDetail;
    if (s.state === 'connected') return COPY.connectedDetail;
    return COPY.unknownDetail;
  }
  /* Banner only when not connected: a permanent strip while
     everything works would be noise, and "unknown" at boot must
     not flash an alarm before the first snapshot lands. */
  function shouldShowBanner(state) {
    var s = normalize(state);
    return s.state === 'offline' || s.state === 'reconnecting';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  var reconnectInFlight = false;
  function bannerHtml(state) {
    var s = normalize(state);
    if (!shouldShowBanner(s)) return '';
    return '<div class="body"><b>' + esc(label(s)) + '</b>' +
      '<div class="small">' + esc(detail(s)) + '</div></div>' +
      '<button class="btn-primary connection-reconnect" ' +
      'style="width:auto;margin:0;padding:6px 12px" ' +
      (reconnectInFlight ? 'disabled ' : '') +
      'onclick="ksriReconnect()">' +
      esc(reconnectInFlight ? COPY.reconnectingButton : COPY.reconnect) +
      '</button>';
  }
  function modalHtml(state) {
    var s = normalize(state);
    return '<p><b>' + esc(label(s)) + '</b></p>' +
      '<p class="muted small">' + esc(detail(s)) + '</p>' +
      (s.lastErrorCode
        ? '<p class="muted small">Last connection problem: ' +
          esc(s.lastErrorCode) + '</p>'
        : '') +
      (s.lastRejected
        ? '<p class="muted small">The server refused a change (' +
          esc(s.lastRejected.what || 'a change') + '), so it will ' +
          'not sync and is not waiting. If it still matters, try ' +
          'that action again. (Details: ' +
          esc(s.lastRejected.code || 'rejected') + ')</p>'
        : '') +
      '<button class="btn-primary connection-reconnect" ' +
      'style="width:100%" ' +
      (reconnectInFlight ? 'disabled ' : '') +
      'onclick="ksriReconnect()">' +
      esc(reconnectInFlight ? COPY.reconnectingButton : COPY.reconnect) +
      '</button>' +
      '<p class="muted small">Reconnect restarts Ksri\'s server ' +
      'connection and checks it can really reach the server. It ' +
      'cannot fix a dead network — queued changes stay saved on ' +
      'this phone and sync when connectivity returns.</p>';
  }
  function settingsValue(state) {
    return label(state);
  }

  /* ---------- live wiring ---------- */
  var current = normalize(null);
  function fb() { return global.KsriFirebase || null; }
  function render() {
    var doc = global.document;
    if (!doc || !doc.getElementById) return;
    var banner = doc.getElementById('connection-banner');
    if (banner) {
      var html = bannerHtml(current);
      banner.innerHTML = html;
      if (banner.classList) {
        if (html) banner.classList.remove('hidden');
        else banner.classList.add('hidden');
      }
    }
    /* Keep an open Settings tab honest without re-rendering the
       whole list on every write ack: only when the row exists
       and its text actually changed. */
    var row = doc.getElementById('connection-settings-value');
    if (row && row.textContent !== settingsValue(current)) {
      row.textContent = settingsValue(current);
    }
  }
  function setState(state) {
    current = normalize(state);
    render();
    return current;
  }
  function refresh() {
    var F = fb();
    if (F && typeof F.connectionState === 'function') {
      return setState(F.connectionState());
    }
    return setState(null);
  }
  function toast(msg) {
    if (typeof global.toast === 'function') global.toast(msg);
  }
  function toastError(msg) {
    if (typeof global.toastError === 'function') global.toastError(msg);
    else toast(msg);
  }
  /* One-tap reconnect. The toast reports the PROVED outcome:
     connected (server answered), still offline, or still
     reconnecting/waiting — never an assumed success. A watchdog
     frees the button even if the attempt somehow never settles,
     so it can never sit disabled on "Reconnecting…" forever
     (2026-12-23 screenshot); a late settle from a superseded
     attempt must not toast over a newer one. */
  var reconnectSeq = 0;
  function ksriReconnect() {
    var F = fb();
    if (!F || typeof F.reconnect !== 'function') {
      toastError('Reconnect is not available yet — Ksri is still ' +
        'starting. Try again in a moment.');
      return Promise.resolve(current);
    }
    if (reconnectInFlight) return Promise.resolve(current);
    reconnectInFlight = true;
    var seq = ++reconnectSeq;
    setState({ state: 'reconnecting',
      pendingWrites: current.pendingWrites,
      online: current.online });
    var watchdog = setTimeout(function () {
      if (seq !== reconnectSeq || !reconnectInFlight) return;
      reconnectSeq++;
      reconnectInFlight = false;
      refresh();
      toastError('Reconnect is taking too long. Changes stay ' +
        'saved on this phone — tap Reconnect to try again.');
    }, global.KsriConnection._reconnectWatchdogMs || 32000);
    if (watchdog && watchdog.unref) watchdog.unref();
    return Promise.resolve()
      .then(function () { return F.reconnect(); })
      .then(function (state) {
        if (seq !== reconnectSeq) return current;
        clearTimeout(watchdog);
        reconnectInFlight = false;
        var s = setState(state || (F.connectionState &&
          F.connectionState()));
        if (s.state === 'connected' && !s.pendingWrites) {
          toast('Connected — Ksri reached its server.');
        } else if (s.state === 'connected') {
          toast('Connected — ' + waitingText(s.pendingWrites) +
            ' to sync.');
        } else if (s.state === 'offline') {
          toastError('Still offline. Changes stay saved on this ' +
            'phone and will sync when the connection returns.');
        } else {
          toastError('Still reconnecting — Ksri could not reach ' +
            'its server yet. Changes stay saved on this phone ' +
            'and will sync when the connection returns.');
        }
        return s;
      })
      .catch(function (err) {
        if (seq !== reconnectSeq) return current;
        clearTimeout(watchdog);
        reconnectInFlight = false;
        refresh();
        var code = err && err.code ? String(err.code) : '';
        toastError('Reconnect did not finish. Changes stay saved ' +
          'on this phone and will sync when the connection ' +
          'returns.' + (code ? ' (Details: ' + code + ')' : ''));
        return current;
      });
  }

  var wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    var F = fb();
    if (F && typeof F.onConnectionChange === 'function') {
      F.onConnectionChange(function (state) {
        if (!reconnectInFlight) setState(state);
        else {
          current = normalize(state);
          render();
        }
      });
    }
    if (global.addEventListener) {
      global.addEventListener('ksri-connection', function (e) {
        if (e && e.detail) setState(e.detail);
      });
      global.addEventListener('online', refresh);
      global.addEventListener('offline', refresh);
    }
    refresh();
  }
  /* firebase.js loads before this file, so KsriFirebase exists;
     wire now so the banner is correct from first paint, and
     again on DOMContentLoaded in case the banner element was
     not parsed yet (render() is a no-op without it). */
  wire();
  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('DOMContentLoaded', render);
  }

  global.ksriReconnect = ksriReconnect;
  global.KsriConnection = {
    COPY: COPY,
    normalize: normalize,
    label: label,
    detail: detail,
    waitingText: waitingText,
    shouldShowBanner: shouldShowBanner,
    bannerHtml: bannerHtml,
    modalHtml: modalHtml,
    settingsValue: settingsValue,
    refresh: refresh,
    render: render,
    reconnect: ksriReconnect,
    _reconnectWatchdogMs: 32000,
    current: function () { return current; },
    _setStateForTest: setState
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.KsriConnection;
  }
})(typeof window !== 'undefined' ? window : globalThis);
