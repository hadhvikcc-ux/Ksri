package com.hadhvik.ksri.updater

import androidx.core.content.FileProvider

/**
 * Dedicated [FileProvider] used to hand the downloaded update APK
 * to the system installer.
 *
 * This subclass exists because the Android manifest merger keys
 * <provider> elements by android:name: the Capacitor app template
 * already declares a provider named
 * androidx.core.content.FileProvider (authority
 * ${applicationId}.fileprovider, @xml/file_paths), so declaring a
 * second provider with that same class name but a different
 * authority and paths resource makes the merger fail the whole
 * build ("Attribute provider#androidx.core.content.FileProvider
 * @authorities ... is also present at ..."). A distinct subclass
 * name (and our own authority,
 * com.hadhvik.ksri.updater.fileprovider) merges cleanly alongside
 * the app's provider — the same pattern
 * @capacitor/local-notifications uses for its asset provider.
 * Do not "simplify" this back to the plain FileProvider class in
 * the manifest: that broke Android builds #125–#127.
 */
class KsriUpdaterFileProvider : FileProvider()
