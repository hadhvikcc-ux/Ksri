// JS entry for the ksri-video-export plugin. The app itself uses
// getCapacitorPlugin('KsriVideoExport') (www/video-editor.js), which
// registers the native plugin with the Capacitor bridge; this file
// only exists so the package is well-formed for `npm ci` /
// `npx cap sync`.
'use strict';

module.exports = {
  // Returns the native plugin proxy on the installed app, null on the
  // web / preview (no Capacitor bridge there).
  getPlugin: function () {
    try {
      if (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.registerPlugin) {
        return window.Capacitor.registerPlugin('KsriVideoExport');
      }
    } catch (e) { /* no bridge */ }
    return null;
  }
};
