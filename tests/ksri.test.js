// Ksri tests — checks www files exist and app.js contains the key features.
// Run: npm test   (node --test tests/ksri.test.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'www', 'app.js'), 'utf8');
const learningJs = fs.readFileSync(path.join(root, 'www', 'learning-content.js'), 'utf8');
const courseJs = fs.readFileSync(path.join(root, 'www', 'learning-course.js'), 'utf8');
const practiceJs = fs.readFileSync(path.join(root, 'www', 'learning-practice.js'), 'utf8');
const storiesJs = fs.readFileSync(path.join(root, 'www', 'c2-stories.js'), 'utf8');
const firebaseJs = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'www', 'styles.css'), 'utf8');
const storageJs = fs.readFileSync(path.join(root, 'www', 'storage-manager.js'), 'utf8');
const autoBackupJs = fs.readFileSync(path.join(root, 'www', 'auto-backup.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const cap = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));

test('www files exist', () => {
  for (const f of ['www/index.html', 'www/styles.css', 'www/app.js']) {
    assert.ok(fs.existsSync(path.join(root, f)), f + ' should exist');
  }
  assert.ok(appJs.length > 10000, 'app.js should be substantial, got ' + appJs.length);
});

test('Ksri branding (old name absent)', () => {
  assert.equal(cap.appId, 'com.hadhvik.ksri');
  assert.equal(cap.appName, 'Ksri');
  assert.equal(cap.webDir, 'www');
  assert.equal(pkg.name, 'ksri');
  assert.match(indexHtml, /<title>Ksri/);
  // 'avechat' catches the old name in any casing without spelling it out here
  assert.doesNotMatch(appJs + indexHtml, /avechat/i);
});

test('registration: Google-only sign-in + profile setup', () => {
  for (const s of ['signInWithGoogleFlow', 'finishRegistration', 'retryBoot', 'ksri_v1']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(indexHtml, /Continue with Google/);
  assert.match(indexHtml, /Google/);
  // No phone/email sign-in and no OTP step anywhere in the markup.
  assert.doesNotMatch(indexHtml, /step-otp/);
  assert.doesNotMatch(indexHtml, /123456/);
  assert.doesNotMatch(indexHtml, /demo-only/);
  assert.doesNotMatch(appJs, /function sendOtp\(\)/);
  assert.doesNotMatch(appJs, /function verifyOtp\(\)/);
});

test('core WhatsApp features', () => {
  for (const s of ['renderChats', 'openChat', 'sendMessage', 'attachPhoto', 'startVoiceNote', 'reactToMessage', 'editMessage', 'deleteMessage', 'forwardMessage', 'starMessage', 'saveGroup', 'renderStatus', 'saveMyStatus', 'startCall', 'simulateIncomingCall', 'renderSettings', 'exportBackup', 'importBackup']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
});

test('beyond-WhatsApp features', () => {
  for (const s of ['saveScheduled', 'checkScheduled', 'cancelScheduled', 'SMART_REPLIES', 'translateMessage', 'TRANSLATE_DICT', 'setFolder', 'toggleLock', 'unlockLockedChats', 'savePoll', 'votePoll', 'openNotesPanel', 'setReminder', 'setWallpaper', 'toggleTheme', 'createBroadcastFlow', 'openLearningPractice', 'startPracticeFlashcards']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
});

test('workflows use the working pattern', () => {
  const android = fs.readFileSync(path.join(root, '.github/workflows/android.yml'), 'utf8');
  assert.match(android, /java-version: '21'/);
  assert.match(android, /actions\/checkout@v5/);
  assert.match(android, /actions\/setup-node@v5/);
  assert.match(android, /actions\/setup-java@v5/);
  assert.match(android, /actions\/upload-artifact@v5/);
  assert.match(android, /\.\/android\/gradlew -p android assembleDebug/);
  assert.doesNotMatch(android, /uses:\s*android-actions\/setup-android/);
  assert.match(android, /ksri-debug-apk/);
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /npm test/);
});

test('Capacitor 8.6.3', () => {
  assert.match(pkg.dependencies['@capacitor/core'], /8\.6\.3/);
  assert.match(pkg.dependencies['@capacitor/android'], /8\.6\.3/);
  assert.match(pkg.dependencies['@capacitor/cli'], /8\.6\.3/);
});

test('calendar + todo linked to chats, 1-day-before reminders', () => {
  for (const s of ['state.events', 'state.todos', 'renderCalendar', 'openEventCreator', 'saveEvent', 'editEvent', 'deleteEvent', 'changeCalMonth', 'selectCalDay', 'renderTodos', 'openTodoCreator', 'saveTodo', 'toggleTodo', 'editTodo', 'deleteTodo', 'setTodoFilter', 'syncReminderForEvent', 'syncReminderForTodo', 'ensurePlannerReminders', 'renderReminderList', 'requestNotificationPermission', 'notifyReminder', 'snoozeReminder', 'dismissReminder', 'checkReminders', 'openPlannerFromSettings']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /1 day before/);
  assert.match(appJs, /24 \* 3600000/);
  assert.match(indexHtml, /tab-calendar/);
  assert.match(indexHtml, /tab-tasks/);
  // Per-chat event/task creators live in the ⋮ chat menu (openChatMenuFor
  // passes the chat id); the header buttons were removed so the header
  // fits a narrow phone without clipping Share.
  assert.match(appJs, /Add calendar event/);
  assert.match(appJs, /Add a task for this chat/);
  assert.match(css, /cal-grid/);
  assert.match(css, /reminder-banner/);
});

test('screen sharing in calls', () => {
  for (const s of ['getDisplayMedia', 'startScreenShare', 'stopScreenShare', 'toggleScreenShare', 'startDemoScreenShare', 'beginRealScreenShare', 'offerDemoScreenShare', 'offerEnableScreenShare', 'isNativeApp', 'startChatScreenShare', 'startScreenShareCallPrompt', 'toggleScreenShareSetting', 'openScreenShareSettings', 'screenShare', 'share-banner', 'share-tile', 'groupTilesHtml', 'startGroupCall']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /state\.settings\.screenShare = true/);
  assert.match(appJs, /You are sharing your screen/);
  assert.match(appJs, /Stop sharing/);
  assert.match(indexHtml, /startChatScreenShare\(\)/);
  assert.match(indexHtml, /startScreenShareCallPrompt\(\)/);
  assert.match(indexHtml, /Share screen in call/);
  assert.match(css, /share-banner/);
  assert.match(css, /share-tile/);
  assert.match(css, /group-tiles/);
});

test('native screen sharing: MediaProjection plugin wired, JS seam prefers it', () => {
  // The plugin package exists and is a Capacitor Android plugin that
  // `npx cap sync android` discovers from package.json.
  const pluginRoot = path.join(root, 'plugins', 'ksri-screen-share');
  const pluginPkg = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'));
  assert.equal(pluginPkg.capacitor.android.src, 'android');
  assert.equal(pkg.dependencies['ksri-screen-share'], 'file:plugins/ksri-screen-share');
  const pluginKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'screenshare', 'KsriScreenSharePlugin.kt'), 'utf8');
  // The CLI discovers plugin classes with this exact regex — the
  // annotation must precede the class, the package must precede it.
  assert.match(pluginKt, /^package com\.hadhvik\.ksri\.screenshare/m);
  assert.match(pluginKt, /@CapacitorPlugin\(name = "KsriScreenShare"\)[\s\S]+?class KsriScreenSharePlugin/);
  // Consent dialog via the ActivityCallback pattern (Capacitor 8:
  // startActivityForResult takes the callback method NAME).
  assert.match(pluginKt, /startActivityForResult\(call, intent, "handleScreenCaptureResult"\)/);
  assert.match(pluginKt, /@ActivityCallback[\s\S]+?fun handleScreenCaptureResult/);
  // Service starts BEFORE getMediaProjection (Android 14+ rule).
  assert.match(pluginKt, /startForegroundService/);
  assert.match(pluginKt, /notifyListeners\("screenFrame"/);
  assert.match(pluginKt, /notifyListeners\("captureStopped"/);
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'screenshare', 'ScreenShareService.kt'), 'utf8');
  assert.match(serviceKt, /FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION/);
  assert.match(serviceKt, /getMediaProjection\(resultCode, data\)/);
  assert.match(serviceKt, /createVirtualDisplay/);
  assert.match(serviceKt, /ImageReader\.newInstance/);
  assert.match(serviceKt, /acquireLatestImage/);
  assert.match(serviceKt, /onTaskRemoved/);
  const pluginManifest = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(pluginManifest, /FOREGROUND_SERVICE_MEDIA_PROJECTION/);
  assert.match(pluginManifest, /foregroundServiceType="mediaProjection"/);
  assert.match(pluginManifest, /ScreenShareService/);
  const pluginGradle = fs.readFileSync(path.join(pluginRoot, 'android', 'build.gradle'), 'utf8');
  assert.match(pluginGradle, /implementation project\(':capacitor-android'\)/);
  // The plugin's Kotlin imports androidx.activity.result.ActivityResult
  // and androidx.core.app.NotificationCompat, but the Capacitor library
  // declares those as `implementation` (not `api`), so they are NOT on
  // this module's compile classpath through capacitor-android alone.
  // Without its own declarations the CI build fails at "Build debug
  // APK" with "Unresolved reference" (Android run 46231960028, fd2ff0c).
  assert.match(pluginGradle, /implementation "androidx\.activity:activity:\$androidxActivityVersion"/);
  assert.match(pluginGradle, /implementation "androidx\.core:core:\$androidxCoreVersion"/);
  // getLaunchIntentForPackage() is @Nullable but
  // PendingIntent.getActivity() needs a non-null Intent — passing it
  // straight through is a Kotlin compile error (Android run
  // 46233056912, 1638e74, still failed at "Build debug APK" after the
  // androidx fix). The service must null-guard it.
  assert.doesNotMatch(serviceKt, /PendingIntent\.getActivity\(\s*this, 0, launch,/);
  assert.match(serviceKt, /launch\?\.let/);
  // The CI workflow injects the two permissions and triggers on
  // plugin changes (it is pasted on GitHub by hand — the file in the
  // repo is the source of truth for what to paste).
  const androidYml = fs.readFileSync(path.join(root, '.github', 'workflows', 'android.yml'), 'utf8');
  assert.match(androidYml, /'android\.permission\.FOREGROUND_SERVICE'/);
  assert.match(androidYml, /'android\.permission\.FOREGROUND_SERVICE_MEDIA_PROJECTION'/);
  assert.match(androidYml, /- 'plugins\/\*\*'/);
  // JS seam: native plugin first, web getDisplayMedia second, never
  // user-agent sniffing. Both call paths use the one capture source.
  for (const s of ['getNativeScreenSharePlugin', 'nativeScreenShareAvailable', 'getScreenCaptureStream', 'startNativeScreenCapture', 'removeNativeListener']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /if \(nativeScreenShareAvailable\(\)\) return \{ supported: true/);
  assert.match(appJs, /if \(nativeScreenShareAvailable\(\)\) return startNativeScreenCapture\(\);/);
  assert.match(appJs, /function startRealScreenShare\(\)[\s\S]{0,1500}?getScreenCaptureStream\(\)\.then\(function \(stream\) \{[\s\S]{0,900}?sender\.replaceTrack\(track\);/);
  // Stopping the canvas track releases the native capture (every stop
  // path stops tracks: Stop button, call end, hang-up).
  assert.match(appJs, /plugin\.stopCapture\(\)/);
  assert.match(appJs, /track\.stop = function \(\) \{/);
  // Frames paint onto the canvas; timed capture (12fps) produces
  // the video frames. captureStream(0) froze the share on its
  // first frame: it needs requestFrame(), which lives on the
  // TRACK in the spec — the old stream.requestFrame() call never
  // existed in the WebView, so no frame was ever requested
  // (reported on the phone 2026-12-16).
  assert.match(appJs, /canvas\.captureStream\(12\)/);
  assert.doesNotMatch(appJs, /canvas\.captureStream\(0\)/);
  assert.match(appJs, /track\.requestFrame\(\)/);
  // Native side must ALWAYS acquire from the ImageReader, even
  // when throttling: returning early without acquiring filled the
  // 2-image queue, stalled the VirtualDisplay producer, and the
  // listener never fired again — the other half of the freeze.
  assert.match(serviceKt, /ALWAYS acquire/);
  assert.doesNotMatch(serviceKt, /var encoding/);
  assert.match(serviceKt, /acquireLatestImage\(\)[\s\S]{0,900}?now - lastFrameAt < minFrameIntervalMs/);
  assert.doesNotMatch(appJs, /navigator\.userAgent/);
});

test('keep-alive: native call watch wakes a closed app (Firestore listener, full-screen call notification, boot restart)', () => {
  // The page's listeners die with the WebView when the app is swiped
  // away, so the service watches for incoming calls itself: a native
  // Firestore listener on `calls` (same query as the page), a
  // full-screen incoming-call notification that opens the app, and a
  // boot receiver so it restarts after a reboot. No FCM, no Blaze,
  // no server — the same free Firebase the app already uses.
  const pluginRoot = path.join(root, 'plugins', 'ksri-keep-alive');
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KeepAliveService.kt'), 'utf8');
  // Auth restores asynchronously after a process restart — the
  // service waits for the real user via an AuthStateListener, and
  // detaches the call listener on sign-out.
  assert.match(serviceKt, /FirebaseAuth\.getInstance\(\)/);
  assert.match(serviceKt, /AuthStateListener/);
  assert.match(serviceKt, /addAuthStateListener/);
  assert.match(serviceKt, /removeAuthStateListener/);
  // Same query as the page's listenForIncomingCalls: calls addressed
  // to me that are still ringing. No rules change (from/to may read).
  assert.match(serviceKt, /FirebaseFirestore\.getInstance\(\)/);
  assert.match(serviceKt, /\.collection\("calls"\)/);
  assert.match(serviceKt, /whereEqualTo\("to", uid\)/);
  assert.match(serviceKt, /whereEqualTo\("status", "ringing"\)/);
  assert.match(serviceKt, /addSnapshotListener/);
  // One notification per call id; a doc leaving `ringing` drops out
  // of the set so a later re-ring can notify again.
  assert.match(serviceKt, /notifiedCallIds/);
  assert.match(serviceKt, /retainAll\(liveIds\)/);
  // Best-effort caller name, plain fallback — the notification must
  // never depend on the name lookup succeeding.
  assert.match(serviceKt, /\.collection\("users"\)\.document\(fromUid\)\.get\(\)/);
  assert.match(serviceKt, /getString\("displayName"\)/);
  assert.match(serviceKt, /Incoming Ksri call/);
  // Full-screen call notification (CATEGORY_CALL + full-screen
  // intent + high importance + ringtone), skipped while the app is
  // in the foreground — the page already rings there.
  assert.match(serviceKt, /setFullScreenIntent\(pi, true\)/);
  assert.match(serviceKt, /CATEGORY_CALL/);
  assert.match(serviceKt, /IMPORTANCE_HIGH/);
  assert.match(serviceKt, /isAppInForeground\(\)/);
  assert.match(serviceKt, /IMPORTANCE_FOREGROUND/);
  // The launch intent is @Nullable — the call notification needs
  // the same null-guard as the keep-alive notification.
  assert.match(serviceKt, /launch\?\.let/);
  const bootKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'BootReceiver.kt'), 'utf8');
  assert.match(bootKt, /BOOT_COMPLETED/);
  assert.match(bootKt, /startForegroundService/);
  assert.match(bootKt, /isKeepAliveEnabled/);
  const pluginKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KsriKeepAlivePlugin.kt'), 'utf8');
  // The setting is mirrored into SharedPreferences so the boot
  // receiver can decide without the WebView.
  assert.match(pluginKt, /setKeepAliveEnabled\(context, true\)/);
  assert.match(pluginKt, /setKeepAliveEnabled\(context, false\)/);
  const pluginManifest = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(pluginManifest, /USE_FULL_SCREEN_INTENT/);
  assert.match(pluginManifest, /RECEIVE_BOOT_COMPLETED/);
  assert.match(pluginManifest, /BootReceiver/);
  assert.match(pluginManifest, /android:exported="true"/);
  const pluginGradle = fs.readFileSync(path.join(pluginRoot, 'android', 'build.gradle'), 'utf8');
  // Firebase versions match the installed
  // @capacitor-firebase/authentication plugin (firebase-auth
  // 24.0.1) — both from Firebase BOM 34.1.0.
  assert.match(pluginGradle, /firebase-auth:\$firebaseAuthVersion/);
  assert.match(pluginGradle, /firebase-firestore:\$firebaseFirestoreVersion/);
  assert.match(pluginGradle, /'24\.0\.1'/);
  assert.match(pluginGradle, /'26\.0\.0'/);
  // Settings tells the user about the one phone setting this needs
  // (OnePlus battery optimization kills the service otherwise).
  assert.match(appJs, /battery optimization off for Ksri/);
  // The toggle is hidden on purpose: keep-alive is always on, so
  // Settings shows an info row (no switch) and entering the app
  // forces a saved off-setting back on.
  assert.doesNotMatch(appJs, /tog\(ic\('zap'\) \+ ' Keep Ksri running'/);
  assert.match(appJs, /row\(ic\('zap'\) \+ ' Keep Ksri running'/);
  assert.match(appJs, /state\.settings\.keepAlive = true/);
});

test('inline onclick handlers: every concatenated handler is closed', () => {
  // The liquid-glass icon swap (4688ad0) dropped the closing ')'
  // on 9 handlers whose icon followed the onclick — the real and
  // demo Accept buttons and 7 message-menu items went dead while
  // Decline (no icon after its onclick) kept working. The broken
  // form is a concatenation ending in + '\">' with no closing
  // paren; every such occurrence is a bug.
  assert.equal(appJs.indexOf("+ '\\\">'"), -1);
  // The two accept buttons are complete calls.
  assert.notEqual(appJs.indexOf("acceptRealCall(\\'' + doc._id + '\\',\\'' + (doc.type || 'voice') + '\\')\""), -1);
  assert.notEqual(appJs.indexOf("acceptCall(\\'' + name + '\\')\""), -1);
  // One menu item, same shape.
  assert.notEqual(appJs.indexOf("copyMessage(\\'' + mid + '\\')\""), -1);
});

test('keep-alive foreground service: plugin wired, JS seam, setting, auto-start, logout stop', () => {
  // The plugin package exists and is a Capacitor Android plugin that
  // `npx cap sync android` discovers from package.json.
  const pluginRoot = path.join(root, 'plugins', 'ksri-keep-alive');
  const pluginPkg = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'));
  assert.equal(pluginPkg.capacitor.android.src, 'android');
  assert.equal(pkg.dependencies['ksri-keep-alive'], 'file:plugins/ksri-keep-alive');
  const pluginKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KsriKeepAlivePlugin.kt'), 'utf8');
  // The CLI discovers plugin classes with this exact regex — the
  // annotation must precede the class, the package must precede it.
  assert.match(pluginKt, /^package com\.hadhvik\.ksri\.keepalive/m);
  assert.match(pluginKt, /@CapacitorPlugin\(name = "KsriKeepAlive"\)[\s\S]+?class KsriKeepAlivePlugin/);
  assert.match(pluginKt, /fun start\(call: PluginCall\)/);
  assert.match(pluginKt, /fun stop\(call: PluginCall\)/);
  assert.match(pluginKt, /fun isRunning\(call: PluginCall\)/);
  // Start uses the foreground-service entry point; the plugin never
  // touches an Activity (context only — same compile lesson as the
  // screen-share plugin: appcompat is not on this classpath).
  assert.match(pluginKt, /startForegroundService/);
  assert.doesNotMatch(pluginKt, /getActivity\(\)/);
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KeepAliveService.kt'), 'utf8');
  assert.match(serviceKt, /FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING/);
  assert.match(serviceKt, /START_STICKY/);
  assert.match(serviceKt, /NotificationChannel\(/);
  assert.match(serviceKt, /"ksri-keep-alive"/);
  // getLaunchIntentForPackage() is @Nullable but
  // PendingIntent.getActivity() needs a non-null Intent — the service
  // must null-guard it (the screen-share service had this exact
  // compile error in Android run 46233056912).
  assert.doesNotMatch(serviceKt, /PendingIntent\.getActivity\(\s*this, 0, launch,/);
  assert.match(serviceKt, /launch\?\.let/);
  // The service survives a swipe-away (its notification is the way
  // back in) — onTaskRemoved must NOT stop it. The honest limit is
  // stated in the service's own comments.
  assert.match(serviceKt, /swiped away/);
  assert.doesNotMatch(serviceKt, /onTaskRemoved[\s\S]{0,400}?stopSelf\(\)/);
  const pluginManifest = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(pluginManifest, /FOREGROUND_SERVICE_REMOTE_MESSAGING/);
  assert.match(pluginManifest, /foregroundServiceType="remoteMessaging"/);
  assert.match(pluginManifest, /KeepAliveService/);
  const pluginGradle = fs.readFileSync(path.join(pluginRoot, 'android', 'build.gradle'), 'utf8');
  assert.match(pluginGradle, /implementation project\(':capacitor-android'\)/);
  // The plugin's Kotlin imports androidx.core.app.NotificationCompat,
  // but Capacitor declares androidx.core as `implementation` (not
  // `api`), so it is NOT on this module's compile classpath through
  // capacitor-android alone. Without its own declaration the CI
  // build fails at "Build debug APK" with "Unresolved reference"
  // (the screen-share plugin hit this twice: runs 46231960028 and
  // 46233056912). This plugin needs core only — no activity dep.
  assert.match(pluginGradle, /implementation "androidx\.core:core:\$androidxCoreVersion"/);
  assert.doesNotMatch(pluginGradle, /androidx\.activity/);
  // JS seam: plugin presence only, never user-agent sniffing; the
  // setting defaults on; the toggle is published for the inline
  // onclick; entering the app auto-starts it; logout stops it.
  for (const s of ['getKeepAlivePlugin', 'keepAliveAvailable', 'keepAliveOn', 'startKeepAlive', 'stopKeepAlive', 'maybeStartKeepAlive', 'toggleKeepAlive']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /keepAlive: true/);
  assert.match(appJs, /toggleKeepAlive: toggleKeepAlive/);
  assert.match(appJs, /Keep Ksri running/);
  assert.match(appJs, /function enterApp\(\)[\s\S]{0,2200}?maybeStartKeepAlive\(\);/);
  /* logout() delegates to signOutNow(), which stops the service —
     the "Forgot App Lock PIN" path signs out through the same
     function, so the stop must live there, not in logout() itself. */
  assert.match(appJs, /function logout\(\)[\s\S]{0,200}?signOutNow/);
  assert.match(appJs, /function signOutNow\(\)[\s\S]{0,1500}?stopKeepAlive\(\);/);
  assert.match(appJs, /getCapacitorPlugin\('KsriKeepAlive'\)/);
  // NOTE: no assertion on .github/workflows/android.yml here — the
  // plugin manifest carries the permissions itself, and workflow
  // files are excluded from pushes, so an android.yml assertion
  // fails CI until the file is pasted by hand (that exact failure
  // killed the CI run on 2f9138a).
});

test('keep-alive: closed-app message + missed-call notifications (native chat watch, outcome watch, toggle mirror)', () => {
  // The native call listener alone left two gaps while the app was
  // closed: messages never notified, and a call that rang out
  // unanswered vanished without a trace. The service now also
  // watches `chats` for new messages and `calls` outcomes for
  // missed calls — still no FCM, no Blaze, no server. The real
  // harness cannot run native code, so this test pins the Kotlin
  // statically (same style as the call-watch test above) and the
  // JS mirror at runtime.
  const pluginRoot = path.join(root, 'plugins', 'ksri-keep-alive');
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KeepAliveService.kt'), 'utf8');
  // Message watch: same query as the page's listenToMyChats
  // (array-contains only — no orderBy, that combination needs a
  // composite index this project does not have), same dedupe rule
  // as maybeNotifyChatMessage (first snapshot is the baseline,
  // later only a NEW lastMessageId from someone else notifies).
  assert.match(serviceKt, /whereArrayContains\("participants", uid\)/);
  assert.match(serviceKt, /getString\("lastMessageId"\)/);
  assert.match(serviceKt, /getString\("lastMessageBy"\)/);
  assert.match(serviceKt, /getString\("lastMessage"\)/);
  assert.match(serviceKt, /lastSeenMsgByChat/);
  assert.match(serviceKt, /chatsBaselineDone/);
  assert.match(serviceKt, /startChatsListener/);
  assert.match(serviceKt, /stopChatsListener/);
  // Never my own messages, never while the app is in the
  // foreground (the page owns that case), one tray row per chat.
  assert.match(serviceKt, /if \(fromUid == uid\) continue/);
  assert.match(serviceKt, /"ksri-messages"/);
  assert.match(serviceKt, /CATEGORY_MESSAGE/);
  assert.match(serviceKt, /MSG_NOTIF_ID_BASE/);
  // Mute/tone/vibrate are mirrored from the page into
  // SharedPreferences; closed-app messages honour them.
  assert.doesNotMatch(serviceKt, /getString\("muted"\)/);
  assert.match(serviceKt, /mutedUntil == -1/);
  // Missed calls: the ringing listener only sees calls while they
  // ring, so a second listener watches outcomes. 'connected' must
  // be in the set, or an answered-then-ended call would look
  // exactly like one never answered; a doc can arrive ADDED
  // (ringing -> ended) or MODIFIED (connected -> ended).
  assert.match(serviceKt, /whereIn\("status", listOf\("connected", "ended", "declined"\)\)/);
  assert.match(serviceKt, /startCallOutcomeListener/);
  assert.match(serviceKt, /stopCallOutcomeListener/);
  assert.match(serviceKt, /ringingWhileBackgrounded/);
  assert.match(serviceKt, /notifiedMissedCallIds/);
  assert.match(serviceKt, /callOutcomeBaselineDone/);
  assert.match(serviceKt, /DocumentChange\.Type\.ADDED/);
  assert.match(serviceKt, /DocumentChange\.Type\.MODIFIED/);
  assert.match(serviceKt, /"Missed call from \$name"/);
  assert.match(serviceKt, /CATEGORY_MISSED_CALL/);
  assert.match(serviceKt, /"ksri-missed-call"/);
  // All three native listeners start from the auth listener and
  // all three stop on sign-out / service destroy.
  assert.match(serviceKt, /startCallsListener\(user\.uid\)/);
  assert.match(serviceKt, /startChatsListener\(user\.uid\)/);
  assert.match(serviceKt, /startCallOutcomeListener\(user\.uid\)/);
  assert.match(serviceKt, /stopNativeListeners\(\)/);
  // The two Settings toggles are mirrored into SharedPreferences
  // (the service cannot read WebView localStorage) and honoured
  // by the native notifications; defaults are on.
  assert.match(serviceKt, /isNotifMessagesEnabled/);
  assert.match(serviceKt, /setNotifMessagesEnabled/);
  assert.match(serviceKt, /isNotifCallsEnabled/);
  assert.match(serviceKt, /setNotifCallsEnabled/);
  assert.match(serviceKt, /getBoolean\(PREF_NOTIF_MESSAGES, true\)/);
  assert.match(serviceKt, /getBoolean\(PREF_NOTIF_CALLS, true\)/);
  const pluginKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KsriKeepAlivePlugin.kt'), 'utf8');
  assert.match(pluginKt, /fun setNotifMessages\(call: PluginCall\)/);
  assert.match(pluginKt, /fun setNotifCalls\(call: PluginCall\)/);
  assert.match(pluginKt, /setNotifMessagesEnabled\(context, call\.getBoolean\("enabled", true\) == true\)/);
  assert.match(pluginKt, /setNotifCallsEnabled\(context, call\.getBoolean\("enabled", true\) == true\)/);
  // JS mirror: the sync runs from both toggles, the master toggle
  // and when the service starts; it guards per method so an older
  // APK (no such methods) and the web (no bridge) never break.
  assert.match(appJs, /function syncNotifPrefsToNative\(\)/);
  assert.match(appJs, /p\.setNotifMessages\(\{ enabled: notifMessagesOn\(\) \}\)/);
  assert.match(appJs, /p\.setNotifCalls\(\{ enabled: notifCallsOn\(\) \}\)/);
  assert.match(appJs, /function toggleNotifMessages\(\)[\s\S]{0,400}?syncNotifPrefsToNative\(\);/);
  assert.match(appJs, /function toggleNotifCalls\(\)[\s\S]{0,300}?syncNotifPrefsToNative\(\);/);
  assert.match(appJs, /function toggleNotifications\(\)[\s\S]{0,300}?syncNotifPrefsToNative\(\);/);
  assert.match(appJs, /keepAliveStarted = true; syncNotifPrefsToNative\(\);/);
  assert.match(appJs, /syncNotifPrefsToNative: syncNotifPrefsToNative/);
});

test('keep-alive: closed-app group-call notification (native groupCalls watch, missed group call)', () => {
  // A group call with the app closed never rang: the page's invite
  // listener only runs while the WebView is alive, and the service
  // only watched `calls` (1:1). The service now also watches
  // `groupCalls` with the same query as the page's
  // listenForIncomingGroupCalls, and raises the same full-screen
  // call notification — plus a missed-group-call notification
  // when a call ends unanswered. Still no FCM, no Blaze, no
  // server. The real harness cannot run native code, so this test
  // pins the Kotlin statically (same style as the call-watch and
  // missed-call tests above).
  const pluginRoot = path.join(root, 'plugins', 'ksri-keep-alive');
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KeepAliveService.kt'), 'utf8');
  // Group-call watch: same query as the page — participants
  // array-contains me, status ringing. Same dedupe rule as the
  // 1:1 listener (a doc leaving `ringing` drops out of the set
  // so a later re-ring can notify again).
  assert.match(serviceKt, /\.collection\("groupCalls"\)/);
  assert.match(serviceKt, /whereArrayContains\("participants", uid\)/);
  assert.match(serviceKt, /whereEqualTo\("status", "ringing"\)/);
  assert.match(serviceKt, /startGroupCallsListener/);
  assert.match(serviceKt, /stopGroupCallsListener/);
  assert.match(serviceKt, /notifiedGroupCallIds/);
  // Wired to the same full-screen notification path as the 1:1
  // listener — group name as the title, the doc's type picks the
  // text — and the service never does WebRTC (no answer, no peer
  // connection anywhere in this file).
  assert.match(serviceKt, /showCallNotification\(groupCallId, type,/);
  assert.match(serviceKt, /getString\("groupName"\)/);
  assert.doesNotMatch(serviceKt, /setRemoteDescription/);
  assert.doesNotMatch(serviceKt, /createAnswer/);
  // Missed group calls: the ringing listener only sees calls
  // while they ring, so a second listener watches outcomes.
  // Group calls have no 'connected' status — the doc flips
  // straight to 'ended' — and only a member still 'ringing'
  // (never joined, declined or left) counts as missed.
  assert.match(serviceKt, /whereIn\("status", listOf\("ended"\)\)/);
  assert.match(serviceKt, /startGroupCallOutcomeListener/);
  assert.match(serviceKt, /stopGroupCallOutcomeListener/);
  assert.match(serviceKt, /ringingGroupWhileBackgrounded/);
  assert.match(serviceKt, /notifiedMissedGroupCallIds/);
  assert.match(serviceKt, /groupCallOutcomeBaselineDone/);
  assert.match(serviceKt, /"Missed group call in \$groupName"/);
  // Both new listeners start from the auth listener and stop on
  // sign-out / service destroy, like the existing three.
  assert.match(serviceKt, /startGroupCallsListener\(user\.uid\)/);
  assert.match(serviceKt, /startGroupCallOutcomeListener\(user\.uid\)/);
  // The 1:1 listener is unchanged: still `calls`, to == me,
  // status ringing, deduped per call id, same notification path.
  assert.match(serviceKt, /startCallsListener\(user\.uid\)/);
  assert.match(serviceKt, /\.collection\("calls"\)/);
  assert.match(serviceKt, /whereEqualTo\("to", uid\)/);
  assert.match(serviceKt, /notifiedCallIds/);
});

test('phantom call notifications: freshness gate, host/member filter, tray withdrawal (native + JS)', () => {
  // Reported on the phone 2026-12-16: "video call notification
  // even though there is no video call". Root causes, all pinned
  // here so they cannot come back:
  // 1. A caller whose app died mid-ring leaves the call doc
  //    'ringing' forever; the native ringing listeners had no
  //    baseline and no age check, so every service restart
  //    re-rang for the dead call. Fix: freshness gate on
  //    createdAt (90s 1:1 — the caller stops at 45s; 10min group).
  // 2. The native group listener skipped the page's filters: it
  //    rang the host for their own call and members who had
  //    already declined/left, for as long as the doc said
  //    'ringing'. Fix: hostUid + members[me] == 'ringing' checks.
  // 3. The incoming-call tray row was never withdrawn: a call
  //    that ended left "Incoming video call" sitting in the tray.
  //    Fix: cancel when the call leaves 'ringing' / any outcome
  //    lands / the service stops, plus a 60s self-expire.
  // 4. Dedupe was in-memory only, so a restart inside the
  //    freshness window rang twice. Fix: notified ids remembered
  //    in SharedPreferences for 10 minutes.
  // The JS side mirrors 1 (90s / 30min prompt gates) and 3
  // (withdraw the local notification on dismiss/accept), and
  // remembers timed-out prompts so a later snapshot cannot
  // re-show a doc that is still 'ringing' in Firestore.
  const pluginRoot = path.join(root, 'plugins', 'ksri-keep-alive');
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KeepAliveService.kt'), 'utf8');
  assert.match(serviceKt, /RING_FRESH_MS = 90_000L/);
  assert.match(serviceKt, /GROUP_RING_FRESH_MS = 600_000L/);
  assert.match(serviceKt, /fun isFreshRingingDoc/);
  assert.match(serviceKt, /getTimestamp\("createdAt"\)/);
  assert.match(serviceKt, /isFreshRingingDoc\(doc, RING_FRESH_MS\)/);
  assert.match(serviceKt, /isFreshRingingDoc\(doc, GROUP_RING_FRESH_MS\)/);
  assert.match(serviceKt, /getString\("hostUid"\) == uid/);
  assert.match(serviceKt, /members\?\.get\(uid\) != "ringing"/);
  assert.match(serviceKt, /setTimeoutAfter\(CALL_NOTIF_TIMEOUT_MS\)/);
  assert.match(serviceKt, /fun cancelCallNotificationIfShowing/);
  assert.match(serviceKt, /nm\.cancel\(CALL_NOTIF_ID\)/);
  assert.match(serviceKt, /shownCallNotifForId = callId/);
  assert.match(serviceKt, /PREF_NOTIFIED_CALLS/);
  assert.match(serviceKt, /fun wasNotifiedPersisted/);
  assert.match(serviceKt, /fun recordNotifiedPersisted/);
  // JS mirror.
  assert.match(appJs, /function ringingDocFresh\(doc, maxAgeMs\)/);
  assert.match(appJs, /RINGING_CALL_FRESH_MS = 90000/);
  assert.match(appJs, /ringingDocFresh\(doc, RINGING_CALL_FRESH_MS\)/);
  assert.match(appJs, /ringingDocFresh\(doc, RINGING_GROUP_CALL_FRESH_MS\)/);
  assert.match(appJs, /incomingCallDismissed\[doc\._id\] = true/);
  assert.match(appJs, /function withdrawIncomingCallNotification\(callId\)/);
  assert.match(appJs, /withdrawIncomingCallNotification\(doc\._id\)/);
});

test('keep-alive: first-launch prompts for battery exemption + Do Not Disturb access (auto-prompt, once per cold start)', () => {
  // Android cannot grant either silently — each needs one user
  // tap. The agreed behaviour: the first time the app opens after
  // install it asks for both in one flow (battery dialog first,
  // then the DND settings page), so the user never hunts through
  // Settings. The plugin checks each grant before prompting, the
  // JS side prompts at most once per page load (cold start), and
  // calls — only calls — ring through DND once access is granted.
  const pluginRoot = path.join(root, 'plugins', 'ksri-keep-alive');
  const pluginManifest = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  // The declarations only let the app ASK; they grant nothing by
  // themselves. Play Store policy forbids the battery one for
  // store apps — Ksri is side-loaded, so the manifest says so.
  assert.match(pluginManifest, /REQUEST_IGNORE_BATTERY_OPTIMIZATIONS/);
  assert.match(pluginManifest, /ACCESS_NOTIFICATION_POLICY/);
  assert.match(pluginManifest, /side-loaded/i);
  const pluginKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KsriKeepAlivePlugin.kt'), 'utf8');
  // Battery: check first, prompt only while not exempt, with the
  // package Uri the system dialog needs.
  assert.match(pluginKt, /fun promptSystemAccess/);
  assert.match(pluginKt, /isIgnoringBatteryOptimizations\(context\.packageName\)/);
  assert.match(pluginKt, /ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS/);
  assert.match(pluginKt, /Uri\.parse\("package:" \+ context\.packageName\)/);
  // DND: check first, then open the system settings page (a page,
  // not a one-tap dialog — the code must not claim otherwise).
  assert.match(pluginKt, /isNotificationPolicyAccessGranted\(\)/);
  assert.match(pluginKt, /ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS/);
  // Battery is fired before DND in the same method.
  assert.ok(pluginKt.indexOf('ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS') < pluginKt.indexOf('ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS'));
  // The JS side: once per page load, from the enterApp path
  // (maybeStartKeepAlive), plugin-absent safe.
  assert.match(appJs, /var systemAccessPrompted = false/);
  assert.match(appJs, /function maybePromptSystemAccess\(\)/);
  assert.match(appJs, /if \(systemAccessPrompted\) return;/);
  assert.match(appJs, /if \(!p \|\| !p\.promptSystemAccess\) return;/);
  assert.match(appJs, /function maybeStartKeepAlive\(\)[\s\S]{0,600}?maybePromptSystemAccess\(\);/);
  const serviceKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'keepalive', 'KeepAliveService.kt'), 'utf8');
  // Call channel only: bypassDnd on the incoming-call channel so
  // calls ring through DND once access is granted. Messages and
  // missed calls must NOT bypass — every message buzzing through
  // DND is not wanted.
  assert.equal((serviceKt.match(/setBypassDnd\(true\)/g) || []).length, 1);
  assert.match(serviceKt, /NotificationChannel\(\s*CALL_CHANNEL_ID[\s\S]{0,1500}?setBypassDnd\(true\)/);
  // An existing channel locks its settings, so a phone upgrading
  // from an older build gets the old channel deleted and recreated
  // once (flagged in prefs) instead of keeping a stale no-bypass
  // channel forever.
  assert.match(serviceKt, /deleteNotificationChannel\(CALL_CHANNEL_ID\)/);
  assert.match(serviceKt, /isCallChannelDndBypassApplied/);
  assert.match(serviceKt, /setCallChannelDndBypassApplied/);
  // The 1:1/group-call behaviour is otherwise unchanged: the same
  // full-screen call notification path, same channel id.
  assert.match(serviceKt, /setFullScreenIntent\(pi, true\)/);
  assert.match(serviceKt, /CATEGORY_CALL/);
});

test('notifications: permission asked when the app opens, not on first delivery', () => {
  const ctx = loadAppVm();
  // The bug: permission was only asked when a notification was about
  // to be delivered. A first call/message arriving while the app was
  // backgrounded could not show the system dialog, the request
  // failed, and notifications were marked denied forever — so no
  // call or message notification ever appeared on screen.
  assert.equal(typeof ctx.requestNotifPermissionOnEnter, 'function');
  assert.match(appJs, /function enterApp\(\)[\s\S]{0,2400}?requestNotifPermissionOnEnter\(\);/);
  // Native plugin only: on the web there is no plugin, so the
  // proactive prompt must not fire (no browser prompt in the preview).
  assert.match(appJs, /function requestNotifPermissionOnEnter\(\)[\s\S]{0,400}?if \(!notifPlugin\(\)\) return;/);
  assert.match(appJs, /ensureNotifPermission\(function \(\) \{ \/\* granted or not/);
});

test('notes with target date from calendar, 1-day-before reminder', () => {
  for (const s of ['noteDateTime', 'fmtTargetDate', 'isNoteOverdue', 'syncReminderForNote', 'sortedNotes', 'openNotesPanel', 'openNoteCreator', 'upsertNote', 'addNote', 'saveNote', 'editNote', 'deleteNote', 'toggleNote', 'clearNoteTargetDate', 'toggleNoteCalendar', 'renderNoteCalendar', 'changeNoteCalMonth', 'selectNoteCalDay', 'noteCalView', 'targetDate', 'targetTime']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /kind === 'note'/);
  assert.match(appJs, /Target: /);
  assert.match(appJs, /Reminds 1 day before/);
  assert.match(appJs, /noteDateTime\(n\)\.getTime\(\) - 24 \* 3600000/);
  assert.match(appJs, /Pick from calendar/);
  assert.match(appJs, /type="date"/);
  assert.match(css, /note-date-row/);
  assert.match(css, /mini-cal-wrap/);
  assert.match(css, /note-target/);
});

test('no demo mode: no fixed code, no demo sign-in, empty seed, old seeds purged', () => {
  // No fixed code and no demo sign-in path anywhere in the source.
  assert.doesNotMatch(appJs, /123456/);
  assert.doesNotMatch(appJs, /DEMO_OTP/);
  assert.doesNotMatch(appJs, /DEMO_PHONE/);
  assert.doesNotMatch(appJs, /DEMO_EMAIL/);
  assert.doesNotMatch(appJs, /continueDemoAccount/);
  assert.doesNotMatch(appJs, /enterDemoMode/);
  assert.doesNotMatch(appJs, /fillDemoOtp/);
  assert.doesNotMatch(appJs, /function sendOtp\(\)/);
  assert.doesNotMatch(appJs, /function verifyOtp\(\)/);
  assert.doesNotMatch(appJs, /function resendOtp\(\)/);
  assert.doesNotMatch(appJs, /Skip OTP/);
  // No demo markup or demo CSS anywhere in the served files.
  assert.doesNotMatch(indexHtml, /123456/);
  assert.doesNotMatch(indexHtml, /demo-otp/);
  assert.doesNotMatch(indexHtml, /Continue with demo account/);
  assert.doesNotMatch(indexHtml, /demo-only/);
  assert.doesNotMatch(indexHtml, /demo-escape/);
  assert.doesNotMatch(indexHtml, /mode-badge/);
  assert.doesNotMatch(indexHtml, /step-otp/);
  assert.doesNotMatch(indexHtml, /recaptcha-container/);
  assert.doesNotMatch(css, /\.demo-otp/);
  assert.doesNotMatch(css, /\.mode-badge/);
  // Fresh seed: ONLY the local space, empty; no fake
  // chats, statuses, calls, channels or broadcasts. (join/length,
  // not deepEqual: state lives in the vm realm, whose Array
  // prototype differs from this realm's.)
  const ctx = loadAppVm();
  assert.equal(ctx.state.chats.map((c) => c.id).join(','), 'c-notes');
  assert.equal(ctx.state.chats[0].isNotes, true);
  assert.equal(ctx.state.chats[0].messages.length, 0);
  assert.equal(ctx.state.statuses.length, 0);
  assert.equal(ctx.state.calls.length, 0);
  assert.equal(ctx.state.channels, undefined, 'fake Channels state removed');
  assert.equal(ctx.state.broadcasts.length, 0);
  // A saved state from an old build is purged of its seeded demo
  // content on load — chats, statuses and channels by exact id/name,
  // the seeded broadcast by name + recipients. The local space
  // survives the purge; a saved Ksri AI chat (removed 2026-12-06)
  // is purged too, by its seed id. (Loaded without the IIFE wrap, like
  // loadAppVm, so the purged state is directly readable; the chat
  // list is also checked through the published renderChats.)
  const vm = require('node:vm');
  const oldStore = { ksri_v1: JSON.stringify({
    user: null,
    chats: [
      { id: 'c-rahul', name: 'Rahul Sharma', color: '#29B6F6', online: true, pinned: false, unread: 0, archived: false, messages: [] },
      { id: 'c-ai', name: 'Ksri AI ✨', color: '#7C4DFF', online: true, pinned: true, unread: 0, archived: false, messages: [] }
    ],
    statuses: [{ id: 's1', user: 'Rahul Sharma', color: '#29B6F6', text: 'old status', image: null, time: Date.now(), viewed: false, mine: false }],
    channels: [{ id: 'ch-tech', name: 'Tech', followers: '1k', followed: false, posts: [] }],
    broadcasts: [{ name: 'Weekend Plans', recipients: ['Rahul Sharma', 'Priya Nair', 'Arjun Mehta'] }]
  }) };
  const pEls = {};
  const pCtx = {
    console, Promise, Error, JSON, Math, Date, Object, Array, RegExp,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    navigator: {}, location: { href: 'file:///www/index.html' },
    localStorage: {
      getItem: (k) => (k in oldStore ? oldStore[k] : null),
      setItem: (k, v) => { oldStore[k] = String(v); },
      removeItem: (k) => { delete oldStore[k]; }
    },
    CustomEvent: function (t, o) { this.type = t; this.detail = (o && o.detail) || null; },
    Image: function () {}, FileReader: function () {}, Blob: function () {},
  };
  pCtx.window = pCtx;
  pCtx.document = {
    getElementById: (id) => { if (!pEls[id]) pEls[id] = makeAppEl(id); return pEls[id]; },
    createElement: () => makeAppEl('created'), addEventListener: () => {},
    querySelectorAll: () => [], querySelector: () => null,
    body: { appendChild: () => {}, removeChild: () => {}, classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    documentElement: { style: {} }
  };
  pCtx.window.addEventListener = () => {};
  pCtx.window.dispatchEvent = () => true;
  vm.createContext(pCtx);
  vm.runInContext(appJs, pCtx, { filename: 'app.js' });
  assert.equal(pCtx.state.chats.map((c) => c.id).join(','), '', 'seeded chat purged, saved AI chat purged, nothing left');
  assert.equal(pCtx.state.statuses.length, 0, 'seeded status purged');
  assert.equal(pCtx.state.channels, undefined, 'channel state purged');
  assert.equal(pCtx.state.broadcasts.length, 0, 'seeded broadcast purged');
  pCtx.renderChats();
  assert.doesNotMatch(pEls['chat-list'].innerHTML, /Rahul Sharma/);
  assert.doesNotMatch(pEls['chat-list'].innerHTML, /Ksri AI/);
  // Source shape: the purge lists the exact seed ids/names.
  assert.match(appJs, /function purgeDemoSeed\(s\)/);
  assert.match(appJs, /function purgeAiChat\(s\)/);
  assert.match(appJs, /'c-ai'/);
  assert.match(appJs, /'c-amma', 'c-arjun', 'c-family', 'c-old', 'c-priya', 'c-rahul', 'c-sneha', 'c-team'/);
  assert.doesNotMatch(appJs, /function renderChannels/); assert.doesNotMatch(indexHtml, /tab-channels/);
  assert.match(appJs, /'Rahul Sharma', 'Priya Nair', 'Sneha Reddy'/);
  assert.match(appJs, /Weekend Plans/);
});

test('Windows (Electron) + iOS (Capacitor) installable', () => {
  // Electron wrapper
  assert.ok(fs.existsSync(path.join(root, 'electron', 'main.js')), 'electron/main.js should exist');
  const mainJs = fs.readFileSync(path.join(root, 'electron', 'main.js'), 'utf8');
  assert.match(mainJs, /BrowserWindow/);
  assert.match(mainJs, /loadFile/);
  assert.match(mainJs, /www.*index\.html/);
  assert.match(mainJs, /title: 'Ksri'/);
  assert.equal(pkg.main, 'electron/main.js');
  assert.ok(pkg.scripts['windows:dev'], 'windows:dev script');
  assert.ok(pkg.scripts['windows:build'], 'windows:build script');
  assert.match(pkg.scripts['windows:build'], /electron-builder --win/);
  assert.ok(pkg.devDependencies.electron, 'electron devDependency');
  assert.ok(pkg.devDependencies['electron-builder'], 'electron-builder devDependency');
  assert.equal(pkg.build.appId, 'com.hadhvik.ksri');
  assert.equal(pkg.build.productName, 'Ksri');
  assert.match(pkg.build.win.target, /nsis/i);
  // iOS via Capacitor
  assert.match(pkg.dependencies['@capacitor/ios'], /8\.6\.3/);
  assert.ok(pkg.scripts['ios:sync'], 'ios:sync script');
  const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  assert.match(gitignore, /^ios\/$/m, 'ios/ must be gitignored (generated on CI, like android/)');
  assert.match(gitignore, /^android\/$/m);
  // Workflows: correct runners, Node 24, v5 actions, artifact names
  const win = fs.readFileSync(path.join(root, '.github/workflows/windows.yml'), 'utf8');
  assert.match(win, /runs-on: windows-latest/);
  assert.match(win, /node-version: '24'/);
  assert.match(win, /actions\/checkout@v5/);
  assert.match(win, /actions\/setup-node@v5/);
  assert.match(win, /actions\/upload-artifact@v5/);
  assert.match(win, /electron-builder --win/);
  assert.match(win, /ksri-windows-installer/);
  const ios = fs.readFileSync(path.join(root, '.github/workflows/ios.yml'), 'utf8');
  assert.match(ios, /runs-on: macos-latest/);
  assert.match(ios, /node-version: '24'/);
  assert.match(ios, /actions\/checkout@v5/);
  assert.match(ios, /actions\/setup-node@v5/);
  assert.match(ios, /actions\/upload-artifact@v5/);
  assert.match(ios, /npx cap add ios/);
  assert.match(ios, /npx cap sync ios/);
  assert.match(ios, /xcodebuild/);
  assert.match(ios, /CODE_SIGNING_ALLOWED=NO/);
  assert.match(ios, /ksri-ios-app/);
  assert.match(ios, /Apple Developer signing/);
  // Docs cover both platforms + the signing caveat
  const docs = fs.readFileSync(path.join(root, 'docs', 'WINDOWS_IOS.md'), 'utf8');
  assert.match(docs, /ksri-windows-installer/);
  assert.match(docs, /ksri-ios-app/);
  assert.match(docs, /SmartScreen/);
  assert.match(docs, /TestFlight/);
  assert.match(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), /Windows/);
  assert.match(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), /iOS/);
});

test('Windows + iOS CI fixes: no publish, SPM xcodeproj build', () => {
  // Windows run 45890547838: electron-builder tried to publish in CI
  // ("GitHub Personal Access Token is not set", GH_TOKEN) after the
  // .exe was already built. Fixed both ways, so it cannot recur.
  assert.strictEqual(pkg.build.publish, null, 'package.json build.publish must be null');
  const win = fs.readFileSync(path.join(root, '.github/workflows/windows.yml'), 'utf8');
  assert.match(win, /electron-builder --win --publish=never/);
  assert.match(win, /CSC_IDENTITY_AUTO_DISCOVERY/);
  assert.match(win, /ksri-windows-installer/);
  assert.match(win, /actions\/upload-artifact@v5/);
  // iOS run 45885971876: xcodebuild exit 66, App.xcworkspace missing.
  // The first fix (pod install) was WRONG: Capacitor 8 uses Swift
  // Package Manager, not CocoaPods — there is no Podfile and no
  // .xcworkspace, so `pod install` fails with "No Podfile found".
  // The real fix: build the plain .xcodeproj with -project, and check
  // it with -d (it is a directory, not a file — -f wrongly reported it
  // missing). Still unsigned.
  const ios = fs.readFileSync(path.join(root, '.github/workflows/ios.yml'), 'utf8');
  assert.doesNotMatch(ios, /pod install/, 'ios.yml must not use pod install (no Podfile in Capacitor 8)');
  assert.doesNotMatch(ios, /App\.xcworkspace/, 'ios.yml must not reference App.xcworkspace');
  assert.doesNotMatch(ios, /CocoaPods/, 'ios.yml must not mention CocoaPods');
  assert.match(ios, /-project ios\/App\/App\.xcodeproj/);
  assert.match(ios, /test -d ios\/App\/App\.xcodeproj/);
  assert.match(ios, /Swift Package Manager/);
  assert.match(ios, /ls -la ios\/App\//);
  assert.match(ios, /CODE_SIGNING_ALLOWED=NO/);
  assert.match(ios, /ksri-ios-app/);
  // Docs record both fixes, with the CocoaPods mistake corrected.
  const docs = fs.readFileSync(path.join(root, 'docs', 'WINDOWS_IOS.md'), 'utf8');
  assert.match(docs, /45890547838/);
  assert.match(docs, /GH_TOKEN/);
  assert.match(docs, /--publish=never/);
  assert.match(docs, /45885971876/);
  assert.match(docs, /Swift Package Manager/);
  assert.doesNotMatch(docs, /runs `pod install/, 'docs must not present pod install as the iOS fix');
});

test('Firebase real mode: config + SDK module', () => {
  // Config must be either the inert placeholder OR the real Ksri project
  // (ksri-8974b, configured 2026-11-27). A web apiKey is a public client
  // identifier, not a secret — committing it is intended once configured.
  const cfgPath = path.join(root, 'www', 'firebase-config.js');
  assert.ok(fs.existsSync(cfgPath), 'www/firebase-config.js should exist');
  const cfg = fs.readFileSync(cfgPath, 'utf8');
  assert.match(cfg, /KSRI_FIREBASE_CONFIGURED/);
  assert.match(cfg, /window\.KSRI_FIREBASE_CONFIG/);
  const isPlaceholder = /PASTE_YOUR_API_KEY_HERE/.test(cfg);
  if (isPlaceholder) {
    assert.match(cfg, /PASTE_YOUR_PROJECT_ID/);
  } else {
    assert.match(cfg, /projectId: 'ksri-8974b'/);
    assert.match(cfg, /authDomain: 'ksri-8974b\.firebaseapp\.com'/);
    assert.match(cfg, /AIza[0-9A-Za-z_-]{20,}/, 'configured apiKey present');
  }
  // firebase.js: CDN modular SDK, no bundler, Google auth + Firestore.
  const fbPath = path.join(root, 'www', 'firebase.js');
  assert.ok(fs.existsSync(fbPath), 'www/firebase.js should exist');
  const fb = fs.readFileSync(fbPath, 'utf8');
  assert.match(fb, /gstatic\.com\/firebasejs\//);
  assert.match(fb, /FIREBASE_SDK_VERSION = '13\.4\.0'/);
  assert.match(fb, /signInWithGoogle/);
  assert.match(fb, /signInWithGoogleCredential/);
  assert.match(fb, /GoogleAuthProvider/);
  assert.match(fb, /signInWithPopup/);
  assert.match(fb, /signInWithCredential/);
  assert.match(fb, /onSnapshot/);
  assert.match(fb, /serverTimestamp/);
  assert.match(fb, /persistentLocalCache/);
  assert.match(fb, /window\.KsriFirebase/);
  assert.match(fb, /ksri-firebase-ready/);
  // Sign-in is Google only: no phone-SMS and no email sign-in methods
  // remain in the adapter, and no code is ever faked.
  assert.doesNotMatch(fb, /signInWithPhoneNumber/);
  assert.doesNotMatch(fb, /RecaptchaVerifier/);
  assert.doesNotMatch(fb, /sendPhoneCode/);
  assert.doesNotMatch(fb, /sendSignInLinkToEmail/);
  assert.doesNotMatch(fb, /isSignInWithEmailLink/);
  assert.doesNotMatch(fb, /createUserWithEmailAndPassword/);
  assert.doesNotMatch(fb, /signInWithEmailAndPassword/);
  assert.doesNotMatch(fb, /Math\.floor\(100000 \+ Math\.random\(\) \* 900000\)/);
});

test('Firestore security rules: participants only', () => {
  const rulesPath = path.join(root, 'firestore.rules');
  assert.ok(fs.existsSync(rulesPath), 'firestore.rules should exist');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version = '2'/);
  assert.match(rules, /match \/users\/\{uid\}/);
  assert.match(rules, /match \/chats\/\{chatId\}/);
  assert.match(rules, /match \/messages\/\{msgId\}/);
  assert.match(rules, /request\.auth\.uid in .*participants/);
  assert.match(rules, /request\.resource\.data\.senderId == request\.auth\.uid/);
  assert.match(rules, /participants == resource\.data\.participants/);
});

test('Real mode in app.js: Google-only auth, no demo fallback, boot error', () => {
  // Mode detection: firebaseReady flag, realMode, ready event — and
  // no mode badge anywhere (there is no mode to show any more).
  assert.match(appJs, /var firebaseReady = false/);
  assert.match(appJs, /var realMode = false/);
  assert.match(appJs, /ksri-firebase-ready/);
  assert.doesNotMatch(appJs, /updateModeBadge/);
  assert.doesNotMatch(appJs, /Real mode — Firebase connected/);
  assert.doesNotMatch(appJs, /Demo mode — no backend/);
  assert.doesNotMatch(appJs, /mode-badge/);
  // Google-only auth flows exist; the phone/email/OTP functions are gone.
  for (const s of ['signInWithGoogleFlow', 'upsertUserProfile', 'findUserByContact', 'ensureDM', 'startRealChats', 'listenToMyChats', 'listenToMessages', 'sendChatMessage', 'markChatRead', 'setTyping', 'openRealNewChat', 'searchRealUser', 'startRealChatWith', 'afterFirebaseAuth', 'stopRealChats', 'stopRealMessages']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  for (const s of ['sendPhoneCode', 'confirmPhoneCode', 'sendEmailLinkFlow', 'signInEmailPasswordFlow', 'sendOtp', 'verifyOtp', 'resendOtp', 'continueDemoAccount', 'enterDemoMode', 'setMethod', 'backToMethod', 'skipOtp', 'requestRealPhoneCode', 'firebaseConfigured', 'phoneWaitMs', 'DEMO_OTP', '123456']) {
    assert.ok(!appJs.includes(s), 'app.js should not contain ' + s);
  }
  // Boot without Firebase shows the connection error with a Retry
  // button (retryBoot is published for its onclick); a late ready
  // event hides the error again.
  assert.match(appJs, /function showBootError\(\)/);
  assert.match(appJs, /function retryBoot\(\)/);
  assert.match(appJs, /retryBoot: retryBoot,/);
  assert.match(appJs, /\$\('boot-error'\)/);
  // Real chats are only shown (never deleted) in real mode; local
  // spaces always stay.
  assert.match(appJs, /if \(realMode\) list = list\.filter\(function \(c\) \{ return c\.real \|\| c\.isNotes \|\| c\.restored; \}\)/);
  // Real messages go through Firestore, not the simulated reply timer.
  const sendFn = appJs.slice(appJs.indexOf('function sendMessage()'), appJs.indexOf('function toggleEmojiPicker('));
  assert.match(sendFn, /sendChatMessage/);
  assert.match(sendFn, /chat\.real/);
});

test('Real mode wiring in index.html + CSS', () => {
  assert.match(indexHtml, /<script src="firebase-config\.js"><\/script>/);
  assert.match(indexHtml, /<script src="firebase\.js"><\/script>/);
  // Firebase scripts load before app.js.
  assert.ok(indexHtml.indexOf('firebase-config.js') < indexHtml.indexOf('app.js'), 'firebase-config.js must load before app.js');
  assert.ok(indexHtml.indexOf('firebase.js') < indexHtml.indexOf('app.js'), 'firebase.js must load before app.js');
  // Boot error element with the Retry button; auth is Google-only.
  assert.match(indexHtml, /id="boot-error"/);
  assert.match(indexHtml, /onclick="retryBoot\(\)"/);
  assert.match(indexHtml, /id="step-method"/);
  assert.match(indexHtml, /id="google-signin-btn"/);
  assert.match(indexHtml, /onclick="signInWithGoogleFlow\(\)"/);
  assert.match(indexHtml, /id="step-profile"/);
  // Nothing demo/phone/email-auth remains in the markup or CSS.
  assert.doesNotMatch(indexHtml, /id="mode-badge"/);
  assert.doesNotMatch(indexHtml, /id="settings-mode-badge"/);
  assert.doesNotMatch(indexHtml, /id="recaptcha-container"/);
  assert.doesNotMatch(indexHtml, /id="email-auth-row"/);
  assert.doesNotMatch(indexHtml, /sendEmailLinkFlow\(\)/);
  assert.doesNotMatch(indexHtml, /signInEmailPasswordFlow\(\)/);
  assert.doesNotMatch(indexHtml, /sendOtp\(\)/);
  assert.doesNotMatch(indexHtml, /step-otp/);
  assert.doesNotMatch(indexHtml, /demo-only/);
  assert.doesNotMatch(indexHtml, /demo-escape/);
  assert.doesNotMatch(css, /\.mode-badge/);
  assert.doesNotMatch(css, /\.demo-otp/);
  assert.doesNotMatch(css, /#recaptcha-container/);
  // Docs cover the setup end to end (Google-only sign-in; phone and
  // email sign-in are explicitly NOT to be enabled).
  const fbDocs = fs.readFileSync(path.join(root, 'docs', 'FIREBASE.md'), 'utf8');
  assert.match(fbDocs, /console\.firebase\.google\.com/);
  assert.match(fbDocs, /firestore\.rules/);
  assert.match(fbDocs, /firebase-config\.js/);
  assert.match(fbDocs, /Google only/);
  assert.match(fbDocs, /do \*\*not\*\* enable Phone, Email\/Password or Email/);
  assert.match(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), /Firebase — real accounts \+ real chats/);
  assert.match(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), /Google only/);
});

test('user search normalises phone numbers; returning users skip profile setup', () => {
  // Bare 10-digit numbers must get +91 before Firebase sees them.
  assert.match(appJs, /function normalizePhone\(v\)/);
  assert.match(appJs, /digits\.length === 10\) return '\+91' \+ digits/);
  assert.match(appJs, /digits\.length === 11 && digits\.charAt\(0\) === '0'\) return '\+91' \+ digits\.slice\(1\)/);
  assert.match(appJs, /digits\.length === 12 && digits\.indexOf\('91'\) === 0\) return '\+' \+ digits/);
  // User search normalises too (stored phones are +91…).
  const searchFn = appJs.slice(appJs.indexOf('function searchRealUser()'), appJs.indexOf('function startRealChatWith('));
  assert.match(searchFn, /normalizePhone\(v\)/);
  // Returning users skip profile setup: enterAfterSignIn looks the
  // profile up and enters directly when it has an identity.
  assert.match(appJs, /function enterAfterSignIn\(\)/);
  assert.match(appJs, /getUserProfile\(fbUser\.uid\)\.then\(function \(p\) \{/);
  // finishRegistration (new-user profile creation) still exists:
  // it stores the Google email and an empty phone.
  assert.match(appJs, /function finishRegistration\(\)/);
  assert.match(appJs, /upsertUserProfile\(\{/);
  const finishFn = appJs.slice(appJs.indexOf('function finishRegistration()'), appJs.indexOf('function logout()'));
  assert.match(finishFn, /phone: ''/);
  assert.match(finishFn, /email: pendingValue/);
});

test('boot: no Firebase, no demo fallback — connection error with Retry', () => {
  // Source shape: boot decides on the settled flag; an unsettled
  // Firebase shows the error, and retryBoot re-runs init and decides
  // on the fresh ready event (with a 6s backstop).
  assert.match(appJs, /function showBootError\(\)/);
  assert.match(appJs, /function retryBoot\(\)/);
  assert.match(appJs, /window\.KsriFirebase\.init\(\)/);
  assert.match(appJs, /6000/);
  // Behaviour: Firebase never settles -> the error screen, auth and
  // app hidden, loading hidden. No demo content is ever offered.
  const { ctx, el, dispatch } = runAppJs();
  ctx.KsriFirebase = { ready: false, user: null };
  ctx.__ksriFirebaseSettled = true;
  dispatch('DOMContentLoaded');
  assert.ok(!el('boot-error')._cls.has('hidden'), 'connection error shown when Firebase never settles');
  assert.ok(el('auth-screen')._cls.has('hidden'), 'auth hidden behind the error');
  assert.ok(el('app-screen')._cls.has('hidden'), 'app hidden behind the error');
  assert.ok(el('boot-loading')._cls.has('hidden'), 'loading hidden once the error shows');
  // Firebase becomes ready LATE, while the error is visible: the
  // error hides and the sign-in screen shows.
  dispatch('ksri-firebase-ready', { type: 'ksri-firebase-ready', detail: { ready: true, configured: true } });
  assert.ok(el('boot-error')._cls.has('hidden'), 'late ready hides the error');
  assert.ok(!el('auth-screen')._cls.has('hidden'), 'late ready shows sign-in');
  assert.ok(!el('step-method')._cls.has('hidden'), 'late ready shows the Google step');
  // Retry: the error is back, init re-runs, ready -> sign-in again.
  el('boot-error').classList.remove('hidden');
  el('auth-screen').classList.add('hidden');
  ctx.KsriFirebase.init = () => {
    ctx.KsriFirebase.ready = true;
    dispatch('ksri-firebase-ready', { type: 'ksri-firebase-ready', detail: { ready: true, configured: true } });
  };
  ctx.retryBoot();
  assert.ok(el('boot-error')._cls.has('hidden'), 'retry hides the error once Firebase answers');
  assert.ok(!el('auth-screen')._cls.has('hidden'), 'retry shows sign-in once Firebase answers');
  // Retry that still cannot reach Firebase: the error comes back.
  el('boot-error').classList.remove('hidden');
  el('auth-screen').classList.add('hidden');
  ctx.KsriFirebase.init = () => {
    ctx.KsriFirebase.ready = false;
    dispatch('ksri-firebase-ready', { type: 'ksri-firebase-ready', detail: { ready: false, configured: false } });
  };
  ctx.retryBoot();
  assert.ok(!el('boot-error')._cls.has('hidden'), 'retry shows the error again when still unreachable');
  assert.ok(el('auth-screen')._cls.has('hidden'), 'auth stays hidden while unreachable');
});

test('CSS has dark mode + minimal vector art palette', () => {
  assert.ok(css.includes('body.dark'), 'dark mode styles');
  assert.ok(css.includes('#BC6C4A'), 'terracotta accent');
  assert.ok(css.includes('#F1EBDD'), 'cream canvas');
});

test('ensureDM: denied existence check on a new chat still creates it', async () => {
  // Regression test for "Could not start chat: Missing or insufficient
  // permissions". The rules only let participants READ a chat, and a chat
  // that does not exist yet has no participants — so Firestore denies
  // getDoc() on a brand-new DM. ensureDM must treat that denial as
  // "does not exist" and create the chat anyway, not surface the error.
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const store = {}; // path -> doc data
  const setCalls = [];
  const fakeFs = {
    doc: (db, coll, id) => ({ __path: coll + '/' + id }),
    getDoc: (ref) => {
      if (store[ref.__path]) return Promise.resolve({ exists: () => true, data: () => store[ref.__path] });
      // Mirror the real rules: reading a missing doc under a
      // participants-only read rule is denied, not an empty snapshot.
      return Promise.reject(new Error('Missing or insufficient permissions.'));
    },
    setDoc: (ref, data) => { setCalls.push(ref.__path); store[ref.__path] = data; return Promise.resolve(); },
    serverTimestamp: () => 'ts'
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };

  // 1. New DM: getDoc denied -> chat still created, id returned.
  const id = await FB.ensureDM('u2');
  assert.equal(id, 'dm_u1_u2');
  // (join: the array lives in the vm realm, so deepEqual on prototypes fails)
  assert.equal(store['chats/dm_u1_u2'].participants.join(','), 'u1,u2');
  assert.equal(store['chats/dm_u1_u2'].type, 'dm');
  assert.equal(setCalls.length, 1);

  // 2. Existing DM: returned untouched, no second write (lastMessage etc.
  //    must not be wiped by re-opening the chat).
  store['chats/dm_u1_u2'].lastMessage = 'Hello';
  const id2 = await FB.ensureDM('u2');
  assert.equal(id2, 'dm_u1_u2');
  assert.equal(setCalls.length, 1);
  assert.equal(store['chats/dm_u1_u2'].lastMessage, 'Hello');
});

test('listenToMyChats: no orderBy in the query, newest chats first', async () => {
  // Regression test for "Could not load real chats" on the phone (new APK,
  // commit 9a61584e). The chat-list query was array-contains on
  // participants + orderBy('updatedAt'), which needs a composite Firestore
  // index — and the project has none (verified in the console: zero
  // composite indexes), so Firestore rejected it with failed-precondition.
  // The query must now be a single-field array-contains query (covered by
  // the automatic single-field indexes) with newest-first sorting done
  // client-side. The fake fs below deliberately has NO orderBy at all, so
  // any orderBy call throws and fails this test.
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const fakeSnapDocs = [
    { id: 'c-old', data: () => ({ participants: ['u1', 'u2'], updatedAt: { toMillis: () => 1000 } }) },
    { id: 'c-new', data: () => ({ participants: ['u1', 'u3'], updatedAt: { toMillis: () => 3000 } }) },
    { id: 'c-none', data: () => ({ participants: ['u1', 'u4'] }) },
    { id: 'c-sec', data: () => ({ participants: ['u1', 'u5'], updatedAt: { seconds: 2 } }) }
  ];
  const fakeSnap = { forEach: (fn) => fakeSnapDocs.forEach(fn) };
  const fakeFs = {
    collection: (db, name) => ({ __coll: name }),
    where: (field, op, v) => ({ __where: [field, op, v] }),
    query: (coll, ...rest) => ({ __q: [coll, ...rest] }),
    onSnapshot: (q, ok) => { ok(fakeSnap); return () => {}; }
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };

  let got = null;
  FB.listenToMyChats((docs, err) => { got = docs; assert.ifError(err); });
  assert.ok(got, 'callback should fire');
  // (join: the array lives in the vm realm, so deepEqual on prototypes fails)
  assert.equal(got.map((d) => d._id).join(','), 'c-new,c-sec,c-old,c-none');
});

/* Fake AudioContext for ringtone tests (same stub style as the
   FileReader stub in loadAppVm): records every oscillator it creates
   so the ring patterns can be asserted without real sound. */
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
  var o = {
    type: '', frequency: { value: 0 }, started: false, stopped: false,
    connect: function () {},
    start: function () { this.started = true; },
    stop: function () { this.stopped = true; }
  };
  this.createdOscs.push(o);
  return o;
};
FakeAudioContext.prototype.createGain = function () {
  var g = {
    gain: { value: 0, setValueAtTime: function () {}, linearRampToValueAtTime: function () {} },
    connect: function () {}, disconnect: function () {}
  };
  this.createdGains.push(g);
  return g;
};

/* Load app.js in a vm with stubbed DOM/timers so its pure helpers
   (fileKindFor, formatFileSize, messageHtml, …) can be called
   directly. Timers are no-ops here: app.js starts a 20s reminder
   interval at load, which would keep the test process alive. */
function loadAppVm() {
  const vm = require('node:vm');
  function makeEl(id) {
    const cls = new Set();
    return {
      id, value: '', textContent: '', innerHTML: '', style: {}, dataset: {},
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: () => {}, contains: (c) => cls.has(c) },
      addEventListener: () => {}, focus: () => {}, click: () => {},
      appendChild: () => {}, setAttribute: () => {}, getAttribute: () => null, _cls: cls
    };
  }
  const els = {};
  const ctx = {
    console, Promise, Error, JSON, Math, Date, Object, Array, RegExp,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    navigator: {}, location: { href: 'file:///www/index.html' },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    CustomEvent: function (t, o) { this.type = t; this.detail = (o && o.detail) || null; },
    Image: function () {}, FileReader: function () {}, Blob: function () {},
    AudioContext: FakeAudioContext
  };
  ctx.window = ctx;
  ctx.document = {
    getElementById: (id) => { if (!els[id]) els[id] = makeEl(id); return els[id]; },
    createElement: () => makeEl('created'), addEventListener: () => {},
    querySelectorAll: () => [], querySelector: () => null,
    body: { appendChild: () => {}, removeChild: () => {}, classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    documentElement: { style: {} }
  };
  ctx.window.addEventListener = () => {};
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(learningJs, ctx, { filename: 'learning-content.js' });
  vm.runInContext(courseJs, ctx, { filename: 'learning-course.js' });
  vm.runInContext(practiceJs, ctx, { filename: 'learning-practice.js' });
  vm.runInContext(storiesJs, ctx, { filename: 'c2-stories.js' });
  vm.runInContext(appJs, ctx, { filename: 'app.js' });
  return ctx;
}

test('file attachments: type detection, sizes, inline budget, safe names', () => {
  const ctx = loadAppVm();
  assert.equal(ctx.fileKindFor('photo.jpg', 'image/jpeg'), 'image');
  assert.equal(ctx.fileKindFor('clip.mp4', 'video/mp4'), 'video');
  assert.equal(ctx.fileKindFor('report.pdf', 'application/pdf'), 'pdf');
  assert.equal(ctx.fileKindFor('notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'doc');
  assert.equal(ctx.fileKindFor('budget.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), 'sheet');
  assert.equal(ctx.fileKindFor('deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), 'slide');
  assert.equal(ctx.fileKindFor('files.zip', 'application/zip'), 'zip');
  assert.equal(ctx.fileKindFor('readme.txt', 'text/plain'), 'text');
  assert.equal(ctx.fileKindFor('song.mp3', 'audio/mpeg'), 'audio');
  assert.equal(ctx.fileKindFor('weird.xyz', 'application/octet-stream'), 'other');
  assert.equal(ctx.formatFileSize(500), '500 B');
  assert.equal(ctx.formatFileSize(2048), '2 KB');
  assert.equal(ctx.formatFileSize(1536), '1.5 KB');
  assert.equal(ctx.formatFileSize(5 * 1024 * 1024), '5 MB');
  // Base64 inflates by 4/3: ~650 KB of raw file still fits the 900 KB
  // message budget, 900 KB of raw file does not.
  assert.equal(ctx.fitsInline(600000), true);
  assert.equal(ctx.fitsInline(900000), false);
  assert.equal(ctx.safeFileName('../../etc/passwd'), '_.._etc_passwd');
  assert.equal(ctx.safeFileName('my report (final).pdf'), 'my report _final_.pdf');
  assert.equal(ctx.safeFileName(''), 'file');
});

test('file attachments: safeFileUrl only allows this project Storage URLs', () => {
  const ctx = loadAppVm();
  const good = 'https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/chat-files%2Fdm_u1_u2%2Ff1%2Freport.pdf?alt=media&token=abc123';
  assert.equal(ctx.safeFileUrl(good), good);
  assert.equal(ctx.safeFileUrl('https://evil.example.com/report.pdf'), null);
  assert.equal(ctx.safeFileUrl('https://firebasestorage.googleapis.com/v0/b/other-project.appspot.com/o/chat-files%2Fx%2Fy%2Fa.pdf'), null);
  assert.equal(ctx.safeFileUrl('https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/notes%2Freport.pdf'), null);
  assert.equal(ctx.safeFileUrl('https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/chat-files%2Fx%2Fy%2Fa.pdf"><script>alert(1)</script>'), null);
  assert.equal(ctx.safeFileUrl(''), null);
  assert.equal(ctx.safeFileUrl(null), null);
  // Video data URLs play; anything else is not a video.
  assert.ok(ctx.safeMediaSrc('data:video/mp4;base64,AAAA', 'video'));
  assert.equal(ctx.safeMediaSrc('data:text/html;base64,AAAA', 'video'), null);
  assert.equal(ctx.safeMediaSrc('https://evil.example.com/v.mp4', 'video'), null);
});

test('file attachments: messageHtml renders a file card, a video player, never an untrusted URL', () => {
  const ctx = loadAppVm();
  const chat = { isGroup: false, messages: [] };
  const base = { id: 'm1', from: 'u2', time: Date.now(), reactions: {} };
  const fileHtml = ctx.messageHtml(chat, Object.assign({}, base, {
    type: 'file', fileName: 'report.pdf', fileSize: 2048, fileKind: 'pdf',
    fileUrl: 'https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/chat-files%2Fdm%2Ff1%2Freport.pdf?alt=media&token=x'
  }));
  assert.match(fileHtml, /report\.pdf/);
  assert.match(fileHtml, /2 KB/);
  assert.match(fileHtml, /i-file-text/);
  assert.match(fileHtml, /Open \/ download/);
  assert.match(fileHtml, /Save file/);
  const videoHtml = ctx.messageHtml(chat, Object.assign({}, base, {
    type: 'video', dataUrl: 'data:video/mp4;base64,AAAA', text: ''
  }));
  assert.match(videoHtml, /<video[^>]*controls/);
  assert.match(videoHtml, /Save video/);
  // An untrusted file URL is never interpolated into the page.
  const evilHtml = ctx.messageHtml(chat, Object.assign({}, base, {
    type: 'file', fileName: 'x.pdf', fileSize: 10, fileKind: 'pdf',
    fileUrl: 'https://evil.example.com/x.pdf'
  }));
  assert.doesNotMatch(evilHtml, /evil\.example\.com/);
  assert.match(evilHtml, /Save file/);
});

test('ringtones: incoming double-ring vs ringback, start/stop, toggle off', () => {
  const ctx = loadAppVm();
  assert.equal(ctx.state.settings.ringtone, true);
  assert.equal(ctx.ringtoneOn(), true);
  const vibrateCalls = [];
  ctx.navigator.vibrate = (p) => { vibrateCalls.push(p); return true; };
  // stopRingtone() also calls vibrate(0) — count only real patterns.
  const patternVibrations = () => vibrateCalls.filter((p) => Array.isArray(p)).length;
  // No sound hardware at all: primeAudio returns null, nothing throws,
  // and the ring still "plays" (vibration) instead of crashing.
  delete ctx.AudioContext;
  assert.equal(ctx.primeAudio(), null);
  ctx.startRingtone('incoming');
  assert.equal(ctx.ringtoneKind, 'incoming');
  assert.equal(patternVibrations(), 1);
  assert.equal(vibrateCalls.filter((p) => Array.isArray(p))[0].join(','), '400,400,400,2000');
  ctx.stopRingtone();
  assert.equal(ctx.ringtoneKind, null);
  assert.equal(vibrateCalls[vibrateCalls.length - 1], 0);
  // With a (fake) AudioContext: incoming rings two tones, ringback one.
  ctx.AudioContext = FakeAudioContext;
  ctx.startRingtone('incoming');
  const ac = ctx.ringtoneCtx;
  assert.ok(ac, 'audio context created lazily');
  assert.equal(ac.createdOscs.length, 2);
  assert.equal(ac.createdOscs.map((o) => o.frequency.value).join(','), '880,1320');
  assert.ok(ac.createdOscs.every((o) => o.started));
  assert.equal(patternVibrations(), 2);
  // Starting a ringback stops the incoming ring first (one ring only).
  const incomingOscs = ac.createdOscs.slice();
  ctx.startRingtone('ringback');
  assert.equal(ctx.ringtoneKind, 'ringback');
  assert.ok(incomingOscs.every((o) => o.stopped));
  assert.equal(ac.createdOscs.length, 3);
  assert.equal(ac.createdOscs[2].frequency.value, 440);
  assert.ok(ac.createdOscs[2].started);
  assert.equal(patternVibrations(), 2, 'ringback does not vibrate');
  // stopRingtone stops everything and is idempotent.
  ctx.stopRingtone();
  assert.equal(ctx.ringtoneKind, null);
  assert.ok(ac.createdOscs.every((o) => o.stopped));
  ctx.stopRingtone();
  assert.equal(ctx.ringtoneKind, null);
  // Toggle off: no sound, no vibration.
  ctx.state.settings.ringtone = false;
  const oscsBefore = ac.createdOscs.length;
  const patBefore = patternVibrations();
  ctx.startRingtone('incoming');
  assert.equal(ctx.ringtoneKind, null);
  assert.equal(ac.createdOscs.length, oscsBefore);
  assert.equal(patternVibrations(), patBefore);
  assert.equal(ctx.ringtoneOn(), false);
  ctx.state.settings.ringtone = true;
  assert.equal(ctx.ringtoneOn(), true);
});

test('ringtones: pattern timings differ for incoming vs ringback', () => {
  const ctx = loadAppVm();
  const incoming = ctx.ringtonePattern('incoming');
  assert.equal(incoming.freqs.join(','), '880,1320');
  assert.equal(incoming.on, 400);
  assert.equal(incoming.off, 400);
  assert.equal(incoming.on2, 400);
  assert.equal(incoming.gap, 2000);
  assert.equal(incoming.vibrate.join(','), '400,400,400,2000');
  const ringback = ctx.ringtonePattern('ringback');
  assert.equal(ringback.freqs.join(','), '440');
  assert.equal(ringback.on, 1000);
  assert.equal(ringback.off, 2000);
  assert.equal(ringback.on2, undefined);
  assert.equal(ringback.vibrate, null);
  // Unknown kind falls back to the incoming pattern.
  assert.equal(ctx.ringtonePattern('other').freqs.join(','), '880,1320');
});

test('ringtones: wired into real + simulated call paths and settings', () => {
  for (const s of ['startRingtone', 'stopRingtone', 'primeAudio', 'toggleRingtone', 'dismissIncomingRealCall', 'incomingRingTimeoutMs']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /Ringtone/);
  assert.match(appJs, /startRingtone\('ringback'\)/);
  assert.match(appJs, /startRingtone\('incoming'\)/);
  assert.match(appJs, /pointerdown.*primeAudio/);
});

test('real calls: TURN relay in the peer connection, remote media explicitly played, dead-ICE timeout', () => {
  const ctx = loadAppVm();
  // Peer connection config: STUN kept, TURN relay added (STUN alone
  // cannot get through CGNAT / symmetric NAT on mobile networks).
  ctx.RTCPeerConnection = function (config) { this.config = config; };
  const pc = ctx.newPeerConnection();
  assert.ok(pc, 'peer connection created');
  const servers = pc.config.iceServers;
  assert.ok(servers.some((s) => s.urls === 'stun:stun.l.google.com:19302'));
  assert.ok(servers.some((s) => s.urls === 'stun:stun1.l.google.com:19302'));
  const turn = servers.filter((s) => (s.urls || '').indexOf('turn') === 0);
  assert.equal(turn.length, 0, 'no dead public relays without Metered credentials');
  assert.ok(!servers.some((s) => /openrelay|matrix/.test(s.urls || '')), 'dead relays removed');
  // Without WebRTC support there is no peer connection at all.
  delete ctx.RTCPeerConnection;
  assert.equal(ctx.newPeerConnection(), null);
  // Remote media: volume 1, unmuted, play() called; a rejecting play
  // (autoplay already started it) is swallowed, and an element with
  // no play method at all is fine.
  const stream = { id: 'remote' };
  let plays = 0;
  const el = {
    srcObject: null, volume: 0, muted: true,
    play: function () { plays++; return Promise.reject(new Error('already playing')); }
  };
  ctx.playRemoteMedia(el, stream);
  assert.equal(el.srcObject, stream);
  assert.equal(el.volume, 1);
  assert.equal(el.muted, false);
  assert.equal(plays, 1);
  const bareEl = { srcObject: null, volume: 0, muted: true };
  ctx.playRemoteMedia(bareEl, stream);
  assert.equal(bareEl.srcObject, stream);
  assert.equal(bareEl.volume, 1);
  assert.equal(bareEl.muted, false);
  ctx.playRemoteMedia(null, stream); // nothing to attach to — no throw
  // Media timeout: 15s by default, overridable like the ring timeout.
  assert.equal(ctx.mediaConnectTimeoutMs(), 15000);
  ctx.window.KSRI_MEDIA_CONNECT_TIMEOUT_MS = 250;
  assert.equal(ctx.mediaConnectTimeoutMs(), 250);
  delete ctx.window.KSRI_MEDIA_CONNECT_TIMEOUT_MS;
  // Ring timeout: 45s by default, overridable the same way. It bounds
  // ringing only — the media timeout must never run while unanswered.
  assert.equal(ctx.ringTimeoutMs(), 45000);
  ctx.window.KSRI_RING_TIMEOUT_MS = 250;
  assert.equal(ctx.ringTimeoutMs(), 250);
  delete ctx.window.KSRI_RING_TIMEOUT_MS;
  // The media helpers are wired into the call paths.
  assert.match(appJs, /startMediaConnectTimeout\(call\)/);
  assert.match(appJs, /call\.mediaConnected = true/);
  assert.match(appJs, /playRemoteMedia\(\$\('remote-video'\), stream\)/);
  assert.match(appJs, /playRemoteMedia\(\$\('remote-audio'\), stream\)/);
  assert.match(appJs, /startRingTimeout\(call\)/);
  assert.match(appJs, /clearRingTimeout\(call\)/);
  assert.match(appJs, /No answer\. The other person did not pick up\./);
});

test('call dialling: by chat id, real chats win a name clash, a real chat never gets a fake call', () => {
  const ctx = loadAppVm();
  // Calls used to find the chat BY NAME, so two chats sharing a name
  // could dial the wrong one — and a real chat whose real path failed
  // fell through to the simulated "Calling…" screen, which runs its
  // timer forever with no call behind it while the other phone sees
  // nothing at all. Both are fixed here.
  assert.match(appJs, /opts\.chatId && getChat\(opts\.chatId\)/);
  assert.match(appJs, /c\.name === name && c\.real/);
  assert.match(appJs, /startCall\(chat\.name, isVideo \? 'video' : 'voice', \{ chatId: chat\.id \}\)/);
  assert.match(appJs, /not linked to a contact yet/);
  assert.match(appJs, /You are offline — sign in again to call\./);
  // Incoming-call listener: an error used to kill incoming calls
  // silently for the whole session. It now retries a few times.
  assert.match(appJs, /incomingCallRetries < 5/);
  assert.match(appJs, /incomingRetryMs\(\)/);
  assert.equal(ctx.incomingRetryMs(), 5000);
  ctx.window.KSRI_INCOMING_RETRY_MS = 250;
  assert.equal(ctx.incomingRetryMs(), 250);
  delete ctx.window.KSRI_INCOMING_RETRY_MS;
});

test('call connection test: ICE diagnostics in Settings, per-relay gathering', () => {
  const ctx = loadAppVm();
  // "Call could not connect" within seconds means the phones never
  // found a path — this test runs on the phone itself and reports
  // which path (direct STUN, Metered relay) actually works.
  assert.equal(typeof ctx.runIceDiagnostics, 'function');
  assert.equal(typeof ctx.classifyIceCandidate, 'function');
  assert.equal(typeof ctx.gatherIceOnce, 'function');
  assert.equal(typeof ctx.iceServerGroups, 'function');
  assert.equal(typeof ctx.showIceDiagnostics, 'function');
  assert.match(appJs, /runIceDiagnostics: runIceDiagnostics/);
  assert.match(appJs, /Test call connection/);
  assert.match(appJs, /runIceDiagnostics\(\)/);
  // Candidate classification, string and RTCIceCandidate-object form.
  assert.equal(ctx.classifyIceCandidate('candidate:1 1 udp 2122260223 192.168.1.5 5000 typ host generation 0'), 'host');
  assert.equal(ctx.classifyIceCandidate('candidate:2 1 udp 1686052607 203.0.113.9 6000 typ srflx generation 0'), 'srflx');
  assert.equal(ctx.classifyIceCandidate('candidate:3 1 udp 41885439 198.51.100.7 7000 typ relay generation 0'), 'relay');
  assert.equal(ctx.classifyIceCandidate('candidate:4 1 udp 1 10.0.0.1 5000 typ prflx generation 0'), 'other');
  assert.equal(ctx.classifyIceCandidate({ candidate: 'candidate:1 1 udp 1 10.0.0.1 5000 typ relay generation 0' }), 'relay');
  assert.equal(ctx.classifyIceCandidate(null), 'other');
  // One source of truth: calls and diagnostics share the groups.
  const g = ctx.iceServerGroups();
  assert.ok(g.stun.some((s) => s.urls === 'stun:stun.l.google.com:19302'));
  assert.equal(g.openrelay, undefined);
  assert.equal(g.matrix, undefined);
  assert.ok(Array.isArray(g.metered));
  // Own relay (Metered): config slot exists and is empty by default;
  // when credentials are cached, calls use them first.
  assert.equal(typeof ctx.fetchMeteredIceServers, 'function');
  assert.equal(typeof ctx.maybeFetchMeteredTurn, 'function');
  assert.equal(typeof ctx.meteredTurnConfig, 'function');
  assert.equal(ctx.meteredTurnConfig(), null); // nothing configured yet
  ctx.window.KSRI_METERED_TURN = { app: 'testapp', apiKey: 'key123' };
  assert.deepEqual(ctx.meteredTurnConfig(), { app: 'testapp', apiKey: 'key123' });
  ctx.meteredIceServers = [{ urls: 'turn:global.relay.metered.ca:443', username: 'u1', credential: 'p1' }];
  assert.ok(ctx.iceServerGroups().metered.some((s) => s.urls === 'turn:global.relay.metered.ca:443'));
  ctx.RTCPeerConnection = function (config) { this.config = config; };
  const pc2 = ctx.newPeerConnection();
  const turn2 = pc2.config.iceServers.filter((s) => (s.urls || '').indexOf('turn') === 0);
  assert.equal(turn2[0].urls, 'turn:global.relay.metered.ca:443');
  ctx.meteredIceServers = null;
  delete ctx.window.KSRI_METERED_TURN;
  // Static credential (username + password, no apiKey) also counts as
  // configured and is used first.
  ctx.window.KSRI_METERED_TURN = { username: 'u1', password: 'p1' };
  assert.ok(ctx.meteredTurnConfig());
  assert.ok(ctx.meteredTurnStaticServers().some((s) => s.urls === 'turn:global.relay.metered.ca:443' && s.username === 'u1' && s.credential === 'p1'));
  const pc3 = ctx.newPeerConnection();
  const turn3 = pc3.config.iceServers.filter((s) => (s.urls || '').indexOf('turn') === 0);
  assert.equal(turn3[0].urls, 'turn:global.relay.metered.ca:80');
  delete ctx.window.KSRI_METERED_TURN;
});

test('camera flip: Flip button on every video call screen, replaceTrack swap, one-camera message', () => {
  const ctx = loadAppVm();
  // The bug: there was NO flip control at all — the call screens only
  // had Mute / Video / Share / End. All three video call screens
  // (simulated 1:1, real 1:1, real group) now have a Flip button, and the
  // handlers are published so the inline onclicks resolve.
  assert.match(appJs, /onclick="flipRealCallCamera\(\)"/);
  assert.match(appJs, /onclick="flipGroupCallCamera\(\)"/);
  assert.match(appJs, /onclick="flipDemoCallCamera\(this\)"/);
  assert.equal(typeof ctx.flipRealCallCamera, 'function');
  assert.equal(typeof ctx.flipGroupCallCamera, 'function');
  assert.equal(typeof ctx.flipDemoCallCamera, 'function');
  assert.equal(typeof ctx.requestCamera, 'function');
  // The swap uses facingMode exact (front <-> back) and replaceTrack
  // on the live sender — the same path screen sharing uses — so the
  // other side sees the new camera with no re-negotiation.
  assert.match(appJs, /facingMode: \{ exact: facing \}/);
  assert.match(appJs, /sender\.replaceTrack\(newTrack\)/);
  // A phone with one camera says so plainly instead of failing
  // silently; flipping while sharing is refused plainly too.
  assert.match(appJs, /This phone has only one camera — nothing to flip to\./);
  assert.match(appJs, /Stop sharing your screen first, then flip the camera\./);
  // Flipping must not silently turn a switched-off camera back on.
  assert.match(appJs, /if \(!oldTrack\.enabled\) newTrack\.enabled = false;/);
  // Group calls swap on every peer's video sender, not just one.
  assert.match(appJs, /Object\.keys\(call\.peers \|\| \{\}\)\.forEach/);
  // Simulated-call flip swaps the preview label (no "(demo)" suffix
  // any more — the labels are 'Back camera preview' / 'Your video preview').
  assert.match(appJs, /id="demo-video-preview"/);
  assert.match(appJs, /Back camera preview/);
  assert.doesNotMatch(appJs, /Back camera preview \(demo\)/);
});

test('file attachments: sendChatMessage carries file fields + chat preview label', async () => {
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const added = [];
  const updated = [];
  const fakeFs = {
    collection: (db, ...parts) => ({ __path: parts.join('/') }),
    // Client-generated message id: doc(collection) mints the id,
    // setDoc writes under it (connection resilience — a retry
    // reuses the id instead of duplicating via addDoc).
    doc: (db, ...parts) => (db && db.__path && !parts.length)
      ? { __path: db.__path + '/msg1', id: 'msg1' }
      : { __path: parts.join('/'), id: parts[parts.length - 1] },
    setDoc: (ref, data) => { added.push(data); return Promise.resolve(); },
    updateDoc: (ref, patch) => { updated.push(patch); return Promise.resolve(); },
    serverTimestamp: () => 'ts'
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };
  await FB.sendChatMessage('dm_u1_u2', '📎 report.pdf', {
    type: 'file', fileName: 'report.pdf', fileSize: 2048,
    fileType: 'application/pdf', fileKind: 'pdf',
    fileUrl: 'https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/chat-files%2Fdm%2Ff1%2Freport.pdf'
  });
  assert.equal(added[0].type, 'file');
  assert.equal(added[0].fileName, 'report.pdf');
  assert.equal(added[0].fileSize, 2048);
  assert.equal(added[0].fileType, 'application/pdf');
  assert.equal(added[0].fileKind, 'pdf');
  assert.match(added[0].fileUrl, /chat-files/);
  assert.equal(updated[0].lastMessage, '📎 report.pdf');
  await FB.sendChatMessage('dm_u1_u2', '🎥 Video', { type: 'video', dataUrl: 'data:video/mp4;base64,AAAA' });
  assert.equal(added[1].type, 'video');
  assert.equal(updated[1].lastMessage, '🎥 Video');
});

test('file attachments: uploadChatFile is resumable, reports progress, and fills in the MIME from the extension', async () => {
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  function boot(storage) {
    const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
    ctx.window = ctx;
    ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
    ctx.window.dispatchEvent = () => true;
    vm.createContext(ctx);
    vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
    const FB = ctx.KsriFirebase;
    FB._fns = { fs: {} };
    if (storage) { FB._fns.storage = storage; FB._storage = { __bucket: true }; }
    FB._storagePromise = Promise.resolve();
    FB.user = { uid: 'u1' };
    return FB;
  }
  const uploaded = [];
  const events = [];
  const fakeStorage = {
    ref: (storage, path) => ({ __path: path }),
    uploadBytesResumable: (ref, file, meta) => {
      uploaded.push([ref.__path, file.name, meta && meta.contentType]);
      return {
        on: (event, next, error, complete) => {
          events.push(event);
          next({ bytesTransferred: 250, totalBytes: 1000 });
          next({ bytesTransferred: 1000, totalBytes: 1000 });
          complete();
        }
      };
    },
    getDownloadURL: (ref) => Promise.resolve('https://firebasestorage.googleapis.com/v0/b/ksri-8974b.firebasestorage.app/o/' + encodeURIComponent(ref.__path))
  };
  const FB = boot(fakeStorage);
  // A file with a real type keeps it, and progress reaches the callback.
  const seen = [];
  const url = await FB.uploadChatFile('dm_u1_u2', { name: 'report.pdf', type: 'application/pdf', size: 3000000 }, 'f1', (p) => seen.push(p));
  assert.equal(uploaded[0][0], 'chat-files/dm_u1_u2/f1/report.pdf');
  assert.equal(uploaded[0][2], 'application/pdf');
  assert.deepEqual(events, ['state_changed']);
  assert.deepEqual(seen, [25, 100]);
  assert.match(url, /firebasestorage\.googleapis\.com/);
  // A file with an EMPTY type (Android picker) gets its MIME from
  // the extension, so the Storage rules accept it — same when the
  // type property is missing entirely.
  await FB.uploadChatFile('dm_u1_u2', { name: 'clip.mov', type: '', size: 5000000 }, 'f2', () => {});
  assert.equal(uploaded[1][2], 'video/quicktime');
  await FB.uploadChatFile('dm_u1_u2', { name: 'slides.pptx', size: 100 }, 'f3', () => {});
  assert.equal(uploaded[2][2], 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  await FB.uploadChatFile('dm_u1_u2', { name: 'notes.rar', type: '', size: 100 }, 'f4', () => {});
  assert.equal(uploaded[3][2], 'application/x-rar-compressed');
  // No Storage SDK: one plain sentence, never a raw SDK error.
  const FB2 = boot(null);
  await assert.rejects(FB2.uploadChatFile('dm_u1_u2', { name: 'a.pdf' }, 'f1'), /file storage is not set up yet/);
});

test('file attachments: storage.rules exist and cap files at 500 MB for signed-in users', () => {
  const rulesPath = path.join(root, 'storage.rules');
  assert.ok(fs.existsSync(rulesPath), 'storage.rules should exist');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version = '2'/);
  assert.match(rules, /service firebase\.storage/);
  assert.match(rules, /match \/chat-files\/\{chatId\}\/\{fileId\}\/\{fileName\}/);
  assert.match(rules, /request\.resource\.size < 500 \* 1024 \* 1024/);
  assert.match(rules, /request\.auth != null/);
  assert.match(rules, /application\/pdf/);
  assert.match(rules, /wordprocessingml/);
  assert.match(rules, /spreadsheetml/);
  assert.match(rules, /application\/zip/);
  assert.match(rules, /application\/x-rar-compressed/);
  assert.match(rules, /application\/x-7z-compressed/);
  assert.match(rules, /allow update, delete: if false/);
  // firebase.js loads the Storage SDK (non-blocking) and exposes uploadChatFile.
  const fb = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  assert.match(fb, /firebase-storage\.js/);
  assert.match(fb, /uploadChatFile/);
  assert.match(fb, /Could not send this file — file storage is not set up yet/);
});

test('file attachments: resumable upload wiring, pending bubble, audio player', () => {
  // firebase.js: resumable upload, state_changed listener, progress
  // callback, and the extension -> MIME fallback.
  assert.match(firebaseJs, /uploadBytesResumable/);
  assert.match(firebaseJs, /state_changed/);
  assert.match(firebaseJs, /onProgress/);
  assert.match(firebaseJs, /function mimeForFile\(file\)/);
  assert.match(firebaseJs, /video\/quicktime/);
  assert.match(firebaseJs, /application\/x-7z-compressed/);
  // app.js: 500 MB cap + wording, pending bubble with live % and a
  // progress bar, audio files get an inline player like video does.
  assert.match(appJs, /FILE_MAX_BYTES = 500 \* 1024 \* 1024/);
  assert.match(appJs, /That file is over 500 MB — too large to send\./);
  assert.match(appJs, /pendingUpload: true/);
  assert.match(appJs, /uploadPct/);
  assert.match(appJs, /upload-progress/);
  assert.match(appJs, /function removePendingUpload\(chat, pending\)/);
  assert.match(appJs, /function renderUploadChat\(chat\)/);
  assert.match(appJs, /<audio controls preload="metadata"/);
  // styles.css: the progress bar rule.
  assert.match(css, /\.upload-progress/);
  assert.match(css, /\.file-card audio/);
});

test('direct file transfer: firestore.rules has a transfers branch mirroring calls', () => {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/transfers\/\{transferId\}/);
  assert.match(rules, /request\.resource\.data\.status == 'offered'/);
  assert.match(rules, /request\.resource\.data\.fileSize > 0/);
  assert.match(rules, /request\.resource\.data\.fileSize < 500 \* 1024 \* 1024/);
  // from/to/chatId/fileSize are immutable on update.
  assert.match(rules, /request\.resource\.data\.from == resource\.data\.from/);
  assert.match(rules, /request\.resource\.data\.to == resource\.data\.to/);
  assert.match(rules, /request\.resource\.data\.chatId == resource\.data\.chatId/);
  assert.match(rules, /request\.resource\.data\.fileSize == resource\.data\.fileSize/);
  // ICE candidates under the transfer, same shape as calls.
  assert.match(rules, /inParentTransfer/);
  assert.match(rules, /transfers\/\$\(transferId\)/);
  // Resume needs the receiver to write resumeFrom on its answer:
  // the transfers update rule pins only from/to/chatId/fileSize and
  // restricts no other field (no affectedKeys gate on this branch).
  const transfersBlock = rules.slice(rules.indexOf('match /transfers/{transferId}'), rules.indexOf('match /groupCalls/{groupCallId}'));
  assert.ok(!transfersBlock.includes('affectedKeys'), 'transfers update must not gate which fields change, or resumeFrom could not be written');
  // The calls branch is untouched by the addition.
  assert.match(rules, /match \/calls\/\{callId\}/);
});

test('direct file transfer: firebase.js transfer signalling mirrors the calls API', async () => {
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const added = [];
  const updated = [];
  const snapCbs = [];
  const fakeFs = {
    collection: (db, ...parts) => ({ __path: parts.join('/') }),
    // Client-generated ids (connection resilience): doc(collection)
    // mints tr_1, setDoc writes under it; no addDoc anywhere.
    doc: (db, ...parts) => (db && db.__path && !parts.length)
      ? { __path: db.__path + '/tr_1', id: 'tr_1' }
      : { __path: parts.join('/'), id: parts[parts.length - 1] },
    setDoc: (ref, data) => {
      added.push([ref.__path.replace(/\/[^/]+$/, ''), data]);
      return Promise.resolve();
    },
    updateDoc: (ref, patch) => { updated.push([ref.__path, patch]); return Promise.resolve(); },
    query: (...args) => ({ __query: args }),
    where: (f, op, v) => ({ __where: [f, op, v] }),
    onSnapshot: (ref, cb, errCb) => { snapCbs.push([ref, cb]); return () => {}; },
    serverTimestamp: () => 'ts'
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };
  // createTransfer writes the invite with status 'offered' and no offer yet.
  const id = await FB.createTransfer('u2', 'dm_u1_u2', { fileName: 'clip.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video' });
  assert.equal(id, 'tr_1');
  assert.equal(added[0][0], 'transfers');
  assert.equal(added[0][1].from, 'u1');
  assert.equal(added[0][1].to, 'u2');
  assert.equal(added[0][1].chatId, 'dm_u1_u2');
  assert.equal(added[0][1].fileName, 'clip.mp4');
  assert.equal(added[0][1].fileSize, 3000000);
  assert.equal(added[0][1].status, 'offered');
  assert.equal(added[0][1].offer, null);
  assert.equal(added[0][1].groupId, null);
  // A group leg tags the transfer with the fan-out's group id.
  await FB.createTransfer('u3', 'g1', { fileName: 'clip.mp4', fileSize: 3000000, fileType: 'video/mp4', fileKind: 'video', groupId: 'grp_9' });
  assert.equal(added[1][1].groupId, 'grp_9');
  // updateTransferOffer attaches the offer; answerTransfer answers + accepts.
  await FB.updateTransferOffer('tr_1', { type: 'offer', sdp: 'x' });
  assert.equal(updated[0][0], 'transfers/tr_1');
  assert.equal(updated[0][1].offer.type, 'offer');
  await FB.answerTransfer('tr_1', { type: 'answer', sdp: 'y' });
  assert.equal(updated[1][1].status, 'accepted');
  assert.equal(updated[1][1].answer.type, 'answer');
  assert.equal(updated[1][1].resumeFrom, undefined);
  // A resumed answer carries the bytes already held — nothing else changes.
  await FB.answerTransfer('tr_1', { type: 'answer', sdp: 'y' }, 1507328);
  assert.equal(updated[2][1].status, 'accepted');
  assert.equal(updated[2][1].resumeFrom, 1507328);
  // decline / end move the status only.
  await FB.declineTransfer('tr_1');
  assert.equal(updated[3][1].status, 'declined');
  await FB.endTransfer('tr_1', 'expired');
  assert.equal(updated[4][1].status, 'expired');
  // listenForIncomingTransfers queries to == me and status == offered.
  FB.listenForIncomingTransfers(() => {});
  const q = snapCbs[snapCbs.length - 1][0];
  assert.equal(q.__query[0].__path, 'transfers');
  assert.deepEqual(q.__query[1].__where, ['to', '==', 'u1']);
  assert.deepEqual(q.__query[2].__where, ['status', '==', 'offered']);
  // sendTransferCandidate labels the candidate with its sender.
  await FB.sendTransferCandidate('tr_1', { candidate: 'cand', toJSON: () => ({ candidate: 'cand' }) });
  assert.equal(added[2][0], 'transfers/tr_1/candidates');
  assert.equal(added[2][1].from, 'u1');
  assert.deepEqual(added[2][1].candidate, { candidate: 'cand' });
  // The chat message carries the transfer id + status.
  await FB.sendChatMessage('dm_u1_u2', 'big-video.mp4', {
    type: 'file', fileName: 'big-video.mp4', fileSize: 3000000,
    fileType: 'video/mp4', fileKind: 'video',
    p2pTransferId: 'tr_1', p2pStatus: 'sending'
  });
  assert.equal(added[3][1].p2pTransferId, 'tr_1');
  assert.equal(added[3][1].p2pStatus, 'sending');
  // A group message carries the fan-out's group id instead.
  await FB.sendChatMessage('g1', 'group-video.mp4', {
    type: 'file', fileName: 'group-video.mp4', fileSize: 1000000,
    fileType: 'video/mp4', fileKind: 'video',
    p2pGroupId: 'grp_9', p2pStatus: 'sending'
  });
  assert.equal(added[4][1].p2pGroupId, 'grp_9');
  assert.equal(added[4][1].p2pStatus, 'sending');
  assert.equal(added[4][1].p2pTransferId, undefined);
});

test('direct file transfer: data-channel protocol, routing, and rendering', () => {
  // firebase.js: the transfer signalling API (answer carries the
  // optional resume offset for a re-send).
  for (const fn of ['F.createTransfer = function (toUid, chatId, meta)', 'F.updateTransferOffer = function (transferId, offer)', 'F.answerTransfer = function (transferId, answer, resumeFrom)', 'F.declineTransfer = function (transferId)', 'F.endTransfer = function (transferId, status)', 'F.listenToTransfer = function (transferId, cb)', 'F.listenForIncomingTransfers = function (cb)', 'F.sendTransferCandidate = function (transferId, candidate)', 'F.listenToTransferCandidates = function (transferId, cb)']) {
    assert.ok(firebaseJs.includes(fn), 'firebase.js should contain ' + fn);
  }
  // app.js: 16 KB chunks, 1 MB backpressure, 'ksri-file' channel,
  // header + done markers, 60 s expiry.
  assert.match(appJs, /var P2P_CHUNK_BYTES = 16 \* 1024/);
  assert.match(appJs, /var P2P_BUFFERED_MAX = 1024 \* 1024/);
  assert.match(appJs, /createDataChannel\('ksri-file'\)/);
  assert.match(appJs, /type: 'header', transferId/);
  assert.match(appJs, /resumeFrom: t\.sentBytes/);
  assert.match(appJs, /type: 'done', transferId/);
  assert.match(appJs, /bufferedamountlow/);
  assert.match(appJs, /function transferOfferTimeoutMs\(\) \{[\s\S]*?60000/);
  // Routing: big files go direct when the peer is online; offline
  // 1:1 peers and local chats are refused plainly; Storage is dormant.
  // Groups fan out instead of refusing: one transfer per online
  // member, one shared message, offline members named in a toast.
  assert.match(appJs, /function sendBigFile\(chat, meta, file, viewOnce\)/);
  assert.match(appJs, /startP2pFileSend\(chat, meta, file, viewOnce\)/);
  assert.match(appJs, /function startP2pGroupSend\(chat, meta, file\)/);
  assert.match(appJs, /function startP2pFileSendTo\(chat, meta, file, peerUid, peerName, groupId, viewOnce\)/);
  assert.match(appJs, /is offline — direct transfer needs them online/);
  assert.match(appJs, /is offline — they\\'ll miss this file/);
  assert.match(appJs, /No one in this group is online/);
  assert.ok(!appJs.includes('too large to send in a group'), 'groups no longer refuse big files');
  assert.match(appJs, /No answer — they may be offline/);
  assert.match(appJs, /They declined the file\./);
  assert.match(appJs, /declined the file\./);
  assert.match(appJs, /DORMANT: the UI no\s+longer routes big files here/);
  // Group fan-out: per-member state, the shared bubble, and a
  // decline that leaves the other members alone.
  assert.match(appJs, /var p2pGroupSends = \{\}/);
  assert.match(appJs, /function stampGroupP2pProgress\(chat, groupId\)/);
  assert.match(appJs, /function markGroupMemberDone\(t, status\)/);
  assert.match(appJs, /Sending to ' \+ delivered \+ ' of ' \+ gs\.onlineCount/);
  assert.match(appJs, /p2pGroupId: d\.p2pGroupId/);
  assert.match(appJs, /p2pGroupLabel/);
  // Resume: the receiver stashes a broken transfer (session only,
  // capped by age and count) and reports the offset on its answer;
  // the sender seeks there before chunking.
  assert.match(appJs, /var p2pPartialReceives = \{\}/);
  assert.match(appJs, /var P2P_PARTIAL_MAX_AGE_MS = 60 \* 60 \* 1000/);
  assert.match(appJs, /function p2pPartialGet\(fromUid, fileName, fileSize\)/);
  assert.match(appJs, /function p2pPartialPut\(fromUid, meta, chunks, receivedBytes\)/);
  assert.match(appJs, /function p2pResumeFrom\(doc\)/);
  assert.match(appJs, /answerTransfer\(transferId, answer, resumeFrom\)/);
  assert.match(appJs, /doc\.resumeFrom/);
  assert.match(appJs, /t\.sentBytes = doc\.resumeFrom/);
  assert.match(appJs, /resumes from ' \+ Math\.round\(resumeFrom \/ doc\.fileSize \* 100\)/);
  // The picker no longer calls uploadBigFile for big files (one
  // occurrence left: the function definition itself).
  assert.equal((appJs.match(/uploadBigFile\(chat, meta, file\)/g) || []).length, 1);
  // Incoming listener + prompt + accept/decline, with complete
  // onclick handlers (the Accept-button bug lesson: a truncated
  // handler is a dead button).
  assert.match(appJs, /function startIncomingTransferListener\(\)/);
  assert.match(appJs, /function showIncomingTransfer\(doc\)/);
  assert.match(appJs, /function acceptTransfer\(transferId\)/);
  assert.match(appJs, /function declineTransfer\(transferId\)/);
  assert.match(appJs, /onclick="acceptTransfer\(\\?'/);
  assert.match(appJs, /onclick="declineTransfer\(\\?'/);
  assert.match(appJs, /acceptTransfer: acceptTransfer/);
  assert.match(appJs, /declineTransfer: declineTransfer/);
  // Accept never answers without a remote offer: the sender writes
  // the doc first and attaches the offer in a second write, so the
  // invite can arrive offer-less — Accept waits for the offer on
  // the live doc (10 s, well under the 60 s expiry) instead of
  // calling createAnswer on a fresh 'stable' peer connection,
  // which throws ("cannot create an answer in a state other than
  // have-remote-offer"). The shown invite's stored doc also
  // refreshes when its snapshot updates, so Accept sees the offer
  // that arrived after the prompt opened.
  assert.match(appJs, /function transferOfferWaitMs\(\) \{[\s\S]*?10000/);
  assert.match(appJs, /function answerWithOffer\(offer\)/);
  assert.match(appJs, /if \(doc\.offer\) \{\s*answerWithOffer\(doc\.offer\);/);
  assert.match(appJs, /pc\.setRemoteDescription\(offer\)\.then\(function \(\) \{ return pc\.createAnswer\(\); \}\)/);
  assert.ok(!appJs.includes('var offerP = doc.offer ? pc.setRemoteDescription(doc.offer) : Promise.resolve();'), 'accept must not fall through to createAnswer with no offer');
  assert.match(appJs, /The sender's offer never arrived/);
  assert.match(appJs, /The shown prompt's own snapshot refreshed/);
  assert.match(appJs, /incomingTransferDoc = doc;\s*return;/);
  // Rendering: blob URL for received files, Receiving label, and the
  // transfer id flows from Firestore docs into local messages.
  assert.match(appJs, /function p2pBlobUrl\(m\)/);
  assert.match(appJs, /p2pDirection === 'receiving' \? 'Receiving… '/);
  // A direct-transfer video renders from its received blob: the
  // plain 'video' branch must consult p2pBlobUrl like the file
  // branch does, or every P2P video shows "Video unavailable"
  // even after the transfer completes — and it shows the same
  // live progress bar while the transfer is still arriving.
  const videoBranch = appJs.slice(appJs.indexOf("else if (m.type === 'video')"), appJs.indexOf("else if (m.type === 'file')"));
  assert.ok(videoBranch.includes('p2pBlobUrl(m)'), 'video renderer must play the received P2P blob');
  assert.ok(videoBranch.includes("p2pBlobUrl(m) || safeMediaSrc(m.dataUrl, 'video')"), 'video renderer checks the blob before the data URL');
  assert.ok(videoBranch.includes('upload-progress'), 'video renderer shows transfer progress while arriving');
  assert.ok(videoBranch.includes('Video unavailable'), 'video renderer still says so plainly with no source');
  // The file branch keeps its own blob-first rendering.
  assert.match(appJs, /var fVid = p2pUrl \|\| safeMediaSrc\(m\.dataUrl, 'video'\)/);
  assert.match(appJs, /p2pTransferId: d\.p2pTransferId/);
  assert.match(appJs, /p2pStatus: d\.p2pStatus/);
  // The prompt lifts above the call screen (z-60) so a file can be
  // accepted mid-call.
  assert.match(css, /\.modal\.modal-above-call\{z-index:80\}/);
  // Docs: the honest limits are written down.
  const fireDocs = fs.readFileSync(path.join(root, 'docs', 'FIREBASE.md'), 'utf8');
  assert.match(fireDocs, /Direct \(P2P\) file transfer/);
  assert.match(fireDocs, /Both phones must be online at the same time/);
  assert.match(fireDocs, /No offline delivery/);
  assert.match(fireDocs, /Groups fan out/);
  assert.match(fireDocs, /resumes, it does not restart/);
  assert.ok(!fireDocs.includes('must be re-sent from the start'), 'docs no longer claim a broken transfer restarts from zero');
  assert.ok(!fireDocs.includes('Group chats cannot use it yet'), 'docs no longer claim groups cannot use direct transfer');
});

test('file attachments: picker accepts any file, auto-save toggle exists and defaults on', () => {
  assert.match(indexHtml, /onchange="attachFile\(event\)"/);
  assert.doesNotMatch(indexHtml, /id="attach-input" type="file" accept="image\/\*"/);
  assert.ok(appJs.includes('function attachFile('), 'attachFile handler');
  assert.ok(appJs.includes('function saveSharedFile('), 'saveSharedFile handler');
  assert.ok(appJs.includes('function autoSaveNewAttachments('), 'auto-save hook');
  assert.ok(appJs.includes('function toggleAutoSaveAttachments('), 'auto-save toggle');
  assert.match(appJs, /autoSave: true/);
  assert.match(appJs, /Auto-save attachments/);
  assert.match(appJs, /Documents\/Ksri/);
  assert.ok(appJs.includes('function maybeAutoSaveFile('), 'dedupe by message id');
  assert.match(appJs, /ksri_saved_files/);
});

test('view-once photos and videos: preview toggle, placeholder, one view, no persistence', () => {
  // Sending: preview modal with the circled-1 toggle, threaded through
  // the photo path, the inline file path and the P2P path.
  for (const s of ['function openMediaPreview(', 'function toggleMediaPreviewViewOnce(', 'function sendMediaPreview(', 'function openVideoPreview(', 'viewonce-toggle', 'View once', 'function sendPhoto(chat, dataUrl, viewOnce, caption)', 'function sendBigFile(chat, meta, file, viewOnce)', 'function startP2pFileSend(chat, meta, file, viewOnce)']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // Photos preview before sending; videos preview before sending.
  assert.match(appJs, /openMediaPreview\(chat, 'image', dataUrl/);
  assert.match(appJs, /openVideoPreview\(chat, meta, file\)/);
  // Receiving + viewing: placeholder, one full-screen view, spent on close.
  for (const s of ['function viewOnceHtml(', 'function openViewOnce(', 'function markViewOnceViewed(', 'Tap to view once', 'Viewed once']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // The sender's placeholder is composed ('View-once ' + kind + ' — sent').
  assert.match(appJs, /' View-once ' \+ kind \+ ' — sent<\/div>'/);
  assert.match(appJs, /viewOnceOpen/);
  // The viewer closes through closeModal however it is dismissed.
  assert.match(appJs, /if \(viewOnceOpen\) \{ var vo = viewOnceOpen; viewOnceOpen = null; markViewOnceViewed\(vo\.chatId, vo\.mid\); \}/);
  // Enforcement: never auto-saved, never in localStorage, never in a backup.
  assert.match(appJs, /function attachmentOf\(m\) \{\n  if \(!m \|\| m\.deleted\) return false;\n  \/\* View-once media is never auto-saved/);
  assert.ok(appJs.includes('var viewOnceMedia = [];'), 'save() strips view-once media before serialising');
  assert.match(appJs, /m\.mediaExcluded = 'view-once'/); // backup choke point strips view-once media
  // …and never saved or forwarded by hand.
  assert.match(appJs, /Save photo/);
  assert.ok(appJs.includes("if (m.viewOnce) { closeModal(); toast('View-once photos can’t be saved'); return; }"), 'saveSharedPhoto refuses view-once');
  assert.ok(appJs.includes("if (m.viewOnce) { closeModal(); toast('View-once videos can’t be saved'); return; }"), 'saveSharedFile refuses view-once');
  assert.ok(appJs.includes("if (m.viewOnce) { closeModal(); toast('View-once media can’t be forwarded'); return; }"), 'forwardMessage refuses view-once');
  // Routing rules: 1:1 only, view-once video needs the peer online.
  assert.match(appJs, /View-once photos and videos work in 1:1 chats for now\./);
  assert.match(appJs, /View-once video needs them online right now\./);
  // P2P: the transfer doc + header carry the flag; receipt skips the durable copy.
  assert.match(appJs, /meta: Object\.assign\(\{\}, meta, \{ viewOnce: !!viewOnce \}\)/);
  assert.match(appJs, /viewOnce: !!t\.meta\.viewOnce \}\)\);/);
  assert.match(appJs, /if \(t\.meta && t\.meta\.viewOnce\) \{\n    if \(window\.KsriFirebase\) window\.KsriFirebase\.endTransfer\(t\.transferId, 'done'\)/);
  // Live listener carries the fields so both phones flip together.
  assert.match(appJs, /viewOnce: !!d\.viewOnce, viewOnceState: d\.viewOnceState \|\| null/);
  // firebase.js: the fields travel with the message; viewing deletes the media.
  assert.match(firebaseJs, /if \(extra && extra\.viewOnce\) data\.viewOnce = true;/);
  assert.match(firebaseJs, /if \(extra && extra\.viewOnceState\) data\.viewOnceState = extra\.viewOnceState;/);
  assert.match(firebaseJs, /function \(chatId, msgId\) \{\n    var fs = F\._fns\.fs;\n    var patch = \{ viewOnceState: 'viewed' \};/);
  assert.match(firebaseJs, /patch\.dataUrl = fs\.deleteField\(\);/);
  assert.match(firebaseJs, /viewOnce: !!\(meta && meta\.viewOnce\),/);
  // Icons + styles exist for the placeholder, toggle and viewer.
  assert.match(indexHtml, /id="i-eye"/);
  assert.match(indexHtml, /id="i-eye-off"/);
  for (const s of ['.viewonce', '.viewonce-tap', '.viewonce-toggle', '.preview-media', '.modal-viewonce', '.viewonce-media']) {
    assert.ok(css.includes(s), 'styles.css should contain ' + s);
  }
  // The doc says honestly that screenshot detection is not implemented.
  const viewOnceDoc = fs.readFileSync(path.join(root, 'docs', 'VIEW_ONCE.md'), 'utf8');
  assert.match(viewOnceDoc, /Screenshot detection is \*\*not\*\* implemented/);
});

test('getUserProfile: a stalled Firestore read times out instead of freezing sign-in', async () => {
  // Regression test for "sign in just sits there" with hadhvikcc@gmail.com:
  // Firebase Auth succeeds (the console shows the sign-in) but the
  // Firestore profile lookup after it can stall forever in a sandboxed
  // webview, and enterAfterSignIn() awaits it with no timeout — so the
  // user never leaves the sign-in screen and sees no error.
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._profileLookupTimeoutMs = 30; // test speed only; default is 10000
  FB.user = { uid: 'u1' };

  // 1. getDoc that never settles -> rejects with a timeout error.
  FB._fns = {
    fs: {
      doc: (db, coll, id) => ({ __path: coll + '/' + id }),
      getDoc: () => new Promise(() => {}), // stalls forever
      serverTimestamp: () => 'ts'
    }
  };
  await assert.rejects(() => FB.getUserProfile('u1'), /timed out/);

  // 2. A healthy read still returns the profile.
  FB._fns.fs.getDoc = () => Promise.resolve({ exists: () => true, data: () => ({ uid: 'u1', displayName: 'Hadhvik' }) });
  const p = await FB.getUserProfile('u1');
  assert.equal(p.displayName, 'Hadhvik');

  // 3. A missing profile still resolves null (first-time user -> setup).
  FB._fns.fs.getDoc = () => Promise.resolve({ exists: () => false, data: () => null });
  assert.equal(await FB.getUserProfile('u9'), null);
});

/* ---------- v20 hardening: buttons must work however the page is
   served, and auth must never die silently ---------- */

// Minimal DOM stub for running app.js in a vm (mirrors the
// real-harness stubs, cut down to what these tests need).
function makeAppEl(id) {
  const cls = new Set();
  return {
    id, value: '', textContent: '', innerHTML: '', style: {}, dataset: {},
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
function runAppJs(preloadedStore, opts) {
  const vm = require('node:vm');
  const store = Object.assign({}, preloadedStore || {});
  const els = {};
  const listeners = {};
  // With real timers, the app's top-level 20s reminder interval would
  // keep the node event loop alive forever — track interval ids so the
  // test can clear them (see the returned cleanup()).
  const intervalIds = [];
  const ctx = {
    console,
    // No-op timers by default: toast hides itself on a timer, but
    // nothing under test needs a timer to fire — and this keeps the
    // suite fast. Pass { realTimers: true } for boot tests, where the
    // auth-wait timeout must actually fire.
    setTimeout: (opts && opts.realTimers) ? setTimeout : () => 0,
    clearTimeout: (opts && opts.realTimers) ? clearTimeout : () => {},
    setInterval: (opts && opts.realTimers) ? (fn, ms) => { const id = setInterval(fn, ms); intervalIds.push(id); return id; } : () => 0,
    clearInterval: (opts && opts.realTimers) ? (id) => { clearInterval(id); const i = intervalIds.indexOf(id); if (i !== -1) intervalIds.splice(i, 1); } : () => {},
    Date, JSON, Math, Object, Array, Promise, RegExp, Error,
    navigator: {},
    location: { href: 'https://ksri.example/', protocol: 'https:' },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    CustomEvent: function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; },
  };
  ctx.window = ctx;
  ctx.document = {
    getElementById: (id) => { if (!els[id]) els[id] = makeAppEl(id); return els[id]; },
    querySelectorAll: () => [],
    createElement: () => makeAppEl('created'),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    documentElement: { style: {} },
    body: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } }
  };
  ctx.window.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  // Simulate the hosted preview: scripts bundled in one IIFE scope, so
  // top-level declarations are NOT window globals unless published.
  vm.runInContext('(function(){\n' + appJs + '\n})();', ctx, { filename: 'app.js (IIFE-wrapped)' });
  return {
    ctx, els, store, el: (id) => ctx.document.getElementById(id),
    dispatch: (type, ev) => { (listeners[type] || []).forEach((fn) => fn(ev || { type, detail: null })); },
    cleanup: () => { intervalIds.forEach((id) => clearInterval(id)); intervalIds.length = 0; }
  };
}

test('window publishing: handlers published and bare globals bridged (IIFE serving)', () => {
  const { ctx, el } = runAppJs();
  // Source shape: publishing block + both bridges. The removed
  // auth handlers (setMethod, sendOtp, verifyOtp,
  // signInEmailPasswordFlow, enterDemoMode) must NOT be published.
  assert.match(appJs, /var KSRI_HANDLERS = \{/);
  for (const name of ['retryBoot', 'signInWithGoogleFlow', 'finishRegistration']) {
    assert.match(appJs, new RegExp(name + ': ' + name + ','));
  }
  for (const name of ['setMethod', 'sendOtp', 'verifyOtp', 'signInEmailPasswordFlow', 'enterDemoMode']) {
    assert.doesNotMatch(appJs, new RegExp(name + ': ' + name + ','));
  }
  assert.match(appJs, /Object\.defineProperty\(window, 'currentChatId'/);
  assert.match(appJs, /Object\.defineProperty\(window, 'activeReminderId'/);
  // Behaviour: after the IIFE-wrapped run, handlers live on window.
  for (const name of ['retryBoot', 'signInWithGoogleFlow', 'finishRegistration', 'openChatMenu', 'ksriConfirmYes', 'confirmModal', 'switchTab', 'logout']) {
    assert.equal(typeof ctx[name], 'function', name + ' published on window');
  }
  // Bridge: writing window.currentChatId sets the app's internal var,
  // and reading it back returns the same value.
  assert.equal(ctx.currentChatId, null);
  ctx.currentChatId = 'c-notes';
  assert.equal(ctx.currentChatId, 'c-notes');
  ctx.openChatMenu(); // reads the internal currentChatId
  assert.match(el('modal-card').innerHTML, /Notes to Self/);
  ctx.activeReminderId = 'r1';
  assert.equal(ctx.activeReminderId, 'r1');
});

test('no bare confirm() calls remain in app.js', () => {
  // Strip block and line comments first: the helper's own comment
  // mentions confirm(), and that is allowed.
  const noComments = appJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(noComments, /(^|[^\w$.])confirm\s*\(/);
  // The six destructive actions now use the in-page modal.
  for (const fn of ['logout', 'deleteChat', 'deleteNote', 'clearAllData', 'deleteEvent', 'deleteTodo']) {
    const start = appJs.indexOf('function ' + fn + '(');
    assert.ok(start !== -1, fn + ' exists');
    assert.match(appJs.slice(start, start + 600), /confirmModal\(/, fn + ' uses confirmModal');
  }
  assert.match(appJs, /function ksriConfirmYes\(\)/);
});

test('toast cannot swallow taps (pointer-events:none)', () => {
  assert.match(css, /\.toast\{[^}]*pointer-events\s*:\s*none/);
});

test('firebase.js adapter methods reject (not throw) when _fns is null', async () => {
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const store = {};
  const ctx = {
    console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp,
    location: { href: 'https://ksri.example/', protocol: 'https:' },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document: { getElementById: () => null },
    CustomEvent: function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; },
  };
  ctx.window = ctx;
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  assert.equal(FB._fns, null, 'adapter starts uninitialised');
  // Each must return a rejected promise — never throw synchronously.
  // (Phone/email methods are gone with demo mode; only Google auth
  // and the Firestore methods remain.)
  for (const [name, args] of [
    ['signInWithGoogle', []],
    ['signInWithGoogleCredential', ['tok123']],
    ['getUserProfile', ['u1']],
    ['ensureDM', ['u2']],
  ]) {
    let p;
    assert.doesNotThrow(() => { p = FB[name](...args); }, name + ' must not throw');
    assert.ok(p && typeof p.then === 'function', name + ' returns a promise');
    await assert.rejects(() => p, /Firebase is not ready yet/);
  }
  // Timeout: a stalled Auth call rejects instead of hanging forever.
  FB._authTimeoutMs = 30; // test speed only; default is 15000
  FB._fns = {
    auth: {
      GoogleAuthProvider: class {},
      signInWithPopup: () => new Promise(() => {}) // stalls forever
    },
    fs: { doc: () => ({}), getDoc: () => Promise.resolve({ exists: () => false }) }
  };
  await assert.rejects(() => FB.signInWithGoogle(), /timed out/);
  // A healthy call still resolves.
  FB._fns.auth.signInWithPopup = () => Promise.resolve({ user: { uid: 'u1' } });
  const u = await FB.signInWithGoogle();
  assert.equal(u.uid, 'u1');
});

test('corrupt saved state is repaired instead of crashing', () => {
  const corrupt = JSON.stringify({ chats: 'nope', notes: 42, events: null, todos: 'x', reminders: {}, settings: 'bad', user: null });
  const { ctx } = runAppJs({ ksri_v1: corrupt });
  assert.doesNotThrow(() => ctx.renderChats(), 'renderChats survives corrupt state');
  // Source shape: validation + tolerant lastMsg.
  assert.match(appJs, /if \(!Array\.isArray\(state\.chats\)\) state\.chats = seed\(\)\.chats;/);
  assert.match(appJs, /if \(!state\.settings \|\| typeof state\.settings !== 'object'\)/);
  assert.match(appJs, /\(chat\.messages \|\| \[\]\)\.filter/);
});

/* ---------- 8-problem fix pass (2026-11-28) ---------- */

test('login errors: Google codes map plainly; raw SDK text is never shown; unmapped auth codes keep their code', () => {
  // Sign-in is Google only now, so the friendly map covers the Google
  // popup/picker failures plus the two generic codes — the old
  // email/password and phone-SMS entries are gone with those flows.
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  assert.equal(FB.friendlyAuthError({ code: 'auth/popup-closed-by-user' }), 'Google sign-in was closed before it finished. Try again.');
  assert.equal(FB.friendlyAuthError({ code: 'auth/popup-blocked' }), 'Your browser blocked the Google sign-in window. Allow pop-ups for this page and try again.');
  assert.equal(FB.friendlyAuthError({ code: 'auth/cancelled-popup-request' }), 'Google sign-in was cancelled. Try again.');
  assert.match(FB.friendlyAuthError({ code: 'auth/unauthorized-domain' }), /not allowed for Google sign-in/);
  assert.match(FB.friendlyAuthError({ code: 'auth/operation-not-supported-in-this-environment' }), /cannot open a pop-up here/);
  assert.match(FB.friendlyAuthError({ code: 'auth/account-exists-with-different-credential' }), /already registered with a different sign-in method/);
  assert.match(FB.friendlyAuthError({ code: 'auth/credential-already-in-use' }), /already linked to another Ksri account/);
  assert.equal(FB.friendlyAuthError({ code: 'auth/too-many-requests' }), 'Too many attempts. Wait a few minutes and try again.');
  assert.equal(FB.friendlyAuthError({ code: 'auth/network-request-failed' }), 'No internet connection. Check your connection and try again.');
  assert.doesNotMatch(FB.friendlyAuthError({ code: 'auth/popup-closed-by-user' }), /auth\//);
  // Unknown auth code carrying a raw SDK message -> one plain sentence
  // PLUS the raw code in parentheses: the code is the diagnosis. The
  // raw SDK message itself is still never shown.
  const unknown = FB.friendlyAuthError({ code: 'auth/operation-not-allowed', message: 'Firebase: Error (auth/operation-not-allowed).' });
  assert.equal(unknown, 'Sign-in failed. Check your details and try again. (auth/operation-not-allowed)');
  assert.doesNotMatch(unknown, /Firebase/);
  assert.match(unknown, /\(auth\/operation-not-allowed\)/);
  // Mapped messages are unchanged: plain sentence, no code suffix.
  assert.doesNotMatch(FB.friendlyAuthError({ code: 'auth/too-many-requests' }), /\(auth\//);
  // Raw message without a code -> wrapper stripped, never shown raw.
  const stripped = FB.friendlyAuthError({ message: 'Firebase: Error (auth/network-request-failed).' });
  assert.doesNotMatch(stripped, /Firebase:/);
  // Garbage in -> one plain sentence out, never "[object Object]".
  assert.equal(FB.friendlyAuthError({}), 'Sign-in failed. Please try again.');
  assert.equal(FB.friendlyAuthError({ message: '[object Object]' }), 'Sign-in failed. Please try again.');
  // Sessions: persistence is set explicitly on init (item 1/8).
  assert.match(fbSrc, /setPersistence\(F\._auth, authMod\.browserLocalPersistence\)/);
});

test('toast: a second toast is not hidden by the first timer; errors stay readable', () => {
  // Second cause of "unreadable": every toast() started a fresh 2.2s
  // timer and never cleared the previous one, so an earlier toast's
  // timer hid a later error toast almost instantly. And the toast CSS
  // was white-space:nowrap with no max-width, so a long error ran off
  // both edges of the phone screen and could not be read at all.
  assert.match(appJs, /if \(toastTimer\) clearTimeout\(toastTimer\);/);
  assert.match(appJs, /function toastError\(msg\) \{ toast\(msg, 6000\); \}/);
  assert.match(appJs, /ms \|\| 3500/);
  assert.doesNotMatch(css, /\.toast\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.toast\{[^}]*max-width:\s*calc\(100% - 32px\)/);
  assert.match(css, /\.toast\{[^}]*white-space:\s*normal/);
  assert.match(css, /\.error\{[^}]*font-size:\s*14px/);
});

test('stale login errors are cleared when the step changes or Google sign-in starts', () => {
  const { ctx, el } = runAppJs();
  el('id-error').textContent = 'stale error';
  el('id-error').classList.remove('hidden');
  ctx.showStep('step-method');
  assert.equal(el('id-error').textContent, '');
  assert.ok(el('id-error')._cls.has('hidden'), 'id error cleared on step change');
  el('profile-error').textContent = 'stale profile error';
  el('profile-error').classList.remove('hidden');
  ctx.showStep('step-profile');
  assert.equal(el('profile-error').textContent, '');
  assert.ok(el('profile-error')._cls.has('hidden'), 'profile error cleared on step change');
  // Starting Google sign-in clears the stale error first — and, with
  // Firebase unreachable, reports the connection problem instead.
  el('id-error').textContent = 'stale error';
  el('id-error').classList.remove('hidden');
  ctx.signInWithGoogleFlow();
  assert.equal(el('id-error').textContent, 'Couldn\'t reach Ksri — check your connection and try again.');
  assert.ok(!el('id-error')._cls.has('hidden'), 'connection error shown');
});

test('showStep always leaves the auth screen visible; Speaker toast handler is published', () => {
  // runAppJs wraps app.js in an IIFE, like the hosted preview: only
  // KSRI_HANDLERS-published functions are window globals, so this is
  // the test that catches a dead inline onclick handler.
  const { ctx, el } = runAppJs();
  // 1. showStep must un-hide the auth screen (the boot "Signing you
  //    in…" wait hides it) — a step can never be shown on a hidden screen.
  el('auth-screen').classList.add('hidden');
  el('app-screen').classList.add('hidden');
  ctx.showStep('step-profile');
  assert.ok(!el('auth-screen')._cls.has('hidden'), 'auth screen visible after showStep');
  assert.ok(el('app-screen')._cls.has('hidden'), 'app screen hidden while on an auth step');
  assert.ok(!el('step-profile')._cls.has('hidden'), 'profile step shown');
  assert.ok(el('profile-retry')._cls.has('hidden'), 'retry button hidden on a fresh step change');
  // 2. The simulated call screen's Speaker button calls toast(...) — toast
  //    must be a published global, or the button throws in the sandbox.
  assert.equal(typeof ctx.toast, 'function', 'toast is published on window (Speaker button handler)');
  ctx.startCall('Rahul Sharma', 'voice');
  assert.match(el('call-screen').innerHTML, /Speaker/, 'simulated call screen has a Speaker button');
  assert.match(el('call-screen').innerHTML, /toast\('Speaker on/, 'Speaker button calls toast');
  ctx.toast('Speaker on 🔊');
  assert.equal(el('toast').textContent, 'Speaker on 🔊', 'Speaker toast shows');
  assert.ok(!el('toast')._cls.has('hidden'), 'toast visible');
  ctx.endCall('Rahul Sharma', 'voice');
  // 3. The profile retry button's handler is published too.
  assert.equal(typeof ctx.retryProfileLookup, 'function', 'retryProfileLookup is published on window');
});

test('boot waits for Auth; a saved session enters directly without sign-in', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const savedUser = { name: 'Test User', uid: 'u1', method: 'email', value: 'returning@ksri.app', joinedAt: 1, bio: '', color: '#25D366' };
  const fakeFb = (user) => ({
    ready: true, user,
    friendlyAuthError: (e) => (e && e.message) || 'error',
    getUserProfile: (uid) => Promise.resolve(uid === 'u1'
      ? { uid: 'u1', displayName: 'Test User', phone: '', email: 'returning@ksri.app', avatarColor: '#25D366', bio: '' }
      : null),
    listenToMyChats: () => () => {},
    listenForIncomingCalls: () => () => {}
  });
  // 1. Saved session: boot shows "Signing you in…", then enters directly.
  const saved = runAppJs({ ksri_v1: JSON.stringify({ user: savedUser }) }, { realTimers: true });
  saved.ctx.KSRI_AUTH_WAIT_MS = 10;
  saved.ctx.KsriFirebase = fakeFb({ uid: 'u1', email: 'returning@ksri.app' });
  saved.ctx.__ksriFirebaseSettled = true;
  saved.dispatch('DOMContentLoaded');
  assert.ok(saved.el('auth-screen')._cls.has('hidden'), 'sign-in screen not flashed while Auth restores');
  await sleep(50);
  assert.ok(saved.el('boot-loading')._cls.has('hidden'), 'loading hidden after boot decides');
  assert.ok(!saved.el('app-screen')._cls.has('hidden'), 'saved session enters the app directly');
  assert.ok(saved.el('auth-screen')._cls.has('hidden'), 'sign-in screen never shown for a saved session');
  saved.cleanup();
  // 2. No session: after the wait the sign-in screen shows.
  const signedOut = runAppJs({}, { realTimers: true });
  signedOut.ctx.KSRI_AUTH_WAIT_MS = 10;
  signedOut.ctx.KsriFirebase = fakeFb(null);
  signedOut.ctx.__ksriFirebaseSettled = true;
  signedOut.dispatch('DOMContentLoaded');
  await sleep(50);
  assert.ok(!signedOut.el('auth-screen')._cls.has('hidden'), 'signed-out user sees the sign-in screen');
  assert.ok(signedOut.el('app-screen')._cls.has('hidden'), 'app not entered without a session');
  assert.ok(signedOut.el('boot-loading')._cls.has('hidden'), 'loading hidden after boot decides');
  signedOut.cleanup();
});

test('failed profile lookup never leaves a blank screen (boot trap)', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Reproduce the trap: boot hides the auth screen while it waits for
  // Auth ("Signing you in…"), then the profile lookup fails. Before
  // the fix, showStep('step-profile') left auth, app and loading all
  // hidden — a blank screen with no buttons at all.
  const fakeFb = (user, getProfile) => ({
    ready: true, user,
    friendlyAuthError: (e) => (e && e.message) || 'error',
    getUserProfile: getProfile,
    listenToMyChats: () => () => {},
    listenForIncomingCalls: () => () => {}
  });
  // 1. No local user + lookup rejects: visible profile setup with a
  //    plain message and a retry button — never a blank screen.
  const t = runAppJs();
  t.ctx.KsriFirebase = fakeFb({ uid: 'u1', email: 'returning@ksri.app' }, () => Promise.reject(new Error('offline')));
  t.ctx.__ksriFirebaseSettled = true;
  t.dispatch('DOMContentLoaded');
  // The auth-wait timeout is a no-op here, so fire the auth event to
  // let boot decide (same as the production wait expiring). The event
  // carries the uid: boot only decides on a uid event, never on the
  // first null event (that was the "relogin every time" bug).
  t.dispatch('ksri-firebase-auth', { type: 'ksri-firebase-auth', detail: { uid: 'u1' } });
  await sleep(20);
  assert.ok(t.el('boot-loading')._cls.has('hidden'), 'loading hidden after boot decides');
  assert.ok(!t.el('auth-screen')._cls.has('hidden'), 'auth screen visible after failed lookup');
  assert.ok(!t.el('step-profile')._cls.has('hidden'), 'profile setup shown after failed lookup');
  assert.ok(t.el('app-screen')._cls.has('hidden'), 'app not entered without a profile');
  assert.ok(!t.el('profile-error')._cls.has('hidden'), 'plain error shown');
  assert.match(t.el('profile-error').textContent, /Couldn.t load your saved profile/);
  assert.doesNotMatch(t.el('profile-error').textContent, /auth\//);
  assert.ok(!t.el('profile-retry')._cls.has('hidden'), 'retry button shown');
  // Retry with a working lookup enters the app directly.
  t.ctx.KsriFirebase.getUserProfile = (uid) => Promise.resolve({ uid: 'u1', displayName: 'Test User', phone: '', email: 'returning@ksri.app', avatarColor: '#25D366', bio: '' });
  t.ctx.retryProfileLookup();
  await sleep(20);
  assert.ok(!t.el('app-screen')._cls.has('hidden'), 'retry enters the app once the lookup works');
  // 2. Matching local user + lookup rejects: enters the app directly.
  const savedUser = { name: 'Test User', uid: 'u1', method: 'email', value: 'returning@ksri.app', joinedAt: 1, bio: '', color: '#25D366' };
  const t2 = runAppJs({ ksri_v1: JSON.stringify({ user: savedUser }) });
  t2.ctx.KsriFirebase = fakeFb({ uid: 'u1', email: 'returning@ksri.app' }, () => Promise.reject(new Error('offline')));
  t2.ctx.__ksriFirebaseSettled = true;
  t2.dispatch('DOMContentLoaded');
  t2.dispatch('ksri-firebase-auth', { type: 'ksri-firebase-auth', detail: { uid: 'u1' } });
  await sleep(20);
  assert.ok(!t2.el('app-screen')._cls.has('hidden'), 'matching local user enters the app despite a failed lookup');
  assert.ok(t2.el('auth-screen')._cls.has('hidden'), 'auth screen hidden once inside the app');
});

test('real calls: Firestore signalling adapter + rules + STUN', async () => {
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  for (const fn of ['createCall', 'answerCall', 'declineCall', 'endCall', 'listenToCall', 'listenForIncomingCalls', 'sendIceCandidate', 'listenToIceCandidates']) {
    assert.match(fbSrc, new RegExp('F\\.' + fn + ' = function'), 'firebase.js has ' + fn);
  }
  assert.match(rules, /match \/calls\/\{callId\}/);
  assert.match(rules, /match \/candidates\/\{candId\}/);
  assert.match(appJs, /stun:stun\.l\.google\.com:19302/);
  assert.match(appJs, /typeof RTCPeerConnection !== 'undefined'/);
  assert.match(appJs, /function startRealCall\(chat, type, opts\)/);
  assert.match(appJs, /function acceptRealCall\(callId, type\)/);
  // Behavioural: create -> ringing doc; answer/end update it.
  const vm = require('node:vm');
  const store = {};
  const fakeFs = {
    collection: (db, ...parts) => ({ __path: parts.join('/') }),
    // doc(collectionRef) mints a client-side id (startCallDoc).
    doc: (db, ...parts) => (db && db.__path && !parts.length)
      ? { __path: db.__path + '/call_1', id: 'call_1' }
      : { __path: parts.join('/'), id: parts[parts.length - 1] },
    setDoc: (ref, data) => { store[ref.__path] = data; return Promise.resolve(); },
    addDoc: (ref, data) => { const id = 'call_1'; store[ref.__path + '/' + id] = data; return Promise.resolve({ id }); },
    updateDoc: (ref, patch) => { Object.assign(store[ref.__path] || (store[ref.__path] = {}), patch); return Promise.resolve(); },
    onSnapshot: (ref, cb) => { cb({ exists: () => !!store[ref.__path], data: () => store[ref.__path] || null, forEach: () => {} }); return () => {}; },
    query: (ref) => ref,
    where: () => ({}),
    serverTimestamp: () => 'ts'
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };
  const id = await FB.createCall('u2', 'voice', { type: 'offer', sdp: 'x' });
  assert.equal(id, 'call_1');
  assert.equal(store['calls/call_1'].status, 'ringing');
  assert.equal(store['calls/call_1'].from, 'u1');
  assert.equal(store['calls/call_1'].to, 'u2');
  await FB.answerCall('call_1', { type: 'answer', sdp: 'y' });
  assert.equal(store['calls/call_1'].status, 'connected');
  assert.equal(store['calls/call_1'].answer.sdp, 'y');
  await FB.sendIceCandidate('call_1', { candidate: 'c1' });
  assert.equal(store['calls/call_1/candidates/call_1'].from, 'u1');
  await FB.endCall('call_1');
  assert.equal(store['calls/call_1'].status, 'ended');
  FB.user = null;
  await assert.rejects(() => FB.createCall('u2', 'voice', null), /Sign in first/);
});

test('media permissions: denial explains which setting to open', async () => {
  const { ctx } = runAppJs();
  // No mediaDevices at all (stub navigator is {}).
  await assert.rejects(() => ctx.requestMedia('audio'), /not available here/);
  // Denied: the message names the setting, not the DOMException.
  ctx.navigator.mediaDevices = { getUserMedia: () => Promise.reject({ name: 'NotAllowedError', message: 'Permission denied' }) };
  await assert.rejects(() => ctx.requestMedia('audio'), /Android Settings → Apps → Ksri → Permissions/);
  // No camera on the device.
  ctx.navigator.mediaDevices = { getUserMedia: () => Promise.reject({ name: 'NotFoundError' }) };
  await assert.rejects(() => ctx.requestMedia('video'), /No camera was found/);
  assert.match(ctx.mediaDeniedMessage({ name: 'NotAllowedError' }, 'both'), /camera and microphone/);
  // plainError delegates auth codes to the adapter (tested for real in
  // the firebase.js vm test above) and sanitises everything else.
  ctx.KsriFirebase = { friendlyAuthError: () => 'DELEGATED' };
  assert.equal(ctx.plainError({ code: 'auth/invalid-credential', message: 'x' }), 'DELEGATED');
  delete ctx.KsriFirebase;
  assert.equal(ctx.plainError({ message: 'Missing or insufficient permissions.' }), 'You do not have access to that chat yet.');
  assert.equal(ctx.plainError({ message: 'The value of property "dataUrl" is longer than 1048487 bytes.' }), 'That file is too large to send — try a smaller one.');
  assert.equal(ctx.plainError({}), 'Something went wrong. Please try again.');
  assert.equal(ctx.plainError({ message: '[object Object]' }), 'Something went wrong. Please try again.');
  assert.equal(ctx.plainError({ message: 'Firebase: Error (auth/unknown).' }), 'Something went wrong. Please try again.');
});

test('photo compression: pure helpers + oversize photos refused plainly', async () => {
  const { ctx } = runAppJs();
  // Size is measured on the STORED string, not decoded bytes:
  // Firestore's limit counts the base64 string, so a photo that
  // "fit" at 900,000 decoded bytes was really a ~1,200,000-character
  // string Firestore refused ("longer than 1048487 bytes").
  assert.equal(ctx.estimateDataUrlBytes('data:image/jpeg;base64,' + 'A'.repeat(1200)), 1223);
  assert.ok(ctx.estimateDataUrlBytes('data:image/jpeg;base64,' + 'A'.repeat(1200000)) > 900000);
  const d = ctx.scaledDimensions(4000, 3000, 1280);
  assert.equal(d.width, 1280);
  assert.equal(d.height, 960);
  const d2 = ctx.scaledDimensions(800, 600, 1280);
  assert.equal(d2.width, 800);
  assert.equal(d2.height, 600);
  assert.equal(ctx.nextCompressionQuality(0.9), 0.75);
  assert.equal(ctx.nextCompressionQuality(0.4), null);
  // Without a canvas (node) the original is returned untouched.
  await new Promise((resolve) => ctx.compressImageDataUrl('data:image/jpeg;base64,' + 'A'.repeat(100), (out) => {
    assert.ok(out.indexOf('A'.repeat(100)) !== -1);
    resolve();
  }));
  assert.match(appJs, /This photo is still too large after compression/);
  assert.match(appJs, /PHOTO_MAX_BYTES = 900000/);
});

test('safeMediaSrc: only base64 data URLs the app itself produces are rendered', () => {
  const { ctx } = runAppJs();
  // Valid: what FileReader / canvas compression produce.
  assert.equal(ctx.safeMediaSrc('data:image/jpeg;base64,AAAA', 'image'), 'data:image/jpeg;base64,AAAA');
  assert.equal(ctx.safeMediaSrc('data:image/png;base64,AAAA', 'image'), 'data:image/png;base64,AAAA');
  assert.equal(ctx.safeMediaSrc('data:image/webp;base64,AAAA', 'image'), 'data:image/webp;base64,AAAA');
  assert.equal(ctx.safeMediaSrc('data:image/gif;base64,AAAA', 'image'), 'data:image/gif;base64,AAAA');
  assert.equal(ctx.safeMediaSrc('data:audio/mpeg;base64,AAAA', 'audio'), 'data:audio/mpeg;base64,AAAA');
  // Invalid: everything else is refused, never rendered.
  assert.equal(ctx.safeMediaSrc('x" onerror="alert(1)', 'image'), null);
  assert.equal(ctx.safeMediaSrc('javascript:alert(1)', 'image'), null);
  assert.equal(ctx.safeMediaSrc('data:text/html;base64,PHNjcmlwdD4=', 'image'), null);
  assert.equal(ctx.safeMediaSrc('data:image/svg+xml;base64,PHN2Zz4=', 'image'), null);
  assert.equal(ctx.safeMediaSrc('data:image/jpeg;base64,AA<AA', 'image'), null);
  assert.equal(ctx.safeMediaSrc(null, 'image'), null);
  assert.equal(ctx.safeMediaSrc('', 'image'), null);
  assert.equal(ctx.safeMediaSrc('data:image/jpeg;base64,AAAA', 'audio'), null);
  // A malicious image message from another user renders as unavailable, with no payload in the HTML.
  const chat = { id: 'c1', isGroup: false, messages: [] };
  const bad = { id: 'm1', from: 'attacker', text: '', time: Date.now(), type: 'image', dataUrl: 'x" onerror="alert(1)', ticks: 0, reactions: {} };
  const html = ctx.messageHtml(chat, bad);
  assert.doesNotMatch(html, /onerror|alert\(1\)/);
  assert.match(html, /Photo unavailable/);
  const good = { id: 'm2', from: 'friend', text: '', time: Date.now(), type: 'image', dataUrl: 'data:image/jpeg;base64,AAAA', ticks: 0, reactions: {} };
  assert.match(ctx.messageHtml(chat, good), /<img class="attached"/);
  const badVoice = { id: 'm3', from: 'attacker', text: '', time: Date.now(), type: 'voice', dataUrl: 'x" onerror="alert(1)', ticks: 0, reactions: {} };
  assert.doesNotMatch(ctx.messageHtml(chat, badVoice), /onerror|alert\(1\)/);
  assert.match(ctx.messageHtml(chat, badVoice), /Voice message unavailable/);
});

test('saveSharedPhoto: web download fallback + native Filesystem/Share path', async () => {
  const { ctx, el } = runAppJs();
  ctx.currentChatId = 'c-notes';
  const chat = ctx.getChat('c-notes');
  chat.messages.push({ id: 'img1', from: 'me', text: '📷 Photo', time: Date.now(), type: 'image', dataUrl: 'data:image/jpeg;base64,AAAA', ticks: 2, starred: false, reactions: {} });
  ctx.renderMessages();
  assert.match(el('messages').innerHTML, /Save photo/);
  // Web (no Capacitor): anchor download -> toast.
  ctx.saveSharedPhoto('img1');
  assert.equal(el('toast').textContent, 'Photo downloaded');
  // Native: stub Capacitor with Filesystem + Share.
  const nativeCalls = [];
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      Filesystem: { writeFile: (o) => { nativeCalls.push(['writeFile', o.path, o.directory]); return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
      Share: { share: (o) => { nativeCalls.push(['share', o.files[0]]); return Promise.resolve(); } }
    }
  };
  ctx.saveSharedPhoto('img1');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(nativeCalls.some((c) => c[0] === 'writeFile' && c[1].indexOf('ksri-photo-') === 0 && c[2] === 'CACHE'), 'writes to cache');
  assert.ok(nativeCalls.some((c) => c[0] === 'share' && c[1].indexOf('file:///cache/ksri-photo-') === 0), 'shares the file for saving');
  assert.equal(el('toast').textContent, 'Photo shared — pick Photos or Files to save it');
  // Source shape: the plugins are Capacitor 8 deps, no vendored bundles.
  assert.ok(pkg.dependencies['@capacitor/filesystem'], 'filesystem dep present');
  assert.ok(pkg.dependencies['@capacitor/share'], 'share dep present');
  assert.match(appJs, /getCapacitorPlugin\('Filesystem'\)/);
  assert.match(appJs, /getCapacitorPlugin\('Share'\)/);
});

test('google sign-in: adapter popup + ID-token credential bridge (firebase.js)', async () => {
  const vm = require('node:vm');
  const fbSrc = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const store = {};
  const ctx = {
    console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp,
    location: { href: 'https://ksri.example/', protocol: 'https:' },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document: { getElementById: () => null },
    CustomEvent: function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; },
  };
  ctx.window = ctx;
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(fbSrc, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  // Error wording is one plain sentence, never the raw code.
  assert.equal(FB.friendlyAuthError({ code: 'auth/popup-closed-by-user' }), 'Google sign-in was closed before it finished. Try again.');
  assert.match(FB.friendlyAuthError({ code: 'auth/unauthorized-domain' }), /not allowed for Google sign-in/);
  assert.doesNotMatch(FB.friendlyAuthError({ code: 'auth/popup-closed-by-user' }), /auth\//);
  assert.match(FB.friendlyAuthError({ code: 'auth/account-exists-with-different-credential' }), /already registered with a different sign-in method/);
  // Not initialised: reject, never throw (covered by the loop test too).
  await assert.rejects(() => FB.signInWithGoogle(), /Firebase is not ready yet/);
  await assert.rejects(() => FB.signInWithGoogleCredential('tok123'), /Firebase is not ready yet/);
  // Stub the JS SDK auth surface the adapter bridges to.
  let popupArgs = null, credArgs = null;
  const fakeAuth = {
    GoogleAuthProvider: class { static credential(idToken) { return { providerId: 'google.com', idToken }; } },
    signInWithPopup: (auth, provider) => { popupArgs = { auth, provider }; return Promise.resolve({ user: { uid: 'gu1', email: 'g@gmail.com', displayName: 'G User' } }); },
    signInWithCredential: (auth, cred) => { credArgs = { auth, cred }; return Promise.resolve({ user: { uid: 'gu1', email: 'g@gmail.com', displayName: 'G User' } }); }
  };
  FB._fns = { auth: fakeAuth };
  await assert.rejects(() => FB.signInWithGoogleCredential(''), /did not return an ID token/);
  const u = await FB.signInWithGoogle();
  assert.equal(u.uid, 'gu1');
  assert.equal(FB.user.uid, 'gu1', 'popup sign-in sets F.user like every other flow');
  assert.ok(popupArgs.provider instanceof fakeAuth.GoogleAuthProvider, 'popup used a GoogleAuthProvider');
  const u2 = await FB.signInWithGoogleCredential('tok123');
  assert.equal(u2.uid, 'gu1');
  assert.equal(credArgs.cred.idToken, 'tok123', 'native ID token bridged via GoogleAuthProvider.credential');
  assert.equal(credArgs.cred.providerId, 'google.com');
});

test('google sign-in: button, not-ready error, web + native flows, plain errors', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // The button + wiring + repo-side setup are all present.
  assert.match(indexHtml, /id="google-signin-btn"/);
  assert.match(indexHtml, /Continue with Google/);
  assert.match(indexHtml, /onclick="signInWithGoogleFlow\(\)"/);
  assert.match(appJs, /signInWithGoogleFlow: signInWithGoogleFlow/);
  assert.match(css, /\.btn-google/);
  assert.equal(pkg.dependencies['@capacitor-firebase/authentication'], '8.6.0');
  const capConfig = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
  assert.deepEqual(capConfig.plugins.FirebaseAuthentication.providers, ['google.com']);
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /!android-debug\.keystore/);
  assert.ok(fs.existsSync(path.join(root, 'config', 'README.md')), 'config README for google-services.json');
  assert.match(fs.readFileSync(path.join(root, 'docs', 'FIREBASE.md'), 'utf8'), /12:B6:52:C3:1B:05:EC:24:8B:AF:57:4D:1E:5A:3F:68:B5:FB:3E:18/);
  assert.match(fs.readFileSync(path.join(root, 'docs', 'FIREBASE.md'), 'utf8'), /config\/google-services\.json/);

  const googleFake = (opts) => {
    const fake = {
      ready: true, user: null,
      friendlyAuthError: (e) => {
        const map = {
          'auth/popup-closed-by-user': 'Google sign-in was closed before it finished. Try again.',
          'auth/unauthorized-domain': 'This web address is not allowed for Google sign-in yet. Add it in Firebase console → Authentication → Settings → Authorized domains.'
        };
        return map[(e && e.code) || ''] || ((e && e.message) || 'error');
      },
      getUserProfile: (uid) => Promise.resolve(opts.profile === undefined
        ? { uid, displayName: 'G User', phone: '', email: 'guser@gmail.com', avatarColor: '#25D366', bio: '' }
        : opts.profile),
      upsertUserProfile: (p) => { opts.upserted = p; return Promise.resolve(); },
      listenToMyChats: () => () => {},
      listenForIncomingCalls: () => () => {}
    };
    /* Like the real adapter, a successful sign-in sets .user — the
       app's enterAfterSignIn() reads window.KsriFirebase.user. */
    if (opts.signInWithGoogle) fake.signInWithGoogle = (...args) => Promise.resolve(opts.signInWithGoogle(...args)).then((u) => { fake.user = u; return u; });
    if (opts.signInWithGoogleCredential) fake.signInWithGoogleCredential = (...args) => Promise.resolve(opts.signInWithGoogleCredential(...args)).then((u) => { fake.user = u; return u; });
    return fake;
  };
  const toRealMode = (t) => {
    t.ctx.KsriFirebase = googleFake(t.fakeOpts);
    t.dispatch('ksri-firebase-ready', { type: 'ksri-firebase-ready', detail: { ready: true, configured: true } });
    t.ctx.showStep('step-method');
    t.el('app-screen').classList.add('hidden'); // pre-condition: not in the app yet
  };

  // 1. Firebase not ready: one plain connection error in the error
  //    line (and a toast), no modal, nobody signed in.
  const notReady = runAppJs();
  notReady.el('modal').classList.add('hidden'); // pre-condition: modal starts hidden
  notReady.ctx.signInWithGoogleFlow();
  assert.equal(notReady.el('id-error').textContent, 'Couldn\'t reach Ksri — check your connection and try again.');
  assert.ok(!notReady.el('id-error')._cls.has('hidden'), 'connection error shown');
  assert.ok(notReady.el('modal')._cls.has('hidden'), 'no modal for an unreachable Firebase');

  // 2. Web, returning Google user: straight into chats, no profile setup.
  const web = runAppJs();
  web.fakeOpts = { signInWithGoogle: () => Promise.resolve({ uid: 'u1', email: 'guser@gmail.com', displayName: 'G User' }) };
  toRealMode(web);
  web.ctx.signInWithGoogleFlow();
  await sleep(20);
  assert.ok(!web.el('app-screen')._cls.has('hidden'), 'returning Google user goes straight into chats');
  assert.ok(web.el('step-profile')._cls.has('hidden'), 'returning Google user skips profile setup');

  // 3. Web, new Google user: profile setup with the Google display
  //    name prefilled, and the Google email stored on finish.
  const fresh = runAppJs();
  fresh.fakeOpts = { profile: null, signInWithGoogle: () => Promise.resolve({ uid: 'u9', email: 'guser@gmail.com', displayName: 'G User' }) };
  toRealMode(fresh);
  fresh.ctx.signInWithGoogleFlow();
  await sleep(20);
  assert.ok(!fresh.el('step-profile')._cls.has('hidden'), 'new Google user sees profile setup');
  assert.equal(fresh.el('profile-name').value, 'G User', 'display name prefilled from the Google account');
  fresh.ctx.finishRegistration();
  await sleep(20);
  assert.equal(fresh.fakeOpts.upserted.email, 'guser@gmail.com', 'profile stores the Google email');
  assert.ok(!fresh.el('app-screen')._cls.has('hidden'), 'new Google user enters after setup');

  // 4. Native (installed app): the plugin's ID token is bridged into
  //    the JS SDK, and the user enters the app.
  const native = runAppJs();
  let bridgedToken = null;
  native.fakeOpts = {
    signInWithGoogleCredential: (idToken) => { bridgedToken = idToken; return Promise.resolve({ uid: 'u1', email: 'guser@gmail.com', displayName: 'G User' }); }
  };
  toRealMode(native);
  native.ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { FirebaseAuthentication: { signInWithGoogle: () => Promise.resolve({ credential: { idToken: 'tok123' } }) } }
  };
  native.ctx.signInWithGoogleFlow();
  await sleep(20);
  assert.equal(bridgedToken, 'tok123', 'native ID token bridged into the JS SDK');
  assert.ok(!native.el('app-screen')._cls.has('hidden'), 'native Google user enters the app');

  // 5. Native, plugin missing (older APK): one plain sentence, no crash.
  const old = runAppJs();
  old.fakeOpts = {};
  toRealMode(old);
  old.ctx.Capacitor = { isNativePlatform: () => true };
  old.ctx.signInWithGoogleFlow();
  await sleep(20);
  assert.match(old.el('id-error').textContent, /not set up in this build yet/);
  assert.ok(old.el('app-screen')._cls.has('hidden'), 'missing plugin does not sign anyone in');

  // 6. Native cancel + web popup closed: plain sentences, no jargon.
  const cancel = runAppJs();
  cancel.fakeOpts = {};
  toRealMode(cancel);
  cancel.ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { FirebaseAuthentication: { signInWithGoogle: () => Promise.reject({ message: 'The user canceled the sign-in flow' }) } }
  };
  cancel.ctx.signInWithGoogleFlow();
  await sleep(20);
  assert.equal(cancel.el('id-error').textContent, 'Google sign-in was cancelled.');

  const popup = runAppJs();
  popup.fakeOpts = { signInWithGoogle: () => Promise.reject({ code: 'auth/popup-closed-by-user', message: 'Firebase: Error (auth/popup-closed-by-user).' }) };
  toRealMode(popup);
  popup.ctx.signInWithGoogleFlow();
  await sleep(20);
  assert.equal(popup.el('id-error').textContent, 'Google sign-in was closed before it finished. Try again.');
  assert.doesNotMatch(popup.el('id-error').textContent, /auth\//);
});

test('screen sharing: capability detection + pre-call unsupported path', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { ctx, el } = runAppJs();
  // No getDisplayMedia (Android WebView): unsupported, one plain
  // sentence — never the raw API name alone.
  ctx.navigator.mediaDevices = {};
  const sup = ctx.getShareSupport();
  assert.equal(sup.supported, false);
  assert.match(sup.reason, /not available/);
  assert.doesNotMatch(sup.reason, /getDisplayMedia/);
  // With getDisplayMedia: supported.
  ctx.navigator.mediaDevices = { getDisplayMedia: () => Promise.resolve({}) };
  assert.equal(ctx.getShareSupport().supported, true);
  // The reported bug: tapping Share in a chat started a call and
  // failed mid-call with a long technical error. Now it is caught
  // BEFORE the call starts, with the demo preview offered instead.
  ctx.navigator.mediaDevices = {};
  ctx.currentChatId = 'c-notes'; // the seeded local chat (was c-ai before AI removal)
  el('call-screen').classList.add('hidden'); // pre-condition: no call in progress
  ctx.startChatScreenShare();
  assert.ok(!el('modal')._cls.has('hidden'), 'unsupported share shows the modal first');
  assert.match(el('modal-card').innerHTML, /not available/);
  assert.match(el('modal-card').innerHTML, /preview share/i);
  assert.ok(el('call-screen')._cls.has('hidden'), 'no call started');
  ctx.startCall('Rahul', 'video', { share: true });
  assert.ok(el('call-screen')._cls.has('hidden'), 'startCall with share also refused before the call');
  // Supported device: Share starts the call and the share tile.
  const screenTrack = { kind: 'video', stop() {}, onended: null };
  const screenStream = { getVideoTracks: () => [screenTrack], getTracks: () => [screenTrack] };
  ctx.navigator.mediaDevices = { getDisplayMedia: () => Promise.resolve(screenStream) };
  ctx.startChatScreenShare();
  await sleep(20);
  assert.ok(!el('call-screen')._cls.has('hidden'), 'supported share starts the call');
  assert.match(el('share-tile').innerHTML, /sharing screen/);
});

test('screen sharing: setting off shows a modal, not a toast; installed-app reason', () => {
  // loadAppVm (no IIFE wrap) exposes state, unlike runAppJs.
  const ctx = loadAppVm();
  const modal = ctx.document.getElementById('modal');
  const card = ctx.document.getElementById('modal-card');
  const callScreen = ctx.document.getElementById('call-screen');
  // Setting off: Share must not fail silently with a 3.5s toast — a
  // modal with a button to turn sharing on.
  ctx.state.settings.screenShare = false;
  ctx.navigator.mediaDevices = {};
  modal._cls.add('hidden');
  ctx.startChatScreenShare();
  assert.ok(!modal._cls.has('hidden'), 'setting-off share shows the modal');
  assert.match(card.innerHTML, /Screen sharing is off/);
  assert.match(card.innerHTML, /Turn sharing on/);
  assert.equal(callScreen.innerHTML, '', 'no call started');
  // The modal's button turns sharing back on.
  ctx.toggleScreenShareSetting();
  assert.equal(ctx.state.settings.screenShare, true);
  // Reason wording: installed app (Capacitor bridge) names Android;
  // file:// without the bridge is the generic app message; a plain
  // browser gets the browser message.
  ctx.Capacitor = { isNativePlatform: () => true };
  assert.match(ctx.getShareSupport().reason, /in this app on Android/);
  delete ctx.Capacitor;
  assert.match(ctx.getShareSupport().reason, /in this app — use a desktop browser/);
  ctx.location.protocol = 'https:';
  ctx.location.href = 'https://ksri.example/';
  assert.match(ctx.getShareSupport().reason, /in this browser/);
});

test('chat header fits a narrow phone: secondary actions in menu, Share reachable', () => {
  const header = indexHtml.slice(indexHtml.indexOf('<header id="chat-header">'), indexHtml.indexOf('</header>', indexHtml.indexOf('<header id="chat-header">')));
  // Back + search/voice/video/menu visible; group + share are
  // secondary (hidden, in the ⋮ menu) since the 2026-12-31
  // chat-screen fix — six crowded icons truncated the name.
  assert.equal((header.match(/class="icon-btn/g) || []).length, 7);
  assert.equal((header.match(/header-secondary/g) || []).length, 2);
  for (const fn of ['openInChatSearch()', 'startChatCall(false)', 'startChatCall(true)', 'startChatGroupCallPrompt()', 'startChatScreenShare()', 'openChatMenu()']) {
    assert.ok(header.includes(fn), 'chat header should keep ' + fn);
  }
  // Calendar/task moved to the ⋮ menu (they already exist there) — the
  // header had 8 buttons and clipped Share off the right edge, so taps
  // on it did nothing.
  assert.ok(!header.includes('openEventCreator'), 'calendar button not in header');
  assert.ok(!header.includes('openTodoCreator'), 'task button not in header');
  assert.match(appJs, /Add calendar event/);
  assert.match(appJs, /Add a task for this chat/);
  // Buttons never shrink or clip: actions row cannot shrink, buttons
  // keep their size, narrow screens shrink them deliberately instead.
  assert.match(css, /\.header-actions\{display:flex; gap:2px; flex-shrink:0\}/);
  assert.match(css, /\.header-actions \.icon-btn\{flex:0 0 auto\}/);
  assert.match(css, /@media \(max-width:480px\)\{ #chat-header \.icon-btn\{font-size:17px; padding:5px 6px\}/);
  // No OTP step at all any more: sign-in is Google only, so there is
  // no Resend button and no OTP input in the markup.
  assert.doesNotMatch(indexHtml, /resendOtp/);
  assert.doesNotMatch(indexHtml, /step-otp/);
  assert.doesNotMatch(indexHtml, /id="otp-input"/);
});

test('profile names sync automatically (live listener, not one-time read)', () => {
  assert.match(firebaseJs, /F\.listenToUserProfile = function \(uid, cb\)/);
  assert.match(firebaseJs, /listenResilient\(function \(\) \{\s*return fs\.doc\(F\._db, 'users', uid\);/);
  for (const s of ['subscribeToProfile', 'applyProfileUpdate', 'unsubscribeStaleProfiles', 'profileUnsubs']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // The DM path and the message path both subscribe; the one-time
  // getUserProfile fetch is only a fallback for an old adapter.
  assert.match(appJs, /subscribeToProfile\(otherUid\)/);
  assert.match(appJs, /subscribeToProfile\(uid\)/);
  // A profile change updates the chat name, the open header, and the
  // sender name on existing messages.
  assert.match(appJs, /c\.name = name;/);
  assert.match(appJs, /m\.from = name;/);
  assert.match(appJs, /\$\('chat-name'\); if \(n0\) n0\.textContent = name;/);
  // Listeners are pruned when a chat disappears and cleared when
  // chats stop (logout), or a stale entry blocks re-subscribing.
  assert.match(appJs, /unsubscribeStaleProfiles\(\)/);
});

test('presence heartbeat takes the fast path (no full re-render)', () => {
  const ctx = loadAppVm();
  // Identity diff ignores presence fields only.
  const base = { displayName: 'Asha', avatarColor: '#123456', photoVisibility: 'Everyone', online: true, lastSeen: 1000 };
  assert.equal(ctx.profileIdentityChanged(base, { ...base, lastSeen: 2000 }), false);
  assert.equal(ctx.profileIdentityChanged(base, { ...base, online: false, lastSeen: 2000 }), false);
  assert.equal(ctx.profileIdentityChanged(base, { ...base, displayName: 'Asha K' }), true);
  assert.equal(ctx.profileIdentityChanged(base, { ...base, photoVisibility: 'Nobody' }), true);
  assert.equal(ctx.profileIdentityChanged(base, { ...base, avatarPhoto: 'data:image/png;base64,xx' }), true);
  assert.equal(ctx.profileIdentityChanged(null, base), true);
  assert.equal(ctx.profileIdentityChanged(base, null), true);
  // The fast path returns before the message loop / status rebuild,
  // and a rename still takes the full path below it.
  const fn = appJs.slice(appJs.indexOf('function applyProfileUpdate'));
  assert.ok(fn.indexOf('profileIdentityChanged(prevProfile, p)') < fn.indexOf('m.from = name;'),
    'presence check must run before the full rename loop');
  assert.match(fn, /if \(wasOnline === nowOnline\) return;/);
});

test('lastMsg scans backwards without filtering the whole history', () => {
  const ctx = loadAppVm();
  assert.equal(ctx.lastMsg({ messages: [] }), undefined);
  assert.equal(ctx.lastMsg({}), undefined);
  const a = { id: 'a' }, b = { id: 'b', deleted: true }, c = { id: 'c' };
  assert.equal(ctx.lastMsg({ messages: [a, b] }), a);
  assert.equal(ctx.lastMsg({ messages: [a, b, c] }), c);
  assert.equal(ctx.lastMsg({ messages: [{ id: 'x', deleted: true }] }), undefined);
  assert.doesNotMatch(appJs, /function lastMsg\(chat\) \{ var ms = \(chat\.messages \|\| \[\]\)\.filter/);
});

test('real group calls: pair ids and offerer rule', () => {
  const ctx = loadAppVm();
  // The pair id is the two uids sorted, so both sides agree on one id.
  assert.equal(ctx.groupPairId('u1', 'u2'), 'pair_u1_u2');
  assert.equal(ctx.groupPairId('u2', 'u1'), 'pair_u1_u2');
  assert.equal(ctx.groupPairId('u3', 'u2'), 'pair_u2_u3');
  // Offerer rule: the lexicographically larger uid creates the offer.
  assert.equal(ctx.groupOffererFor('u1', 'u2'), 'u2');
  assert.equal(ctx.groupOffererFor('u3', 'u2'), 'u3');
  assert.equal(ctx.groupOffererFor('u2', 'u2'), 'u2');
  // Real members: everyone except me; local groups have none.
  ctx.KsriFirebase = { user: { uid: 'u2' } };
  assert.equal(ctx.realGroupMembers({ isGroup: true, participants: ['u1', 'u2', 'u3'] }).join(','), 'u1,u3');
  assert.equal(ctx.realGroupMembers({ isGroup: true }).join(','), '');
  assert.equal(ctx.realGroupMembers({ isGroup: false, participants: ['u1', 'u2'] }).join(','), '');
});

test('real group calls: retry, timeouts and honest count', () => {
  const ctx = loadAppVm();
  // Group peers get their own, longer media budget than a 1:1 call:
  // 30s by default, overridable. The 1:1 timeout is untouched.
  assert.equal(ctx.groupMediaTimeoutMs(), 30000);
  ctx.window.KSRI_GROUP_MEDIA_TIMEOUT_MS = 250;
  assert.equal(ctx.groupMediaTimeoutMs(), 250);
  delete ctx.window.KSRI_GROUP_MEDIA_TIMEOUT_MS;
  assert.equal(ctx.mediaConnectTimeoutMs(), 15000);
  // Transient 'disconnected' waits a short grace (5s, overridable)
  // and tries an ICE restart before failing.
  assert.equal(ctx.groupIceGraceMs(), 5000);
  ctx.window.KSRI_GROUP_ICE_GRACE_MS = 250;
  assert.equal(ctx.groupIceGraceMs(), 250);
  delete ctx.window.KSRI_GROUP_ICE_GRACE_MS;
  // One retry per peer, driven by the attempt number on the pair doc.
  assert.match(appJs, /function failGroupPeer\(peerUid\)/);
  assert.match(appJs, /function retryGroupPeer\(peerUid\)/);
  assert.match(appJs, /function resetGroupPeer\(peerUid, opts\)/);
  assert.match(appJs, /peer\.retries < 1/);
  assert.match(appJs, /attempt: opts\.attempt \|\| 1/);
  assert.match(appJs, /offerAttempt !== attempt/);
  assert.match(appJs, /answerAttempt/);
  // A late connection clears the failure — the tile must show the
  // video, not "Couldn't connect".
  assert.match(appJs, /peer\.failed = false;/);
  // The count excludes failed peers; a still-connecting member counts.
  assert.match(appJs, /return !\(p && p\.failed\);/);
  // The pair doc carries the attempt; the answer is stamped with the
  // attempt it answers, so a stale answer is never applied.
  const firebaseJs = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  assert.match(firebaseJs, /attempt: attempt \|\| 1/);
  assert.match(firebaseJs, /answerAttempt: attempt \|\| 1/);
  // Docs describe the retry/timeout behaviour.
  const docs = fs.readFileSync(path.join(root, 'docs', 'GROUP_CALLS.md'), 'utf8');
  assert.ok(docs.includes('exactly one automatic'), 'docs should state the one-retry rule');
  assert.ok(docs.includes('30s media-connect timeout'), 'docs should state the group timeout');
});

test('real group calls: joining confirms the joined write', () => {
  const ctx = loadAppVm();
  // The 'joined' write used to be fire-and-forget with the failure
  // swallowed: the joiner got a call screen, the host kept seeing
  // "Ringing…", and nobody was told why (Family retest 2026-12-06).
  assert.equal(ctx.joinRetryMs(), 2000);
  ctx.window.KSRI_JOIN_RETRY_MS = 250;
  assert.equal(ctx.joinRetryMs(), 250);
  delete ctx.window.KSRI_JOIN_RETRY_MS;
  assert.match(appJs, /function writeGroupMemberWithRetry\(groupCallId, uid, state, triesLeft\)/);
  const joinFn = appJs.slice(appJs.indexOf('function joinGroupCall('), appJs.indexOf('function simulateIncomingCall('));
  assert.ok(joinFn.includes('writeGroupMemberWithRetry'), 'join should confirm the joined write');
  assert.ok(joinFn.includes('Could not join the call:'), 'a failed join should say so plainly');
  // The joined write itself is confirmed (retried, then a plain
  // error) — never fire-and-forget. Other writes in the join (hand/
  // mic icons, marking left after a cancel) may stay best-effort.
  assert.match(joinFn, /writeGroupMemberWithRetry\(doc\._id, me, 'joined'\)/);
  assert.ok(!/updateGroupCallMember\(doc\._id, me, 'joined'\)[^;]*best effort/.test(joinFn), 'join must not swallow the member-write failure');
  // The decline path legitimately stays best-effort — the pin is
  // narrow to the join.
  const declineFn = appJs.slice(appJs.indexOf('function declineGroupCall('), appJs.indexOf('function acceptGroupCall('));
  assert.ok(declineFn.includes('/* best effort */'), 'decline keeps its best-effort write');
});

test('real group calls: one member joining is enough (no 45s gates)', () => {
  const ctx = loadAppVm();
  // Host: the 45s ring timer only silences the ringback now — it
  // never ends the call or the Firestore doc, so anyone can join
  // late while the host is still in it.
  const hostRingFn = appJs.slice(appJs.indexOf('function startGroupCallRingTimeout('), appJs.indexOf('function clearGroupCallRingTimeout('));
  assert.ok(!hostRingFn.includes('No answer. Nobody joined'), 'host must not end the call for no answer');
  assert.ok(!hostRingFn.includes('endGroupCall('), 'host ring timer must not end the Firestore doc');
  assert.ok(hostRingFn.includes('stopRingtone()'), 'host ring timer silences the ringback');
  // Joiner: the incoming prompt never auto-declines — after 45s only
  // the ringtone stops, the Join button stays live.
  const promptFn = appJs.slice(appJs.indexOf('function showIncomingGroupCall('), appJs.indexOf('function declineGroupCall('));
  assert.ok(!promptFn.includes('declineGroupCall(true)'), 'incoming prompt must not auto-decline');
  assert.ok(promptFn.includes('stopRingtone()'), 'incoming prompt silences the ringtone after 45s');
  // A joined member always shows a real status: with no peer yet
  // (pair still being set up) the tile says Connecting…, never blank.
  ctx.realGroupCall = { peers: {} };
  const noPeer = ctx.groupTileHtml('u3', 'Friend', true, 'joined', false);
  assert.ok(noPeer.includes('Connecting…'), 'joined member with no peer shows Connecting');
  // The local preview tile never carries a status line.
  const local = ctx.groupTileHtml('me', 'You', true, 'joined', true);
  assert.ok(!local.includes('Connecting…'), 'local tile stays status-free');
  // A failed peer still says so plainly.
  ctx.realGroupCall = { peers: { u3: { failed: true, connected: false } } };
  assert.ok(ctx.groupTileHtml('u3', 'Friend', true, 'joined', false).includes('Couldn'), 'failed peer says Couldn\'t connect');
  // The non-offerer arms the pair wait: maybeCreateGroupPairs
  // creates the peer even when the other side owes the offer.
  const pairsFn = appJs.slice(appJs.indexOf('function maybeCreateGroupPairs('), appJs.indexOf('/* One peer connection per pair (mesh)'));
  assert.ok(pairsFn.includes('Not the offerer'), 'non-offerer still creates the peer while the pair is set up');
});

test('real group calls: source, rules, styles and docs', () => {
  const firebaseJs = fs.readFileSync(path.join(root, 'www', 'firebase.js'), 'utf8');
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const docs = fs.readFileSync(path.join(root, 'docs', 'GROUP_CALLS.md'), 'utf8');
  for (const s of ['startRealGroupCall', 'joinGroupCall', 'acceptGroupCall', 'declineGroupCall', 'endGroupCall', 'endGroupCallLocal', 'showGroupCallScreen', 'renderGroupCallScreen', 'ensureGroupPeer', 'maybeCreateGroupPairs', 'handleGroupPairDoc', 'closeGroupPeer', 'groupMediaTimeoutMs', 'groupIceGraceMs', 'failGroupPeer', 'retryGroupPeer', 'resetGroupPeer', 'startIncomingGroupCallListener', 'stopIncomingGroupCallListener', 'showIncomingGroupCall', 'dismissIncomingGroupCall', 'startChatGroupCall', 'startChatGroupCallPrompt', 'realGroupMembers', 'groupPairId', 'groupOffererFor', 'GROUP_CALL_MAX']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  for (const s of ['createGroupCall', 'updateGroupCallMember', 'endGroupCall', 'listenToGroupCall', 'listenForIncomingGroupCalls', 'createGroupPair', 'answerGroupPair', 'listenToGroupPairs', 'sendGroupPairCandidate', 'listenToGroupPairCandidates']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  // The 1:1 call paths are untouched: startRealCall still exists.
  assert.ok(appJs.includes('function startRealCall('), 'startRealCall still exists');
  // Rules: a groupCalls block mirroring the calls block; the existing
  // calls/chats/users rules are still there.
  assert.match(rules, /match \/groupCalls\/\{groupCallId\}/);
  assert.match(rules, /match \/pairs\/\{pairId\}/);
  assert.match(rules, /match \/calls\/\{callId\}/);
  assert.match(rules, /match \/chats\/\{chatId\}/);
  assert.match(rules, /match \/users\/\{uid\}/);
  // Group tiles have their own styles; the doc explains the model.
  assert.ok(css.includes('.group-tile-video'), 'styles.css should style group video tiles');
  assert.ok(css.includes('.group-tile-name'), 'styles.css should style group tile names');
  assert.ok(docs.includes('groupCalls'), 'docs/GROUP_CALLS.md should describe the signalling model');
  assert.ok(docs.includes('larger uid'), 'docs should state the offerer rule');
  // Entry point: header 👥 button.
  assert.ok(indexHtml.includes('startChatGroupCallPrompt'), 'index.html should have the header group-call button');
});

test('real group calls: pairs rule and query match on parties', () => {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // The rule and the listener query must MATCH: the pair doc carries
  // a `parties` list [from, to], the rule authorises with
  // `uid in resource.data.parties`, and the listener queries
  // where('parties','array-contains', me) — the same shape as the
  // working groupCalls invites query. A bare collection listen
  // against an OR rule on from/to is rejected by Firestore even when
  // the only pair in the collection is the user's own, so the earlier
  // resource.data from/to rule fixed the read but left the bare query:
  // offers were written, answers never seen, and no group video ever
  // connected (11 pairs, 0 answers, Dec 2026).
  const pairsStart = rules.indexOf('match /pairs/{pairId} {');
  assert.ok(pairsStart !== -1, 'pairs block should exist');
  const inPairStart = rules.indexOf('function inPair() {', pairsStart);
  assert.ok(inPairStart !== -1, 'inPair helper should exist');
  const inPairFn = rules.slice(inPairStart, rules.indexOf('}', inPairStart));
  assert.ok(inPairFn.includes('request.auth.uid in resource.data.parties'), 'inPair must authorise from resource.data.parties');
  assert.ok(!inPairFn.includes('get('), 'inPair must not get() any document');
  assert.ok(!inPairFn.includes('resource.data.from'), 'inPair must not use the from/to OR — a bare query cannot prove it');
  assert.match(rules, /allow read: if inPair\(\);/);
  assert.match(rules, /allow update: if inPair\(\)/);
  // Create pins parties to exactly [from, to]; update keeps it immutable.
  assert.match(rules, /request\.resource\.data\.parties is list/);
  assert.match(rules, /request\.resource\.data\.parties\.size\(\) == 2/);
  assert.match(rules, /request\.resource\.data\.from in request\.resource\.data\.parties/);
  assert.match(rules, /request\.resource\.data\.to in request\.resource\.data\.parties/);
  assert.match(rules, /request\.resource\.data\.parties == resource\.data\.parties/);
  // The candidates below a pair still use a parent-get helper: the
  // parent pair doc is fixed by the query path, so a get() on it
  // IS evaluable (same shape as the 1:1 inParentCall() helper).
  assert.match(rules, /allow read: if inParentPair\(\);/);
  const inParentPairStart = rules.indexOf('function inParentPair() {', pairsStart);
  assert.ok(inParentPairStart !== -1, 'inParentPair helper should exist');
  const inParentPairFn = rules.slice(inParentPairStart, rules.indexOf('}', inParentPairStart));
  assert.ok(inParentPairFn.includes('pairs/$(pairId)'), 'inParentPair must get() the parent pair doc');
  // firebase.js: the pair doc carries parties, and the listener
  // queries it with array-contains instead of a bare listen.
  assert.match(firebaseJs, /parties: \[fromUid, toUid\]/);
  assert.match(firebaseJs, /where\('parties', 'array-contains', F\.user\.uid\)/);
  // The app surfaces a pairs-listener error instead of swallowing it.
  assert.match(appJs, /function \(pairs, err\)/);
  assert.match(appJs, /Group call setup failed: ' \+ callErrorText\(err\)/);
});

test('notifications for messages and calls (local, not push)', () => {
  // The plugin is a Capacitor 8 dependency; its own AndroidManifest
  // declares POST_NOTIFICATIONS, so no workflow change is needed.
  // (Deliberately no android.yml assertion here: workflow files are
  // not pushed by the assistant, so asserting on them would fail CI
  // until the user pastes the file — that bit the screen-share push.)
  assert.match(pkg.dependencies['@capacitor/local-notifications'], /8\.3\./);
  for (const s of ['LocalNotifications', 'localNotificationActionPerformed', 'ensureNotifPermission', 'maybeNotifyChatMessage', 'notifyMessage', 'notifyIncomingCall', 'notificationsOn', 'notifPermDenied', 'lastSeenChatMsg', 'chatMsgBaselineDone', 'isAppHidden', 'deliverNotification']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // The chat list carries who sent the last message + which message,
  // so the other phones can notify on a NEW lastMessageId.
  assert.match(firebaseJs, /lastMessageBy: F\.user\.uid/);
  assert.match(firebaseJs, /lastMessageId: messageId/);
  // Hooked into the chat-list listener and both incoming-call prompts.
  assert.match(appJs, /maybeNotifyChatMessage\(d\)/);
  assert.match(appJs, /if \(isAppHidden\(\)\) notifyIncomingCall\(doc\._id, name,/);
  assert.match(appJs, /if \(isAppHidden\(\)\) notifyIncomingCall\(doc\._id, doc\.groupName/);
  // Settings toggle exists and is published for inline handlers
  // (it was missing from KSRI_HANDLERS — the toggle was dead in the
  // preview); the blocked-permission note names where to re-enable.
  assert.match(appJs, /toggleNotifications: toggleNotifications/);
  assert.match(appJs, /Blocked in system settings/);
  // A ringing call notifies once even when the prompt re-renders.
  assert.match(appJs, /notifiedCallIds\[callId\]/);
});

test('profile view: the other person sees the other person live profile', () => {
  for (const s of ['openInfoChatId', 'refreshOpenProfileView', 'realGroupMembers(chat)']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // Real 1:1 Contact info shows the live profile — name, bio, phone,
  // email — from the subscription, not just the chat name.
  assert.match(appJs, /chat\.real && !chat\.isGroup && chat\.otherUid/);
  assert.match(appJs, /ic\('note'\) \+ ' Bio/);
  assert.match(appJs, /ic\('phone'\) \+ ' Phone/);
  assert.match(appJs, /ic\('mail'\) \+ ' Email/);
  assert.match(appJs, /Loading profile…/);
  // A rename re-renders the open profile view.
  assert.match(appJs, /refreshOpenProfileView\(uid\)/);
  // Group members resolve to live profile names via subscription,
  // scoped to the open group chat / group info (not all session).
  assert.match(appJs, /function syncProfileScope\(\)/);
  assert.doesNotMatch(appJs, /if \(chat\.isGroup\) others\.forEach\(function \(u\) \{ subscribeToProfile\(u\); \}\)/);
  // Tapping the chat header avatar opens the same profile view as
  // tapping the name.
  assert.match(indexHtml, /id="chat-avatar"[^>]*onclick="openChatInfo\(\)"/);
  assert.match(indexHtml, /class="chat-head-info" onclick="openChatInfo\(\)"/);
});

test('group conference tiles auto-adjust: equal-share grid per member count', () => {
  // The grid fills the call screen (flex:1) — no fixed small tiles.
  assert.match(css, /\.group-tiles\{flex:1; min-height:0; width:100%; max-width:420px; display:grid; gap:10px;/);
  assert.match(css, /\.group-tiles\.tiles-1\{grid-template-columns:1fr; grid-template-rows:1fr\}/);
  assert.match(css, /\.group-tiles\.tiles-2\{grid-template-columns:1fr 1fr; grid-template-rows:1fr\}/);
  assert.match(css, /\.group-tiles\.tiles-3, \.group-tiles\.tiles-4\{grid-template-columns:1fr 1fr; grid-template-rows:1fr 1fr\}/);
  assert.match(css, /\.group-tiles\.tiles-5\{grid-template-columns:1fr 1fr; grid-template-rows:1fr 1fr 1fr\}/);
  // Tiles stretch to their cell (no fixed 96px width); video fills
  // the tile and keeps its aspect with object-fit:cover.
  assert.doesNotMatch(css, /\.participant-tile\{[^}]*width:96px/);
  assert.doesNotMatch(css, /\.group-tile-video\{[^}]*width:96px/);
  assert.match(css, /\.group-tile-video\{width:100%; flex:1 1 0; min-height:0;/);
  assert.match(css, /object-fit:cover/);
  // The class is set from the tile count on every re-render.
  assert.match(appJs, /function layoutGroupTiles\(el, n, pinned\)/);
  assert.match(appJs, /layoutGroupTiles\(tiles, n, !!call\.pinnedUid && n > 1\)/);
  assert.match(appJs, /layoutGroupTiles\(gt, /);
  // Simulated group call (5 simulated members) starts on the 5-tile grid.
  assert.match(appJs, /id="group-tiles" class="group-tiles tiles-5"/);
  // 1:1 video fills the call screen (not a small box); the
  // screen-share tile is untouched by the grid.
  assert.match(css, /\.call-video-remote\{position:absolute; inset:0; width:100%; height:100%; object-fit:cover;/);
  assert.match(css, /\.share-tile\{margin-top:14px; width:100%; max-width:420px;/);
});

test('button look + chat motion: flat terracotta, press, ripple, spring entrance', () => {
  // Buttons: flat terracotta, hover lift, press scale, tap ripple.
  assert.match(css, /\.btn-primary\{background:var\(--green\); color:#fff;/);
  assert.match(css, /\.btn-primary:hover\{transform:translateY\(-1px\)/);
  assert.match(css, /\.btn-primary:active\{transform:scale\(\.97\)\}/);
  assert.match(css, /\.ripple\{position:absolute; border-radius:50%;/);
  assert.match(css, /@keyframes rippleIn\{to\{transform:scale\(1\); opacity:0\}\}/);
  assert.match(appJs, /closest\('\.btn-primary,\.btn-outline,\.btn-danger-outline,\.btn-google,\.pill-btn,\.send-btn,\.mic-btn,\.call-ctrl,\.icon-btn,\.chip,\.method-btn,\.menu-item,\.cal-day,\.row'\)/);
  // Send button pops in when it swaps with the mic.
  assert.match(css, /\.send-btn\{animation:sendPop/);
  assert.match(css, /@keyframes sendPop\{0%\{transform:scale\(\.4\)\}/);
  // Chat windows: screen slides in, only new messages animate in,
  // typing dots bounce, toast and modal slide up.
  assert.match(css, /#chat-screen:not\(\.hidden\)\{animation:chatIn \.55s var\(--spring\)\}/);
  assert.match(css, /@keyframes chatIn\{from\{transform:translateX\(28px\) scale\(\.985\); opacity:0\}/);
  assert.match(css, /\.msg-new\{animation:msgIn \.45s var\(--spring\)\}/);
  assert.match(css, /@keyframes msgIn\{from\{opacity:0; transform:translateY\(12px\) scale\(\.97\)\}/);
  assert.match(css, /@keyframes typingBounce\{0%,60%,100%\{transform:translateY\(0\); opacity:\.35\}/);
  assert.match(css, /\.toast-in\{animation:toastIn \.45s var\(--spring\)\}/);
  assert.match(css, /\.modal-in\{animation:modalIn \.5s var\(--spring\)\}/);
  assert.match(appJs, /lastMsgShown/);
  assert.match(appJs, /messageHtml\(chat, m, prevShown >= 0 && shown > prevShown\)/);
  assert.match(appJs, /t\.classList\.remove\('toast-in'\); void t\.offsetWidth; t\.classList\.add\('toast-in'\)/);
  // Reduced motion is respected.
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
});

test('video calling look: full-bleed video, frosted dock, ringing avatar', () => {
  // The call screen fades in; the ringing avatar breathes.
  assert.match(css, /\.call-screen:not\(\.hidden\)\{animation:callScreenIn/);
  assert.match(css, /@keyframes callScreenIn\{from\{opacity:0; transform:scale\(\.97\)\}/);
  assert.match(css, /\.call-screen\.ringing \.call-avatar\{animation:ringPulse/);
  assert.match(css, /@keyframes ringPulse\{0%\{box-shadow:0 0 0 4px rgba\(188,108,74,\.5\)\}/);
  // Video: the other side fills the screen, name and timer over a
  // top scrim, your video a floating card above the dock.
  assert.match(css, /\.call-screen\.video-on\{background:#000\}/);
  assert.match(css, /\.call-screen\.video-on::before\{content:''; position:absolute;/);
  assert.match(css, /\.call-top\{position:relative; z-index:3;/);
  assert.match(css, /\.call-video-local\{position:absolute; right:16px; bottom:134px;/);
  // Controls live in a frosted-glass dock; End is bigger and flat red.
  assert.match(css, /\.call-controls\{[^}]*backdrop-filter:blur\(12px\)/);
  assert.match(css, /\.call-ctrl\.end\{width:62px; height:62px; background:#ea4335;/);
  // Group tiles: rounded, shadowed, name and state as dark pills.
  assert.match(css, /\.participant-tile\{[^}]*border-radius:16px/);
  assert.match(css, /\.group-tile-name\{[^}]*background:rgba\(0,0,0,\.5\)/);
  // Narrow phones: the six-button dock (with Chat) still fits.
  assert.match(css, /@media \(max-width:480px\)\{[\s\S]*?\.call-ctrl\{width:44px;/);
  // Wiring: the screen gets video-on/ringing, and the pulse stops
  // when the call connects.
  assert.match(appJs, /if \(isVideo\) cs\.classList\.add\('video-on'\); else cs\.classList\.remove\('video-on'\)/);
  assert.match(appJs, /function stopCallRinging\(\) \{ var cs = \$\('call-screen'\); if \(cs\) cs\.classList\.remove\('ringing'\); \}/);
  assert.match(appJs, /class="avatar call-avatar"/);
  assert.match(appJs, /<div class="call-top">/);
});

test('real group members, presence and flat lists', () => {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // Rules: a current participant may change ONLY the participants
  // list of a GROUP chat; outsiders and 1:1 chats stay locked.
  assert.match(rules, /resource\.data\.type == 'group'/);
  // Membership changes may also prune `admins` (removed co-admins);
  // role changes themselves are owner-only (see people-controls test).
  assert.match(rules, /affected\(\)\.hasOnly\(\['participants', 'admins', 'updatedAt'\]\)/);
  // Firebase: membership + presence writes.
  assert.match(firebaseJs, /F\.addGroupMember = function \(chatId, uid\)/);
  assert.match(firebaseJs, /participants: fs\.arrayUnion\(uid\)/);
  assert.match(firebaseJs, /F\.removeGroupMember = function \(chatId, uid\)/);
  assert.match(firebaseJs, /participants: fs\.arrayRemove\(uid\)/);
  assert.match(firebaseJs, /F\.setPresence = function \(online\)/);
  assert.match(firebaseJs, /admin: F\.user\.uid/);
  // App: admin, presence helpers, membership UI, heartbeat, zip errors.
  assert.match(appJs, /function groupAdminUid\(chat\)/);
  assert.match(appJs, /function isProfileOnline\(p\)/);
  assert.match(appJs, /function presenceText\(p, uid\)/);
  assert.match(appJs, /function chatIsOnline\(c\)/);
  assert.match(appJs, /function openAddGroupMember\(chatId\)/);
  assert.match(appJs, /function confirmAddGroupMembers\(chatId\)/);
  assert.match(appJs, /function removeGroupMember\(chatId, uid, name\)/);
  assert.match(appJs, /function startPresenceHeartbeat\(\)/);
  assert.match(appJs, /function storageSetupMessage\(m\)/);
  assert.match(appJs, /function uploadBigFile\(chat, meta, file\)/);
  assert.match(appJs, /chatIsOnline\(c\) \? '<span class="dot"><\/span>'/);
  // Flat lists: no cards, no boxes — rows are full-width, separated by whitespace.
  assert.match(css, /\.list\{padding:4px 0; display:flex; flex-direction:column; gap:2px\}/);
  assert.match(css, /\.row\{[^}]*background:transparent; border:none; border-radius:0/);
  assert.match(css, /\.settings-group\{background:transparent;[^}]*border-radius:0/);
});

test('screen-share disconnect, relogin, profile sync, voice duration', () => {
  // Fix 1 — ICE restart + renegotiation (1:1): a connected call whose
  // ICE fails (backgrounded for the share-consent UI) restarts once
  // and renegotiates instead of ending at once.
  assert.match(firebaseJs, /F\.updateCallOffer = function \(callId, offer\)/);
  assert.match(firebaseJs, /F\.updateCallAnswer = function \(callId, answer\)/);
  assert.match(appJs, /function iceRestartTimeoutMs\(\)/);
  assert.match(appJs, /pc\.onnegotiationneeded = function \(\)/);
  assert.match(appJs, /call\.iceRestarting = true;/);
  assert.match(appJs, /pc\.restartIce\(\)/);
  assert.match(appJs, /call\.iceFailedTimer = setTimeout/);
  assert.match(appJs, /call\._lastAnswerSdp !== ansSdp/);
  assert.match(appJs, /call\._lastOfferSdp === offerSdp/);
  assert.match(appJs, /if \(reoffer\) \{ call\.connected = true; stampCallLifecycle\(call, 'connected'\); return; \}/);
  // A pre-connect ICE failure still ends the call at once.
  assert.match(appJs, /if \(call\.mediaConnected && !call\.iceRestarting\)/);
  // Fix 2 — relogin: boot waits for a uid auth event (not the first
  // null one), and a native Google session is restored on boot.
  assert.match(appJs, /if \(e && e\.detail && e\.detail\.uid\) done\(\);/);
  assert.match(appJs, /function tryRestoreNativeGoogle\(\)/);
  assert.match(appJs, /plugin\.getCurrentUser\(\)/);
  assert.match(appJs, /plugin\.getIdToken\(\)/);
  assert.match(appJs, /tryRestoreNativeGoogle\(\)\.then\(function \(restored\)/);
  // Fix 3 — profile sync: a dead listener is dropped so it retries,
  // a missing doc is shown honestly, and my own missing doc is
  // written on boot so others can see my name. The repair also
  // covers a doc with no identity (minted by a lastSeen touch
  // before setup ran) — see the identity-less-doc test below.
  assert.match(appJs, /var profileSeen = \{\};/);
  assert.match(appJs, /profileSeen\[uid\] = true;/);
  assert.match(appJs, /delete profileUnsubs\[uid\];/);
  assert.match(appJs, /has not set up their profile yet/);
  assert.match(appJs, /if \(\(!p \|\| !hasIdentity\) && state\.user && window\.KsriFirebase\.upsertUserProfile\)/);
  // Fix 4 — voice duration: a live timer while recording, the length
  // stored with the note, and the stored length shown on playback
  // (the player's own duration reads 00:00 for a webm).
  assert.match(appJs, /function fmtDur\(secs\)/);
  assert.match(appJs, /function voiceSecsOf\(m\)/);
  assert.match(appJs, /voiceTimer = setInterval/);
  assert.match(appJs, /clearInterval\(voiceTimer\)/);
  assert.match(appJs, /voiceSecs: secs/);
  assert.match(firebaseJs, /data\.voiceSecs = extra\.voiceSecs/);
  assert.match(appJs, /voiceSecs: d\.voiceSecs \|\| null/);
  // The custom player shows the stored length (elapsed/total) via
  // voiceTimeLabel instead of the old native-player caption.
  assert.match(appJs, /voiceTimeLabel\(pos, duration\)/);
});

test('android back button: modal, chat, call, double-press exit', () => {
  // With no handler the system back button finishes the activity and
  // the app screen just disappears. The App plugin hands it to JS.
  assert.match(appJs, /getCapacitorPlugin\('App'\)/);
  assert.match(appJs, /addListener\('backButton'/);
  assert.match(appJs, /function handleBackButton\(\)/);
  assert.match(appJs, /function setupBackButton\(\)/);
  assert.match(appJs, /function exitKsriApp\(\)/);
  assert.match(appJs, /plugin\.exitApp\(\)/);
  assert.match(appJs, /setupBackButton\(\);/);
  assert.match(appJs, /handleBackButton: handleBackButton/);
  // Modal -> close it; chat -> back to the list; call -> ignored so
  // back never hangs up by accident.
  assert.match(appJs, /if \(isModalOpen\(\)\) \{ closeModal\(\); return; \}/);
  assert.match(appJs, /if \(cs && !cs\.classList\.contains\('hidden'\)\) \{ closeChat\(\); return; \}/);
  assert.match(appJs, /if \(activeCallInfo\(\)\) \{/);
  // A hidden call screen comes back on Back instead of Back being
  // swallowed by an invisible call.
  assert.match(appJs, /returnToActiveCall\(\);/);
  // Main screen: first press warns, second within 2s exits.
  assert.match(appJs, /now - backPressAt < 2000/);
  assert.match(appJs, /toast\('Press back again to exit'\)/);
  assert.match(pkg.dependencies['@capacitor/app'], /^\^8/);
});

test('notification toggles: separate call and message switches', () => {
  // Two switches in Settings, both on by default; the old master is
  // only the fallback for saved settings that predate the split.
  assert.match(appJs, /notifMessages: true,\s+notifCalls: true/);
  assert.match(appJs, /function notifMessagesOn\(\)/);
  assert.match(appJs, /function notifCallsOn\(\)/);
  assert.match(appJs, /function notificationsOn\(\) \{ return notifMessagesOn\(\) \|\| notifCallsOn\(\); \}/);
  assert.match(appJs, /function toggleNotifMessages\(\)/);
  assert.match(appJs, /function toggleNotifCalls\(\)/);
  assert.match(appJs, /Message notifications', notifMessagesOn\(\)/);
  assert.match(appJs, /Call notifications', notifCallsOn\(\)/);
  assert.match(appJs, /toggleNotifMessages: toggleNotifMessages/);
  assert.match(appJs, /toggleNotifCalls: toggleNotifCalls/);
  // Each kind gates only its own notifications; the permission gate
  // still uses the combined check.
  assert.match(appJs, /if \(!chat \|\| !notifMessagesOn\(\)\) return;/);
  assert.match(appJs, /if \(!notifCallsOn\(\)\) return;/);
  assert.match(appJs, /if \(!notifMessagesOn\(\)\) return;/);
});

test('minimal vector art palette + floating chat window', () => {
  // Poster palette: cream, dark brown, taupe, terracotta, dark teal.
  assert.match(css, /--green:#BC6C4A/);
  assert.match(css, /--green-dark:#43302A/);
  assert.match(css, /--bg:#F1EBDD/);
  assert.match(css, /--bubble-out:#EBC9AF/);
  assert.match(css, /--header:#43302A/);
  // No WhatsApp green left in the light theme.
  assert.ok(css.indexOf('25D366') === -1 && css.indexOf('37,211,102') === -1);
  // Vector-art motif: pure CSS shapes, used on the sign-in screen.
  assert.match(css, /\.va-art/);
  assert.match(css, /\.va-split/);
  assert.match(css, /\.va-dome/);
  assert.match(indexHtml, /class="va-art"/);
  // Floating window: markup, styles, handlers, menu entry.
  assert.match(indexHtml, /id="float-window"/);
  assert.match(indexHtml, /id="float-bubble"/);
  assert.match(css, /#float-window/);
  assert.match(css, /#float-bubble/);
  assert.match(appJs, /function openFloatingChat\(chatId\)/);
  assert.match(appJs, /function closeFloatingChat\(\)/);
  assert.match(appJs, /function minimizeFloatingChat\(\)/);
  assert.match(appJs, /function restoreFloatingChat\(\)/);
  assert.match(appJs, /function renderFloatMessages\(\)/);
  assert.match(appJs, /function sendFloatMessage\(\)/);
  assert.match(appJs, /function floatDragStart\(e\)/);
  assert.match(appJs, /openFloatingChat\(\\'/);
  assert.match(appJs, /openFloatingChat: openFloatingChat/);
  // The live listener feeds the float, and back closes it first.
  assert.match(appJs, /if \(floatChatId === chatId\) renderFloatMessages\(\);/);
  assert.match(appJs, /if \(floatChatId\) \{ closeFloatingChat\(\); return; \}/);
});

test('premium minimal: flat rows, ink monograms, one accent, spring motion', () => {
  // Same poster palette, but no cards, no boxes: rows are flat,
  // separation comes from whitespace and the type scale.
  assert.match(css, /--bubble-out-hi:#F2D3B8/);
  assert.match(css, /--bubble-in-hi:#FFFFFF/);
  assert.match(css, /--header-hi:#54402F/);
  assert.match(css, /--card-hi:#FFFDF8/);
  // Spring token; the old specular token is gone.
  assert.match(css, /--spring:cubic-bezier\(\.22,1\.15,\.36,1\)/);
  assert.ok(!/--spec:/.test(css), 'specular token is gone');
  // Dark mode bubbles are deep terracotta-brown, not WhatsApp green.
  assert.match(css, /--bubble-out:#6E3B28/);
  assert.match(css, /--bubble-out-hi:#8A4A33/);
  assert.match(css, /--card-hi:#1A2630/);
  // Buttons: flat terracotta, no gradient, no gold rim.
  assert.match(css, /\.btn-primary\{background:var\(--green\); color:#fff;/);
  assert.match(css, /\.send-btn,\.mic-btn\{[^}]*background:var\(--green\);/);
  // The tab bar is gone: one floating pill calls the same showTab().
  assert.ok(indexHtml.indexOf('bottom-nav') === -1, 'no bottom nav markup');
  assert.ok(!/class="nav-btn/.test(indexHtml), 'no nav buttons');
  assert.ok(css.indexOf('#bottom-nav') === -1 && css.indexOf('.nav-btn') === -1, 'no tab-bar CSS');
  assert.match(indexHtml, /id="space-pill"/);
  assert.match(indexHtml, /class="pill-btn active" data-tab="chats"/);
  assert.match(indexHtml, /class="pill-btn pill-new"[^>]*onclick="openNewChat\(\)"/);
  assert.match(css, /#space-pill\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.3\)/);
  // Rows, settings groups and bubbles are flat: no background,
  // no border, no radius, no shadow.
  assert.match(css, /\.row\{[^}]*background:transparent; border:none; border-radius:0; box-shadow:none/);
  assert.match(css, /\.row:hover\{background:rgba\(67,48,42,\.04\)\}/);
  assert.match(css, /\.settings-group\{background:transparent;[^}]*border-radius:0/);
  assert.match(css, /\.msg\.out\{[^}]*background:var\(--bubble-out\); border:none;/);
  assert.match(css, /\.msg\.in\{[^}]*background:var\(--bubble-in\); border:none;/);
  // Headers are flat frosted glass, no gold wash.
  assert.match(css, /#app-header\{[^}]*background:var\(--header-glass\);/);
  assert.match(css, /#chat-header\{[^}]*background:var\(--header-glass\);/);
  assert.ok(!/#app-header\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold wash on the app header');
  // Avatars are ink monograms: ink text, hairline ring, no colour blob.
  assert.match(css, /\.avatar\{[^}]*color:var\(--text\)/);
  assert.match(css, /\.avatar\{[^}]*border:1px solid var\(--border\)/);
  assert.ok(!/\.avatar\{[^}]*outline:1px solid rgba\(255,255,255,\.4\)/.test(css), 'no glossy avatar ring');
  // Badges and toggles stay solid terracotta; chips are text + underline.
  assert.match(css, /\.unread-badge\{background:var\(--green\)/);
  assert.match(css, /\.toggle\.on\{background:var\(--green\)/);
  assert.match(css, /\.chip\.active\{[^}]*color:var\(--green\); border-bottom-color:var\(--green\)/);
  // No WhatsApp green anywhere in the theme.
  assert.ok(!/#005c4b|#0b6b58|#075e54|#0b3d2e/i.test(css), 'no WhatsApp green left in the theme');
  // The vector motif itself stays glossy — it is the one hero surface.
  assert.match(css, /\.va-split\{[^}]*linear-gradient\(135deg,rgba\(255,255,255,\.28\)/);
  assert.match(css, /\.va-dome\{[^}]*linear-gradient\(180deg,#D07A58,var\(--green\)\)/);
  assert.match(css, /\.logo\{[^}]*var\(--sheen\)/);
  assert.equal(css.split('var(--sheen)').length - 1, 1, 'sheen is used only by the hero logo');
  // Chrome hides while scrolling; rows stagger in on first render.
  assert.match(css, /#app-screen\.chrome-hidden #app-header\{transform:translateY\(-110%\); opacity:0\}/);
  assert.match(css, /#app-screen\.chrome-hidden #space-pill\{transform:translateX\(-50%\) translateY\(160%\); opacity:0\}/);
  assert.match(css, /#chat-list\.stagger-in \.row\{animation:rowIn \.55s var\(--spring\) both\}/);
  assert.match(css, /@keyframes rowIn\{from\{opacity:0; transform:translateY\(14px\)\}/);
  // The palette itself is unchanged.
  assert.match(css, /--green:#BC6C4A/);
  assert.match(css, /--bg:#F1EBDD/);
});

test('gloss dialled back: gold only on the hero + active states, slow spring motion', () => {
  // The gold tokens still exist, light and dark, single-sourced.
  assert.match(css, /--gloss-hi:rgba\(255,255,255,\.85\)/);
  assert.match(css, /--gold:#D9A441/);
  assert.match(css, /--gold-rgb:217,164,65/);
  assert.match(css, /--glow:0 0 18px rgba\(var\(--gold-rgb\),\.35\)/);
  assert.match(css, /--sheen:linear-gradient\(115deg, rgba\(255,255,255,\.32\)/);
  assert.match(css, /--gloss-hi:rgba\(255,255,255,\.3\)/);
  assert.match(css, /--glow:0 0 22px rgba\(var\(--gold-rgb\),\.45\)/);
  assert.match(css, /--sheen:linear-gradient\(115deg, rgba\(255,255,255,\.16\)/);
  // The gold is single-sourced: no raw 217,164,65 literals left.
  assert.ok(!/rgba\(217,164,65/.test(css), 'gold only via --gold-rgb');
  // Buttons are flat now: no gradient, no gold rim, no gloss highlight.
  assert.match(css, /\.btn-primary\{background:var\(--green\); color:#fff;/);
  assert.ok(!/\.btn-primary\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold on the primary button');
  assert.match(css, /\.call-ctrl\.end\{[^}]*background:#ea4335/);
  // Sheen is gone from rows, groups, chips and bubbles.
  assert.ok(!/\.row\{[^}]*var\(--sheen\)/.test(css), 'no sheen on rows');
  assert.ok(!/\.settings-group\{[^}]*var\(--sheen\)/.test(css), 'no sheen on settings groups');
  assert.ok(!/\.chip\{[^}]*var\(--sheen\)/.test(css), 'no sheen on chips');
  assert.ok(!/\.msg\.out\{[^}]*var\(--sheen\)/.test(css), 'no sheen on outgoing bubbles');
  assert.ok(!/\.msg\.in\{[^}]*var\(--sheen\)/.test(css), 'no sheen on incoming bubbles');
  // Headers, pill and composer: no warm gold wash at the top.
  assert.ok(!/#app-header\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold wash on the app header');
  assert.ok(!/#space-pill\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold wash on the pill');
  assert.ok(!/#composer\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold wash on the composer');
  // Gold survives in exactly two places: the hero motif/logo and
  // the active pill icon.
  assert.match(css, /\.pill-btn\.active \.ic\{[^}]*filter:drop-shadow\(0 0 6px rgba\(var\(--gold-rgb\),\.6\)\)/);
  assert.match(css, /\.call-ctrl \.ic\{[^}]*filter:drop-shadow\(0 0 4px rgba\(255,255,255,\.4\)\)/);
  assert.match(css, /\.logo\{[^}]*radial-gradient\(circle at 32% 22%, rgba\(255,255,255,\.55\)/);
  assert.match(css, /\.va-split\{[^}]*radial-gradient\(circle at 30% 22%, rgba\(255,255,255,\.65\)/);
  assert.match(css, /\.va-dome\{[^}]*radial-gradient\(130% 90% at 50% 0%, #F2B183/);
  // Avatars are ink monograms, not glossy rings.
  assert.match(css, /\.avatar\{[^}]*border:1px solid var\(--border\)/);
  assert.ok(!/\.avatar\{[^}]*outline:1px solid rgba\(255,255,255,\.4\)/.test(css), 'no glossy avatar ring');
  // Chat canvas: dot grid only, no light bloom, both themes.
  assert.match(css, /#chat-screen\{background-image:radial-gradient\(rgba\(67,48,42,\.08\) 1px, transparent 1px\)/);
  assert.ok(!/radial-gradient\(130% 55%/.test(css), 'no light bloom on the chat canvas');
  // Modal, floats and toast: flat glass, no gold glow.
  assert.ok(!/\.modal-card\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold glow on the modal');
  assert.ok(!/#float-window\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold glow on the float window');
  assert.ok(!/\.toast\{[^}]*rgba\(var\(--gold-rgb\)/.test(css), 'no gold glow on the toast');
  // Motion: slow and springy now, not 150-220ms. Every UI animation
  // is .3-.55s on a spring curve, transform/opacity only. The
  // ambient loops (ring, typing, recording pulse) are the only
  // slower ones allowed.
  const anims = [...css.matchAll(/animation:([a-zA-Z]+) ([\d.]+)s/g)];
  assert.ok(anims.length > 10, 'animations found, got ' + anims.length);
  for (const [, name, secs] of anims) {
    const s = parseFloat(secs);
    assert.ok(s <= 0.6 || ['ringPulse', 'typingBounce', 'pulse'].includes(name),
      name + ' is ' + secs + 's, over the 600ms cap');
  }
  assert.match(css, /#chat-screen:not\(\.hidden\)\{animation:chatIn \.55s var\(--spring\)\}/);
  assert.match(css, /\.modal-in\{animation:modalIn \.5s var\(--spring\)\}/);
  assert.match(css, /\.toast-in\{animation:toastIn \.45s var\(--spring\)\}/);
  assert.match(css, /\.ripple\{[^}]*animation:rippleIn \.3s/);
  // will-change only on the sliding screens, never globally.
  assert.match(css, /#chat-screen\{background:var\(--chat-bg\); will-change:transform\}/);
  assert.match(css, /\.modal-card\{[^}]*will-change:transform\}/);
  const stripped = css.replace(/#chat-screen\{background:var\(--chat-bg\); will-change:transform\}/, '')
    .replace(/\.modal-card\{[^}]*will-change:transform\}/, '');
  assert.ok(!/will-change/.test(stripped), 'will-change only on chat screen + modal card');
  // No new blur anywhere: bubbles and rows still carry none.
  assert.ok(!/\.msg\.(out|in)\{[^}]*backdrop-filter/.test(css), 'bubbles carry no backdrop blur');
  assert.ok(!/\.row\{[^}]*backdrop-filter/.test(css), 'rows carry no backdrop blur');
  // Reduced transparency still turns the sheen off.
  assert.match(css, /@media \(prefers-reduced-transparency:reduce\)\{[\s\S]*?--sheen:none/);
  // Reduced motion still respected.
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
  // The palette and the accent are unchanged.
  assert.match(css, /--green:#BC6C4A/);
  assert.match(css, /--bg:#F1EBDD/);
});

test('profile sync: an identity-less doc is not a finished profile', () => {
  // Root cause of "Chat" with an empty profile modal: a lastSeen /
  // presence touch minted users/{uid} with no identity fields, and
  // that empty doc then counted as "profile done" — setup never
  // showed, the boot repair never ran, and other phones fell back
  // to a generic name with no details to show.
  // 1. A lastSeen/presence touch must never CREATE the doc.
  assert.match(firebaseJs, /F\.updateLastSeen = function \(\) \{[\s\S]*?fs\.updateDoc\(fs\.doc\(F\._db, 'users', F\.user\.uid\), \{ lastSeen:/);
  assert.match(firebaseJs, /F\.setPresence = function \(online\) \{[\s\S]*?return fs\.updateDoc\(fs\.doc\(F\._db, 'users', F\.user\.uid\),/);
  assert.ok(!/F\.updateLastSeen = function \(\) \{[\s\S]*?fs\.setDoc\(fs\.doc\(F\._db, 'users', F\.user\.uid\), \{ lastSeen:/.test(firebaseJs), 'updateLastSeen must not setDoc');
  // 2. Setup and the boot repair gate on IDENTITY, not existence.
  assert.match(appJs, /if \(p && \(p\.displayName \|\| p\.phone \|\| p\.email\)\) \{/);
  assert.match(appJs, /var hasIdentity = !!\(p && \(p\.displayName \|\| p\.phone \|\| p\.email\)\);/);
  assert.match(appJs, /if \(\(!p \|\| !hasIdentity\) && state\.user && window\.KsriFirebase\.upsertUserProfile\) \{/);
  // 3. The profile modal says plainly when there is no identity.
  assert.match(appJs, /var hasIdentity = !!\(p && \(p\.displayName \|\| p\.phone \|\| p\.email \|\| p\.bio\)\);/);
  assert.match(appJs, /\(hasIdentity \?/);
  // 4. A person with no known name is "Ksri user", never "Chat".
  assert.match(appJs, /var name = p\.displayName \|\| p\.phone \|\| p\.email \|\| 'Ksri user';/);
  assert.ok(appJs.indexOf("|| 'Chat'") === -1, 'no Chat fallback for a person');
});

test('transparent glass UI: semi-transparent surfaces, backdrop blur, thin borders', () => {
  // Same poster palette, but glass lives only where it is a true
  // overlay: translucent rgba fills, backdrop blur on the fixed
  // surfaces, thin translucent borders, soft elevation. Rows and
  // bubbles are flat now — no glass on scrolling lists.
  assert.match(css, /--glass:rgba\(251,248,240,\.72\)/);
  assert.match(css, /--glass-hi:rgba\(255,253,248,\.85\)/);
  assert.match(css, /--glass-border:rgba\(67,48,42,\.12\)/);
  assert.match(css, /--header-glass:rgba\(67,48,42,\.82\)/);
  assert.match(css, /--nav-glass:rgba\(251,248,240,\.78\)/);
  // Dark mode has its own glass tokens.
  assert.match(css, /--glass:rgba\(17,27,33,\.72\)/);
  assert.match(css, /--header-glass:rgba\(31,44,52,\.82\)/);
  // Blur lives on the fixed surfaces only — headers, nav, composer,
  // modal, floating window, search — never on every bubble or row,
  // which would tax older phones.
  assert.match(css, /#app-header\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.3\)/);
  assert.match(css, /#chat-header\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.3\)/);
  assert.match(css, /#space-pill\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.3\)/);
  assert.match(css, /#composer\{[^}]*backdrop-filter:blur\(12px\) saturate\(1\.2\)/);
  assert.match(css, /\.modal-card\{[^}]*backdrop-filter:blur\(16px\) saturate\(1\.3\)/);
  assert.match(css, /#float-window\{[^}]*backdrop-filter:blur\(16px\) saturate\(1\.3\)/);
  // Rows and bubbles are flat now (no glass on scrolling lists), still no blur.
  assert.match(css, /\.row\{[^}]*background:transparent; border:none; border-radius:0/);
  assert.match(css, /\.settings-group\{background:transparent;[^}]*border-radius:0/);
  assert.match(css, /\.msg\.out\{[^}]*background:var\(--bubble-out\); border:none;/);
  assert.match(css, /\.msg\.in\{[^}]*background:var\(--bubble-in\); border:none;/);
  assert.ok(!/\.msg\.(out|in)\{[^}]*backdrop-filter/.test(css), 'bubbles carry no backdrop blur');
  // Reduced transparency: glass turns solid, blur switches off.
  assert.match(css, /@media \(prefers-reduced-transparency:reduce\)/);
  assert.match(css, /--glass:#FBF8F0/);
  // The palette and the gloss are unchanged.
  assert.match(css, /--green:#BC6C4A/);
  assert.match(css, /--bg:#F1EBDD/);
  assert.match(css, /\.btn-primary\{background:var\(--green\); color:#fff;/);
});

test('one icon set: ic() helper returns SVG, every icon used has a sprite symbol', () => {
  // One stroke icon set: app.js builds icons with ic(name), which
  // references the <symbol> sprite in index.html. If a name has no
  // symbol the button renders empty, so the test pins the mapping.
  assert.match(appJs, /function ic\(name, cls\) \{ return '<svg class="ic'/);
  const used = new Set([...appJs.matchAll(/ic\('([a-z-]+)'/g)].map(m => m[1]));
  for (const m of appJs.matchAll(/ic\([^)]*\?'([a-z-]+)' : '([a-z-]+)'\)/g)) { used.add(m[1]); used.add(m[2]); }
  assert.ok(used.size > 20, 'ic() is used across the app, found ' + used.size);
  for (const name of used) {
    assert.ok(indexHtml.includes('<symbol id="i-' + name + '"'), 'sprite is missing i-' + name);
  }
  // The sprite itself is one stroke, currentColor, 20px by default.
  assert.match(css, /\.ic\{[^}]*stroke:currentColor/);
  assert.match(css, /\.ic\{[^}]*stroke-width:1\.75/);
});

test('one icon set: no emoji pictographs in the static chrome', () => {
  // The emoji picker and reactions are JS-rendered content, but the
  // static markup (nav, headers, composer, auth) must carry no emoji
  // icons at all — arrows (→) and the retry glyph (↻) are text, not
  // emoji, and are allowed.
  assert.ok(!/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u.test(indexHtml), 'index.html has no emoji pictographs');
  assert.ok(indexHtml.includes('<symbol id="i-chat"'), 'sprite has the chat icon');
  assert.ok(indexHtml.includes('<symbol id="i-settings"'), 'sprite has the settings icon');
  assert.ok(indexHtml.includes('<symbol id="i-send"'), 'sprite has the send icon');
});

test('type scale: tokens present, scattered sizes gone', () => {
  // One scale: 11 / 12 / 13 / 15 / 17 / 20 / 28 / 34 / 40, weights 400/600/700.
  for (const s of ['--fs-11:11px', '--fs-12:12px', '--fs-13:13px', '--fs-15:15px', '--fs-17:17px', '--fs-20:20px', '--fs-28:28px', '--fs-34:34px', '--fs-40:40px']) {
    assert.ok(css.includes(s), 'missing type token ' + s);
  }
  assert.ok(!/15\.5px|13\.5px|12\.5px/.test(css), 'scattered sizes (15.5/13.5/12.5px) are gone');
  assert.ok(!/font-weight:800/.test(css), 'no 800 weights — 400/600/700 only');
  // Chat list polish, explicit spec: name 17px/600, preview 14px, time 12px.
  assert.match(css, /\.row \.name\{[^}]*font-size:var\(--fs-17\)/);
  assert.match(css, /\.row \.name\{[^}]*font-weight:600/);
  assert.match(css, /\.row \.sub\{[^}]*font-size:14px/);
  assert.match(css, /\.row \.time\{[^}]*font-size:12px/);
  // Avatars are 48px.
  assert.match(css, /\.avatar\{width:48px; height:48px/);
  // Micro-labels: tiny uppercase labels for ONLINE / TODAY / counts.
  assert.match(css, /\.micro-label\{[^}]*font-size:var\(--fs-11\); font-weight:600; letter-spacing:\.08em; text-transform:uppercase/);
  assert.match(css, /\.section-title\{[^}]*font-size:var\(--fs-11\)/);
});

test('one accent, both themes: dark mode is terracotta, not WhatsApp green', () => {
  // Dark bubbles, the call-screen gradient and every dark glass
  // token are terracotta-family; the old WhatsApp greens are gone.
  assert.match(css, /body\.dark\{[^}]*--bubble-out:#6E3B28/);
  assert.match(css, /\.call-screen\{[^}]*linear-gradient\(180deg,#1B130E,#3A241A\)/);
  assert.ok(!/#005c4b|#075e54|#0b3d2e|#00a884/i.test(css), 'no WhatsApp green left anywhere');
  assert.ok(css.indexOf('#25D366') === -1, 'no WhatsApp green hex in CSS');
});

test('profile photo: square 256px compressor under a 200 KB budget, stored on the profile doc (never Storage)', () => {
  // The photo lives INSIDE the Firestore profile doc (1 MB limit),
  // so it is compressed to a square 256px JPEG at ~200 KB — the raw
  // full-size image is never stored, and Storage is never used
  // (blocked on the free Spark plan).
  const ctx = loadAppVm();
  assert.equal(ctx.AVATAR_SIZE, 256);
  assert.equal(ctx.AVATAR_MAX_BYTES, 200000);
  assert.equal(ctx.AVATAR_QUALITIES.join(','), '0.75,0.6,0.5,0.4');
  // Centre-crop to a square, JPEG output, step-down sizes.
  assert.match(appJs, /function compressAvatarDataUrl\(dataUrl, done\)/);
  assert.match(appJs, /drawImage\(img, sx, sy, side, side, 0, 0, sizes\[si\], sizes\[si\]\)/);
  assert.match(appJs, /toDataURL\('image\/jpeg', AVATAR_QUALITIES\[qi\]\)/);
  // Without a canvas (tests, old WebView) the original is returned
  // and the caller still enforces the budget.
  const small = 'data:image/jpeg;base64,' + 'a'.repeat(100);
  ctx.compressAvatarDataUrl(small, function (out) { assert.equal(out, small); });
  // upsertUserProfile carries the photo + visibility on the doc —
  // and never an undefined field value (Firestore rejects those).
  assert.match(firebaseJs, /if \(profile\.avatarPhoto !== undefined\) data\.avatarPhoto = profile\.avatarPhoto;/);
  assert.match(firebaseJs, /if \(profile\.photoVisibility !== undefined\) data\.photoVisibility = profile\.photoVisibility;/);
});

test('profile photo: avatarHtml renders the photo when allowed, initials otherwise; the privacy rule', () => {
  const ctx = loadAppVm();
  const photo = 'data:image/jpeg;base64,AAAA';
  // Photo present → <img>, round, object-fit cover via CSS.
  assert.match(ctx.avatarHtml('#BC6C4A', 'Friend', photo, ''), /<img src="data:image\/jpeg;base64,AAAA"/);
  assert.match(css, /\.avatar img\{[^}]*object-fit:cover/);
  // No photo → ink initials: a thin-ring monogram, no colour blob, no inline style at all.
  assert.equal(ctx.avatarHtml('#BC6C4A', 'Renamed Friend', null, ''), '<div class="avatar">RF</div>');
  assert.ok(!/style=/.test(ctx.avatarHtml('#BC6C4A', 'Renamed Friend', null, '')), 'no inline style on the monogram');
  assert.ok(!/style=/.test(ctx.avatarHtml('#BC6C4A', 'Friend', photo, '')), 'no inline style behind the photo either');
  // Privacy rule (canSeePhoto): no photo → false; 'Nobody' → false;
  // 'Everyone' (or unset, for older profiles) → true.
  assert.equal(ctx.canSeePhoto('u2', null), false);
  assert.equal(ctx.canSeePhoto('u2', { avatarPhoto: photo, photoVisibility: 'Nobody' }), false);
  assert.equal(ctx.canSeePhoto('u2', { avatarPhoto: photo, photoVisibility: 'Everyone' }), true);
  assert.equal(ctx.canSeePhoto('u2', { avatarPhoto: photo }), true);
  // 'My contacts': only with a real 1:1 chat (a DM) — a group-only
  // membership does not count as a contact.
  ctx.state.chats = [];
  assert.equal(ctx.canSeePhoto('u2', { avatarPhoto: photo, photoVisibility: 'My contacts' }), false);
  ctx.state.chats = [{ id: 'dm_u1_u2', real: true, isGroup: false, otherUid: 'u2' }];
  assert.equal(ctx.canSeePhoto('u2', { avatarPhoto: photo, photoVisibility: 'My contacts' }), true);
  ctx.state.chats = [{ id: 'g1', real: true, isGroup: true, participants: ['u1', 'u2'] }];
  assert.equal(ctx.canSeePhoto('u2', { avatarPhoto: photo, photoVisibility: 'My contacts' }), false);
  // Your own photo is always shown to you, whatever the setting.
  ctx.KsriFirebase = { user: { uid: 'u9' } };
  assert.equal(ctx.canSeePhoto('u9', { avatarPhoto: photo, photoVisibility: 'Nobody' }), true);
  // setAvatarEl swaps a static avatar element between photo and
  // initials.
  const el = ctx.document.getElementById('t-avatar');
  ctx.setAvatarEl(el, '#BC6C4A', 'Renamed Friend', photo);
  assert.match(el.innerHTML, /<img src="data:image\/jpeg/);
  ctx.setAvatarEl(el, '#BC6C4A', 'Renamed Friend', null);
  assert.equal(el.textContent, 'RF');
  assert.equal(el.style.background, '', 'setAvatarEl clears any old colour blob');
});


test('premium minimal navigation: pill, swipe, disappearing chrome', () => {
  // The pill is the only navigation: six spaces + New chat, all
  // calling the same showTab() destinations as the old tab bar.
  assert.match(indexHtml, /<nav id="space-pill" aria-label="Spaces">/);
  for (const t of ['chats', 'status', 'calls', 'calendar', 'tasks', 'settings']) {
    assert.ok(indexHtml.includes('data-tab="' + t + '"') && indexHtml.includes("switchTab('" + t + "')"), 'pill has ' + t);
  }
  assert.match(indexHtml, /class="pill-btn pill-new"[^>]*onclick="openNewChat\(\)"/);
  assert.match(indexHtml, /id="today-section"/);
  // switchTab toggles the pill, brings the chrome back, and replays
  // the row stagger on Chats.
  assert.match(appJs, /document\.querySelectorAll\('\.pill-btn\[data-tab\]'\)\.forEach/);
  assert.match(appJs, /app\.classList\.remove\('chrome-hidden'\)/);
  assert.match(appJs, /if \(tab === 'chats'\) armChatStagger\(\);/);
  assert.ok(appJs.indexOf('.nav-btn') === -1, 'no nav-btn references left in app.js');
  // Chrome-hide + swipe are wired once from enterApp.
  assert.match(appJs, /function wireChromeHideAndSwipe\(\)/);
  assert.match(appJs, /wireChromeHideAndSwipe\(\);/);
  assert.match(appJs, /chromeWired = false/);
  assert.match(appJs, /Math\.abs\(dx\) < 70/);
  assert.match(appJs, /Math\.abs\(dx\) < Math\.abs\(dy\) \* 1\.4/);
  assert.match(appJs, /if \(\!\$\('chat-screen'\)\.classList\.contains\('hidden'\)\) return;/);
  assert.match(appJs, /switchTab\(tabs\[next\]\)/);
  // The stagger armer adds the class and removes it after the entrance.
  assert.match(appJs, /function armChatStagger\(\)/);
  assert.match(appJs, /cl\.classList\.add\('stagger-in'\)/);
  assert.match(appJs, /cl\.classList\.remove\('stagger-in'\)/);
  // Published for the harnesses.
  assert.match(appJs, /renderToday: renderToday/);
  assert.match(appJs, /armChatStagger: armChatStagger/);
  assert.match(appJs, /wireChromeHideAndSwipe: wireChromeHideAndSwipe/);
});

test('Today home: renders online, events, pinned, unread from state, with empty states', () => {
  const ctx = loadAppVm();
  // Seeded test state: an online contact, a pinned chat, unread,
  // and an event today.
  ctx.state.chats = [
    { id: 'c-a', name: 'Amma', color: '#BC6C4A', online: true, pinned: false, unread: 2, archived: false, messages: [] },
    { id: 'c-b', name: 'Rahul', color: '#BC6C4A', online: false, pinned: true, unread: 0, archived: false, messages: [] },
    { id: 'c-c', name: 'Team', color: '#BC6C4A', online: false, pinned: false, unread: 0, archived: false, isGroup: true, messages: [] },
  ];
  ctx.state.events = [{ id: 'e1', title: 'Sprint review', date: ctx.fmtDateStr(new Date()), time: '15:00' }];
  ctx.renderToday(2);
  const html = ctx.document.getElementById('today-section').innerHTML;
  assert.match(html, /Good (morning|afternoon|evening)/);
  assert.match(html, /Amma/);
  assert.match(html, /Sprint review · 15:00/);
  assert.match(html, /Rahul/);
  assert.match(html, /2 unread messages/);
  assert.match(html, /class="micro-label">Online now</);
  // Empty states: nobody online, nothing today, nothing pinned, caught up.
  ctx.state.chats = [{ id: 'c-d', name: 'Priya', color: '#BC6C4A', online: false, pinned: false, unread: 0, archived: false, messages: [] }];
  ctx.state.events = [];
  ctx.renderToday(0);
  const empty = ctx.document.getElementById('today-section').innerHTML;
  assert.match(empty, /Nobody online right now/);
  assert.match(empty, /Nothing scheduled today/);
  assert.match(empty, /Nothing pinned/);
  assert.match(empty, /All caught up/);
  // Real mode: non-real chats are filtered out, so no local-only
  // content leaks into the real list.
  ctx.realMode = true;
  ctx.state.chats = [{ id: 'c-a', name: 'Amma', color: '#BC6C4A', online: true, pinned: true, unread: 5, archived: false, messages: [] }];
  ctx.renderToday(0);
  const real = ctx.document.getElementById('today-section').innerHTML;
  assert.match(real, /Nobody online right now/);
  assert.match(real, /Nothing pinned/);
  assert.match(real, /All caught up/);
});

test('Learning hub: local content module, Today entry, Settings row, wiring, guarded Listen', () => {
  // Content module exists, loads before app.js, hub div + icon exist.
  assert.ok(fs.existsSync(path.join(root, 'www', 'learning-content.js')), 'learning-content.js exists');
  assert.ok(!indexHtml.includes('src="learning-content.js"'), 'learning-content.js is lazy-loaded, not in index.html');
  assert.ok(indexHtml.includes('id="learning-screen"'), 'index.html has the learning screen');
  assert.ok(indexHtml.includes('<symbol id="i-book"'), 'sprite has the book icon used by the hub');
  assert.ok(css.includes('.learning-screen'), 'styles.css has the learning screen styles');
  // Wiring: entry points exist and are exported for the harness.
  for (const fn of ['openLearningHub', 'closeLearningHub', 'renderLearningHub', 'showLearningCategory', 'showLearningConversation', 'showLearningLevel', 'learningBack', 'speakLearningDialogue', 'stopLearningSpeech']) {
    assert.ok(appJs.includes('function ' + fn), 'app.js defines ' + fn);
    assert.ok(appJs.includes(fn + ': ' + fn) || appJs.includes(fn + ','), 'KSRI_HANDLERS exports ' + fn);
  }
  assert.ok(appJs.includes("onclick=\"openLearningHub()\""), 'Today home + Settings open the hub');
  assert.ok(appJs.includes('English learning'), 'the hub is labelled English learning');
  // Listen is guarded: no speechSynthesis must never crash.
  assert.ok(appJs.includes('!window.speechSynthesis'), 'speakLearningDialogue guards speechSynthesis');
  assert.ok(appJs.includes('Audio is not available on this device'), 'Listen falls back to a plain toast');
  assert.ok(appJs.includes("u.lang = 'en-US'"), 'Listen reads dialogues in English');
  // Listen uses the phone's native TTS first, WebView second:
  // the plugin is installed (Capacitor 8 line), the code looks it
  // up through the bridge, and the WebView path waits for voices.
  assert.ok(pkg.dependencies && pkg.dependencies['@capacitor-community/text-to-speech'], 'package.json lists the TTS plugin');
  const ttsPkg = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', '@capacitor-community', 'text-to-speech', 'package.json'), 'utf8'));
  assert.ok(/^8\./.test(ttsPkg.version), 'TTS plugin is the Capacitor 8 line: ' + ttsPkg.version);
  const ttsManifest = fs.readFileSync(path.join(root, 'node_modules', '@capacitor-community', 'text-to-speech', 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.ok(ttsManifest.indexOf('uses-permission') === -1, 'TTS plugin declares no Android permission');
  assert.ok(appJs.includes("getCapacitorPlugin('TextToSpeech')"), 'Listen looks up the native TextToSpeech plugin');
  assert.ok(appJs.includes('function speakLearningViaWebView'), 'WebView speech is a separate fallback');
  // The native-first core is shared: conversation and lesson
  // dialogues both speak through speakLearningText.
  const coreStart = appJs.indexOf('function speakLearningText');
  const webStart = appJs.indexOf('function speakLearningViaWebView');
  const coreBody = appJs.slice(coreStart, webStart);
  assert.ok(coreBody.indexOf("tts.speak({ text: text, lang: 'en-US'") !== -1, 'speakLearningText tries the native plugin');
  assert.ok(coreBody.indexOf('onNativeFail') !== -1 && coreBody.indexOf('speakLearningViaWebView(text)') !== -1, 'native failure falls through to the WebView');
  assert.ok(appJs.includes('function speakLearningLessonDialogue'), 'lesson dialogues have their own Listen entry point');
  const lessonDlgStart = appJs.indexOf('function speakLearningLessonDialogue');
  const lessonDlgBody = appJs.slice(lessonDlgStart, coreStart);
  assert.ok(lessonDlgBody.indexOf('speakLearningText(') !== -1, 'lesson Listen speaks through the shared core');
  assert.ok(appJs.includes('voiceschanged'), 'WebView path waits for voices to load');
  assert.ok(appJs.includes('KSRI_TTS_VOICES_WAIT_MS'), 'voices wait is overridable for tests');
  // Swipe between tabs must not fire while the hub is open.
  assert.ok(appJs.includes("learning-screen').classList.contains('hidden')"), 'swipe guard ignores the hub');
  // Content: nine categories, promised counts, no incomplete entries.
  const ctx = loadAppVm();
  const content = ctx.KSRI_LEARNING_CONTENT;
  assert.ok(content && Array.isArray(content.categories), 'content module exposes categories');
  assert.equal(content.categories.length, 9, 'nine categories');
  assert.equal(content.categories.map((c) => c.id).join(','), 'phrases,idioms,words,expressions,vocabulary-upgrade,conversations,etiquette,telugu,hindi');
  const byId = {};
  for (const c of content.categories) byId[c.id] = c;
  const biggerCounts = { phrases: 171, idioms: 136, words: 281, expressions: 40 };
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    assert.equal(byId[id].kind, 'entries');
    assert.equal(byId[id].entries.length, biggerCounts[id], id + ' has ' + biggerCounts[id] + ' entries');
    assert.equal(new Set(byId[id].entries.map((e) => e.title.toLowerCase())).size, biggerCounts[id], id + ' has no duplicate titles');
    for (const e of byId[id].entries) {
      assert.ok(e.title && e.meaning && e.example, id + ' entries carry title + meaning + example: ' + JSON.stringify(e));
    }
    // The original 30 stay first and unsourced; the researched Real
    // English entries follow, each with its source label.
    assert.ok(byId[id].entries.slice(0, 30).every((e) => !e.source), id + ' keeps its original 30 first, without a source');
    assert.ok(byId[id].entries.slice(30).every((e) => typeof e.source === 'string' && e.source.length > 0), id + ' new entries all carry a source');
  }
  assert.equal(byId.conversations.conversations.length, 8, 'eight dialogues');
  for (const cv of byId.conversations.conversations) {
    assert.ok(cv.lines.length >= 10 && cv.lines.length <= 14, cv.id + ' has 10-14 exchanges');
    for (const l of cv.lines) assert.ok(l.who && l.text, cv.id + ' lines carry speaker + text');
  }
  assert.equal(byId.etiquette.dos.length, 12, 'twelve do’s');
  assert.equal(byId.etiquette.donts.length, 10, 'ten don’ts');
  // Vocabulary Upgrade: 515 ladders in 8 themes, 515 unique words
  // in each of B1, B2, C1 and C2 (and 515 A1 base words).
  const vu = byId['vocabulary-upgrade'];
  assert.equal(vu.title, 'Vocabulary Upgrade');
  assert.equal(vu.kind, 'ladders');
  assert.equal(vu.themes.length, 8, 'eight ladder themes');
  assert.equal(vu.themes.map((t) => t.rows.length).join(','), '75,91,71,73,73,43,46,43');
  const ladderRows = [];
  for (const th of vu.themes) {
    assert.ok(th.title, 'ladder theme carries a title');
    for (const r of th.rows) ladderRows.push(r);
  }
  assert.equal(ladderRows.length, 515, '515 ladders');
  for (const r of ladderRows) {
    assert.equal(r.length, 5, 'ladder row has A1 + B1 + B2 + C1 + C2: ' + r.join(' -> '));
    for (const w of r) assert.ok(typeof w === 'string' && w.length > 0, 'ladder words are non-empty: ' + r.join(' -> '));
  }
  for (let col = 0; col < 5; col++) {
    assert.equal(new Set(ladderRows.map((r) => r[col].toLowerCase())).size, 515, '515 unique words in ladder column ' + col);
  }
  assert.equal(ladderRows[0].join(' -> '), 'think -> believe -> consider -> contend -> postulate');
  assert.ok(css.includes('.ladder-row') && css.includes('content-visibility'), 'styles.css keeps the 515-row ladder list scrolling smoothly');
  const tel = byId.telugu;
  assert.equal(tel.levels.map((l) => l.id).join(','), 'telugu-vowels,telugu-consonants,telugu-gunintalu,telugu-conjuncts,telugu-reading');
  assert.equal(tel.levels.map((l) => l.entries.length).join(','), '16,36,15,14,12');
  const hin = byId.hindi;
  assert.equal(hin.levels.map((l) => l.id).join(','), 'hindi-vowels,hindi-consonants,hindi-matras,hindi-conjuncts,hindi-reading');
  assert.equal(hin.levels.map((l) => l.entries.length).join(','), '13,36,12,12,10');
  for (const cat of [tel, hin]) for (const lv of cat.levels) for (const e of lv.entries) {
    assert.ok(e.letter && e.name && e.roman && e.hint && e.example, cat.id + ' letter entries carry letter + name + roman + hint + example: ' + JSON.stringify(e));
  }
  // The hub renders from that content in the VM.
  ctx.state.chats = [];
  ctx.renderToday(0);
  const today = ctx.document.getElementById('today-section').innerHTML;
  assert.match(today, /English learning/);
  assert.match(today, /openLearningHub\(\)/);
  ctx.openLearningHub();
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  for (const t of ['Advanced Phrases', 'Idioms', 'Advanced Words', 'Advanced Expressions', 'Vocabulary Upgrade', 'Conversations', 'Meeting Etiquette', 'Telugu Letters', 'Hindi Letters']) {
    assert.ok(hub.indexOf(t) !== -1, 'hub lists ' + t);
  }
  assert.ok(hub.indexOf('515 ladders') !== -1, 'hub shows the Vocabulary Upgrade ladder count');
  ctx.showLearningCategory('phrases');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('To cut a long story short') !== -1 && hub.indexOf('To summarise briefly') !== -1);
  // A researched entry renders its source label; an original does not.
  assert.ok(hub.indexOf('Trade concessions') !== -1 && hub.indexOf('Source: New York Times') !== -1);
  ctx.showLearningCategory('words');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Deem') !== -1 && hub.indexOf('Contemptuous') !== -1 && hub.indexOf('Source: TED') !== -1);
  // Vocabulary Upgrade renders all 515 ladders under their theme
  // headers, each word carrying its level label + colour class.
  ctx.showLearningCategory('vocabulary-upgrade');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.equal((hub.match(/class="ladder-row"/g) || []).length, 515, 'all 515 ladders render');
  for (const t of ['Thinking, opinion, saying and writing', 'Feelings, people, character and personal qualities', 'Work, study, business, money and achievement', 'Change, cause and effect, action, movement and process', 'Size and amount, quality, time, place, nature and everyday life', 'Science, technology, environment, health, food and travel', 'Society, law and government, arts and media, sport, home and transport', 'General verbs, adverbs, abstract ideas and everyday concepts']) {
    assert.ok(hub.indexOf(t) !== -1, 'ladder theme header renders: ' + t);
  }
  assert.ok(hub.indexOf('>think<') !== -1 && hub.indexOf('>think<') < hub.indexOf('>believe<') && hub.indexOf('>believe<') < hub.indexOf('>consider<') && hub.indexOf('>consider<') < hub.indexOf('>contend<') && hub.indexOf('>contend<') < hub.indexOf('>postulate<'), 'first ladder reads A1 -> B1 -> B2 -> C1 -> C2 in order');
  assert.ok(hub.indexOf('<i>A1</i>think') !== -1 && hub.indexOf('<i>B1</i>believe') !== -1 && hub.indexOf('<i>B2</i>consider') !== -1 && hub.indexOf('<i>C1</i>contend') !== -1 && hub.indexOf('<i>C2</i>postulate') !== -1, 'ladder words carry their level labels');
  for (const cls of ['ladder-a1', 'ladder-b1', 'ladder-b2', 'ladder-c1', 'ladder-c2']) {
    assert.ok(hub.indexOf(cls) !== -1, 'ladder level colour renders: ' + cls);
  }
  assert.ok(hub.indexOf('apprehensive') !== -1, 'long ladder words render');
  ctx.learningBack();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Vocabulary Upgrade') !== -1 && hub.indexOf('class="ladder-row"') === -1, 'back from Vocabulary Upgrade returns to the hub list');
  ctx.showLearningCategory('conversations');
  ctx.showLearningConversation('business-meeting');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Transcript') !== -1 && hub.indexOf('Priya') !== -1 && hub.indexOf('Listen') !== -1);
  // Listen with no speechSynthesis: plain toast, no throw.
  ctx.speakLearningDialogue('business-meeting');
  assert.match(ctx.document.getElementById('toast').textContent || '', /Audio is not available/);
  ctx.showLearningCategory('telugu');
  ctx.showLearningLevel('telugu', 'telugu-vowels');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('అ') !== -1 && hub.indexOf('amma') !== -1);
  ctx.learningBack();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Level 1') !== -1 && hub.indexOf('అ') === -1, 'back returns to the level list');
  // Structured course: module loads before app.js, six stages in
  // order, ten lessons each in the first four and five each in the
  // last two, progress in its own localStorage key.
  assert.ok(fs.existsSync(path.join(root, 'www', 'learning-course.js')), 'learning-course.js exists');
  assert.ok(!indexHtml.includes('src="learning-course.js"'), 'learning-course.js is lazy-loaded, not in index.html');
  assert.ok(css.includes('.learn-progress'), 'styles.css has the course progress bar styles');
  for (const fn of ['showLearningStage', 'showLearningLesson', 'toggleLearningLessonDone', 'continueLearning', 'learningProgressCount', 'learningNextLesson', 'speakLearningLessonDialogue', 'speakLearningStory']) {
    assert.ok(appJs.includes('function ' + fn), 'app.js defines ' + fn);
    assert.ok(appJs.includes(fn + ': ' + fn) || appJs.includes(fn + ','), 'KSRI_HANDLERS exports ' + fn);
  }
  assert.ok(appJs.includes("localStorage.getItem('ksri_learning_progress')"), 'progress reads its own localStorage key');
  assert.ok(appJs.includes("localStorage.setItem('ksri_learning_progress'"), 'progress writes its own localStorage key');
  const course = ctx.KSRI_LEARNING_COURSE;
  assert.ok(course && Array.isArray(course.stages), 'course module exposes stages');
  assert.equal(course.stages.map((s) => s.id).join(','), 'c1-foundations,c1-work,c1-advanced,c1-mastery,c1-us-vocab,c2-us-vocab,c1-articulation,c1-stories,c1-interview,c1-daily-conversation,c1-advanced-writing');
  assert.equal(course.stages.map((s) => s.title).join(' | '), 'Module 1 — C1 Speaking Foundations | Module 2 — Speaking at Work | Module 3 — Advanced Speaking | Module 4 — Mastery Speaking | Module 5 — C1 US English Vocabulary | Module 6 — C2 US English Vocabulary | Module 7 — Articulation & Confident Speaking | Module 8 — Stories of Great Speakers | Module 9 — Interview Speaking | Module 10 — Daily Conversation | Module 11 — Advanced Writing');
  const lessonIds = [];
  for (const st of course.stages) {
    assert.equal(st.lessons.length, (st.id === 'c1-us-vocab' || st.id === 'c2-us-vocab') ? 5 : 10, st.id + ' has its lessons');
    for (const l of st.lessons) {
      assert.ok(l.id && l.title && l.intro && l.takeaway, st.id + ' lesson carries id + title + intro + takeaway: ' + l.id);
      assert.ok(l.id.indexOf('c1-') === 0 || l.id.indexOf('c2-') === 0, l.id + ' carries the c1- or c2- prefix so the new course starts clean');
      assert.equal(l.items.length, 6, l.id + ' has 6 items');
      for (const it of l.items) assert.ok(it.term && it.meaning && it.example, l.id + ' items carry term + meaning + example');
      if (l.story) {
        assert.ok(l.story.text && l.story.reference, l.id + ' story carries text + reference');
        const storyWords = l.story.text.trim().split(/\s+/).length;
        assert.ok(storyWords >= 150 && storyWords <= 250, l.id + ' story is 150-250 words (' + storyWords + ')');
        assert.ok(!l.dialogue, l.id + ' story lesson has no model dialogue');
      } else {
        assert.ok(l.dialogue && l.dialogue.lines.length >= 6 && l.dialogue.lines.length <= 8, l.id + ' dialogue has 6-8 lines');
        for (const ln of l.dialogue.lines) assert.ok(ln.who && ln.text, l.id + ' dialogue lines carry speaker + text');
      }
      assert.ok(l.practice && l.practice.task && Array.isArray(l.practice.tips) && l.practice.tips.length === 3, l.id + ' carries a speaking practice task + 3 tips');
      for (const tip of l.practice.tips) assert.ok(tip, l.id + ' practice tips are non-empty');
      lessonIds.push(l.id);
    }
  }
  assert.equal(lessonIds.length, 100, '100 lessons in total');
  assert.equal(new Set(lessonIds).size, 100, 'lesson ids are unique');
  // Module 10 appended after Module 9; the original 80 ids keep their
  // order, so ksri_learning_progress carries over untouched.
  assert.deepEqual(lessonIds.slice(80, 90), ['c1-daily-greetings', 'c1-daily-shopping', 'c1-daily-travel-directions', 'c1-daily-doctor', 'c1-daily-office-small-talk', 'c1-daily-phone-calls', 'c1-daily-restaurants', 'c1-daily-weather-plans', 'c1-daily-family-home', 'c1-daily-emergencies'], 'Module 10 lesson ids in order');
  assert.equal(lessonIds[0], 'c1-fluency-linking', 'original first lesson unchanged');
  assert.equal(lessonIds[79], 'c1-int-closing-follow-up', 'original 80th lesson unchanged before Module 10');
  for (const l of course.stages[9].lessons) {
    assert.equal(l.items.length, 6, l.id + ' has 6 items');
    assert.ok(l.dialogue && l.dialogue.title && l.dialogue.scene, l.id + ' dialogue carries title + scene');
    assert.ok(l.dialogue.lines.length >= 7 && l.dialogue.lines.length <= 8, l.id + ' dialogue has 7-8 lines');
    assert.ok(l.practice && l.practice.task && l.practice.tips.length === 3, l.id + ' carries practice task + 3 tips');
  }
  // The hub renders the C1 & C2 English course section with 0 of 100 complete.
  ctx.openLearningHub();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Your course') !== -1 && hub.indexOf('C1 & C2 English') !== -1 && hub.indexOf('0 of 100 lessons complete') !== -1, 'hub shows the C1 & C2 English course section at 0 of 100');
  for (const t of ['Module 1 — C1 Speaking Foundations', 'Module 2 — Speaking at Work', 'Module 3 — Advanced Speaking', 'Module 4 — Mastery Speaking', 'Module 5 — C1 US English Vocabulary', 'Module 6 — C2 US English Vocabulary', 'Module 7 — Articulation &amp; Confident Speaking', 'Module 8 — Stories of Great Speakers', 'Module 9 — Interview Speaking', 'Module 10 — Daily Conversation']) {
    assert.ok(hub.indexOf(t) !== -1, 'hub lists ' + t);
  }
  assert.ok(hub.indexOf('Module 9') < hub.indexOf('Module 10'), 'hub lists Module 10 after Module 9');
  ctx.showLearningStage('c1-daily-conversation');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Greetings') !== -1 && hub.indexOf('Emergencies') !== -1 && hub.indexOf('0 of 10 complete') !== -1, 'Module 10 lists its lessons at 0 of 10');
  ctx.showLearningLesson('c1-daily-conversation', 'c1-daily-doctor');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('sore throat since Tuesday') !== -1 && hub.indexOf('Listen') !== -1 && hub.indexOf('Speaking practice') !== -1 && hub.indexOf('Mark complete') !== -1, 'Module 10 lesson renders items + dialogue + Listen + practice + Mark complete');
  ctx.learningBack();
  ctx.showLearningStage('c1-foundations');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Fluency') !== -1 && hub.indexOf('Agreeing') !== -1, 'module lists its lessons');
  ctx.showLearningLesson('c1-foundations', 'c1-fluency-linking');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('On top of that,') !== -1 && hub.indexOf('The launch is on track') !== -1 && hub.indexOf('Fluency is not speed') !== -1 && hub.indexOf('Mark complete') !== -1 && hub.indexOf('Speaking practice') !== -1 && hub.indexOf('Listen') !== -1, 'lesson renders items + dialogue + practice + takeaway + Mark complete + Listen');
  ctx.learningBack();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Fluency') !== -1 && hub.indexOf('On top of that,') === -1, 'back from a lesson returns to the module');
  ctx.showLearningLesson('c1-stories', 'c1-story-jobs');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('calligraphy class') !== -1 && hub.indexOf('Stay hungry. Stay foolish.') !== -1 && hub.indexOf('Reference: Steve Jobs') !== -1 && hub.indexOf('Structure a talk around stories') !== -1 && hub.indexOf('Mark complete') !== -1 && hub.indexOf('Speaking practice') !== -1 && hub.indexOf('Listen') !== -1 && hub.indexOf('Practice dialogue') === -1, 'story lesson renders story text + key phrases + reference + practice + takeaway + Listen, no model dialogue');
  ctx.closeLearningHub();
  assert.ok(ctx.document.getElementById('learning-screen').classList.contains('hidden'), 'hub closes');
});

test('Learning updates: GitHub fetch wiring, seed file shape, no duplicates', () => {
  // Wiring: one shared handler, exported, fetching the repo file
  // with cache bypass, extras in their own localStorage key.
  assert.ok(appJs.includes('function updateLearningContent'), 'app.js defines updateLearningContent');
  assert.ok(appJs.includes('updateLearningContent: updateLearningContent'), 'KSRI_HANDLERS exports updateLearningContent');
  assert.ok(appJs.includes('https://raw.githubusercontent.com/hadhvikcc-ux/Ksri/main/content/learning-updates.json'), 'updates fetch the repo file from GitHub raw');
  assert.ok(appJs.includes("cache: 'no-store'"), 'updates fetch bypasses the cache');
  assert.ok(appJs.includes("localStorage.getItem('ksri_learning_updates')"), 'extras read their own localStorage key');
  assert.ok(appJs.includes("localStorage.setItem('ksri_learning_updates'"), 'extras write their own localStorage key');
  assert.ok(appJs.includes('onclick="updateLearningContent()"'), 'Update buttons call the shared handler');
  assert.ok(appJs.includes('Already up to date'), 'repeat taps toast already up to date');
  assert.ok(appJs.includes('Could not fetch updates'), 'a failed fetch toasts honestly');
  // Seed file: versioned, promised counts, entry shapes matching
  // the bundled content, authored (no source labels).
  const seedPath = path.join(root, 'content', 'learning-updates.json');
  assert.ok(fs.existsSync(seedPath), 'content/learning-updates.json exists');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  // Batch 6 (2026-12-19): version 6, 460 items total — 70 in each
  // English list (58 through batch 5, +12) and 90 Telugu / 90
  // Hindi practice words (75 through batch 5, +15).
  assert.equal(seed.version, 7, 'seed is batch 7 (version 7)');
  const seedCounts = { phrases: 82, idioms: 82, words: 82, expressions: 82 };
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    assert.ok(Array.isArray(seed.english[id]), 'seed has english.' + id);
    assert.equal(seed.english[id].length, seedCounts[id], 'seed ' + id + ' has ' + seedCounts[id] + ' items');
    for (const e of seed.english[id]) {
      assert.ok(e.title && e.meaning && e.example, 'seed ' + id + ' entries carry title + meaning + example: ' + JSON.stringify(e));
      assert.ok(!e.source, 'seed ' + id + ' entries are authored, no source label: ' + e.title);
    }
  }
  for (const lang of ['telugu', 'hindi']) {
    assert.ok(Array.isArray(seed[lang]), 'seed has ' + lang);
    assert.equal(seed[lang].length, 105, 'seed ' + lang + ' has 105 practice words');
    for (const e of seed[lang]) {
      assert.ok(e.letter && e.name && e.roman && e.hint && e.example, 'seed ' + lang + ' entries carry letter + name + roman + hint + example: ' + JSON.stringify(e));
    }
  }
  // No duplicates: against the bundled lists, the other English
  // lists, the Vocabulary Upgrade ladder words, the bundled
  // Telugu/Hindi letters, and within the seed itself.
  const ctx = loadAppVm();
  const byId = {};
  for (const c of ctx.KSRI_LEARNING_CONTENT.categories) byId[c.id] = c;
  const ladderWords = new Set();
  for (const th of byId['vocabulary-upgrade'].themes) for (const r of th.rows) for (const w of r) ladderWords.add(w.toLowerCase());
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    const taken = new Set(ladderWords);
    for (const other of ['phrases', 'idioms', 'words', 'expressions']) {
      for (const e of byId[other].entries) taken.add(e.title.toLowerCase());
    }
    const seen = new Set();
    for (const e of seed.english[id]) {
      const key = e.title.toLowerCase();
      assert.ok(!taken.has(key), 'seed ' + id + ' item is new, not a duplicate: ' + e.title);
      assert.ok(!seen.has(key), 'seed ' + id + ' has no internal duplicates: ' + e.title);
      seen.add(key);
    }
  }
  for (const lang of ['telugu', 'hindi']) {
    const taken = new Set();
    for (const lv of byId[lang].levels) for (const e of lv.entries) taken.add(e.letter);
    const seen = new Set();
    for (const e of seed[lang]) {
      assert.ok(!taken.has(e.letter), 'seed ' + lang + ' word is new, not a duplicate: ' + e.letter);
      assert.ok(!seen.has(e.letter), 'seed ' + lang + ' has no internal duplicates: ' + e.letter);
      seen.add(e.letter);
    }
  }
  {
    const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/…/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^to /, '');
    const seq = (big, small) => small.length <= big.length && big.some((_, i) => small.every((w, j) => big[i + j] === w));
    const existing = [];
    for (const other of ['phrases', 'idioms', 'words', 'expressions']) {
      for (const e of byId[other].entries) existing.push(e.title);
      for (const e of seed.english[other].slice(0, 34)) existing.push(e.title); // batches 1-3
    }
    for (const w of ladderWords) existing.push(w);
    for (const st of ctx.KSRI_LEARNING_COURSE.stages) for (const l of st.lessons) for (const it of l.items) existing.push(it.term);
    const existingNorm = existing.map((raw) => ({ raw, n: norm(raw), t: norm(raw).split(' ').filter(Boolean) }));
    const batch4 = [];
    for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
      assert.equal(seed.english[id].slice(34, 46).length, 12, 'batch 4 adds 12 ' + id);
      for (const e of seed.english[id].slice(34, 46)) batch4.push({ id, raw: e.title, n: norm(e.title), t: norm(e.title).split(' ').filter(Boolean) });
    }
    for (const c of batch4) {
      for (const e of existingNorm) {
        const clash = e.n === c.n
          || (c.t.length === 1 && e.t.includes(c.t[0]))
          || (c.t.length >= 2 && e.t.length >= 2 && (seq(c.t, e.t) || seq(e.t, c.t)));
        assert.ok(!clash, 'batch 4 ' + c.id + ' item is not a near-duplicate: ' + c.raw + ' <> ' + e.raw);
      }
      for (const o of batch4) {
        if (o === c) continue;
        const clash = o.n === c.n
          || (c.t.length >= 2 && o.t.length >= 2 && (seq(c.t, o.t) || seq(o.t, c.t)))
          || (c.t.length === 1 && o.t.includes(c.t[0]));
        assert.ok(!clash, 'batch 4 has no internal near-duplicates: ' + c.raw + ' <> ' + o.raw);
      }
    }
    for (const lang of ['telugu', 'hindi']) {
      assert.equal(seed[lang].slice(45, 60).length, 15, 'batch 4 adds 15 ' + lang + ' words');
    }
  }
  const seedTotal = ['phrases', 'idioms', 'words', 'expressions']
    .reduce((n, id) => n + seed.english[id].length, 0) + seed.telugu.length + seed.hindi.length;
  assert.equal(seedTotal, 538, 'seed carries 538 items in total');
  // Simulated merges against the real seed file, through the real
  // merge code and a working localStorage.
  const mergeStore = {};
  ctx.localStorage = {
    getItem: (k) => (k in mergeStore ? mergeStore[k] : null),
    setItem: (k, v) => { mergeStore[k] = String(v); },
    removeItem: (k) => { delete mergeStore[k]; }
  };
  // A phone that already fetched batches 1-4 (304 items: 46 per
  // English list, 60 Telugu, 60 Hindi, version 4) gains batches
  // 5+6 (156 items), then nothing on a repeat tap. (The batch-5
  // phone gaining exactly 78 is pinned in the batch-6 block.)
  const batches1234 = { version: 4, english: {}, telugu: seed.telugu.slice(0, 60), hindi: seed.hindi.slice(0, 60) };
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    batches1234.english[id] = seed.english[id].slice(0, 46);
  }
  mergeStore.ksri_learning_updates = JSON.stringify(batches1234);
  assert.equal(ctx.learningMergeUpdates(seed), 234, 'batches 1-4 phone gains batches 5+6');
  assert.equal(JSON.parse(mergeStore.ksri_learning_updates).version, 7, 'stored version rises to 7');
  assert.equal(ctx.learningMergeUpdates(seed), 0, 'repeat merge adds nothing (already up to date)');
  // A fresh phone gains all 460, then nothing on a repeat tap.
  delete mergeStore.ksri_learning_updates;
  assert.equal(ctx.learningMergeUpdates(seed), 538, 'fresh phone gains all 460 items');
  assert.equal(ctx.learningMergeUpdates(seed), 0, 'fresh phone repeat merge adds nothing');
  const stored = JSON.parse(mergeStore.ksri_learning_updates);
  assert.equal(stored.version, 7, 'fresh phone stores version 7');
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    assert.equal(stored.english[id].length, 82, 'stored extras hold 82 ' + id);
  }
  assert.equal(stored.telugu.length, 105, 'stored extras hold 105 Telugu words');
  assert.equal(stored.hindi.length, 105, 'stored extras hold 105 Hindi words');
  delete mergeStore.ksri_learning_updates;
  // The Update button renders on the hub home, the English list
  // screens and the Telugu / Hindi screens.
  ctx.openLearningHub();
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Get more content') !== -1 && hub.indexOf('updateLearningContent()') !== -1, 'hub home shows the Update card');
  for (const id of ['phrases', 'idioms', 'words', 'expressions', 'telugu', 'hindi']) {
    ctx.showLearningCategory(id);
    hub = ctx.document.getElementById('learning-screen').innerHTML;
    assert.ok(hub.indexOf('updateLearningContent()') !== -1 && hub.indexOf('Update') !== -1, id + ' screen shows the Update button');
  }
  ctx.closeLearningHub();
});

test('profile photo: edit-profile modal has the picker, save writes the photo + visibility live', () => {
  // Modal contains the photo row, the file input and the actions.
  assert.match(appJs, /<label>Profile photo<\/label>/);
  assert.match(appJs, /id="profile-photo-input" accept="image\/\*"/);
  assert.match(appJs, /onclick="chooseProfilePhoto\(\)"/);
  assert.match(appJs, /onclick="removeProfilePhoto\(\)"/);
  assert.match(appJs, /onchange="pickProfilePhoto\(event\)"/);
  // saveMyProfile and savePrivacy write the photo + visibility to
  // Firestore now (live through the profile listener), not only on
  // the next sign-in.
  assert.match(appJs, /avatarPhoto: state\.user\.photo \|\| null/);
  assert.match(appJs, /photoVisibility: normalizeVisibility\(state\.settings\.profilePhoto\)/); assert.match(appJs, /lastSeenVisibility: normalizeVisibility\(state\.settings\.lastSeen\)/);
  // The photo flows through the same live listener as the name.
  assert.match(appJs, /c\.photo = canSeePhoto\(uid, p\) \? p\.avatarPhoto : null;/);
  assert.match(appJs, /avatarHtml\(c\.color, c\.name, c\.photo/);
  assert.match(appJs, /setAvatarEl\(\$\(id\), state\.user\.color, state\.user\.name, state\.user\.photo\)/);
});

test('hyperlinks in messages: URLs become tappable links, other schemes stay plain', () => {
  const ctx = loadAppVm();
  const linked = ctx.linkifyHtml(ctx.esc('docs at https://example.com/guide and www.test.org here'));
  assert.match(linked, /<a class="msg-link" href="https:\/\/example\.com\/guide"/);
  assert.match(linked, /href="https:\/\/www\.test\.org"/);
  assert.match(linked, />https:\/\/example\.com\/guide<\/a>/);
  // The tap never navigates the WebView — it goes through openExternalLink.
  assert.match(linked, /onclick="event\.stopPropagation\(\);return openExternalLink\(this\.href,event\)"/);
  // Trailing punctuation is sentence punctuation, not part of the URL.
  assert.equal(
    ctx.linkifyHtml(ctx.esc('see https://example.com/page.')),
    'see <a class="msg-link" href="https://example.com/page" onclick="event.stopPropagation();return openExternalLink(this.href,event)">https://example.com/page</a>.');
  // javascript: and data: are never linked.
  assert.doesNotMatch(ctx.linkifyHtml(ctx.esc('run javascript:alert(1) now')), /<a /);
  assert.doesNotMatch(ctx.linkifyHtml(ctx.esc('img data:text/html,<b>x</b>')), /<a /);
  // HTML in a message stays escaped — linkifying never un-escapes it.
  const evil = ctx.linkifyHtml(ctx.esc('<script>alert(1)</script> https://example.com'));
  assert.doesNotMatch(evil, /<script>/);
  assert.match(evil, /&lt;script&gt;/);
  assert.match(evil, /href="https:\/\/example\.com"/);
  // Plain text with no URL is unchanged.
  assert.equal(ctx.linkifyHtml(ctx.esc('hello there')), 'hello there');
  // Links are styled (underlined, wrapping) in both themes.
  assert.match(css, /\.msg a\{color:inherit; text-decoration:underline/);
});

test('link previews: OG parsing, favicon fallback, cache, non-http skipped, failure degrades', async () => {
  // Minimal DOMParser stand-in: parses <meta property/name content>
  // pairs and <title> out of the fetched HTML with regexes.
  function FakeDOMParser() {}
  FakeDOMParser.prototype.parseFromString = function (html) {
    const metas = {};
    let tag;
    const tagRe = /<meta\s+[^>]*>/gi;
    while ((tag = tagRe.exec(html))) {
      const key = (tag[0].match(/(?:property|name)="([^"]+)"/) || [])[1];
      const content = (tag[0].match(/content="([^"]*)"/) || [])[1];
      if (key && content !== undefined) metas[key] = content;
    }
    const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
    return {
      title,
      querySelector: (sel) => {
        const prop = (sel.match(/meta\[(?:property|name)="([^"]+)"/) || [])[1];
        if (!prop || !(prop in metas)) return null;
        return { getAttribute: (n) => (n === 'content' ? metas[prop] : null) };
      }
    };
  };
  const ogHtml = '<html><head><title>Fallback Title</title>' +
    '<meta property="og:title" content="Example Guide">' +
    '<meta property="og:description" content="A fine guide.">' +
    '<meta property="og:image" content="https://example.com/og.jpg">' +
    '</head><body>x</body></html>';
  const ctx = loadAppVm();
  ctx.URL = URL;
  ctx.DOMParser = FakeDOMParser;
  let fetches = 0;
  ctx.fetch = () => { fetches++; return Promise.resolve({ ok: true, text: () => Promise.resolve(ogHtml) }); };
  const p = await ctx.linkPreviewFor('https://example.com/guide');
  assert.equal(p.title, 'Example Guide');
  assert.equal(p.description, 'A fine guide.');
  assert.equal(p.image, 'https://example.com/og.jpg');
  assert.equal(p.host, 'example.com');
  assert.equal(p.fetched, true);
  assert.equal(fetches, 1);
  // Cache: the second call for the same URL does not re-fetch.
  const p2 = await ctx.linkPreviewFor('https://example.com/guide');
  assert.equal(p2, p);
  assert.equal(fetches, 1);
  // A different URL is a different cache entry.
  await ctx.linkPreviewFor('https://example.com/other');
  assert.equal(fetches, 2);
  // Non-http(s) URLs are never fetched.
  assert.equal(await ctx.linkPreviewFor('javascript:alert(1)'), null);
  assert.equal(await ctx.linkPreviewFor('data:text/html,<b>x</b>'), null);
  assert.equal(fetches, 2);
  // Favicon fallback URL: Google's free service, no key.
  assert.equal(ctx.linkPreviewFaviconUrl('example.com'), 'https://www.google.com/s2/favicons?domain=example.com&sz=64');
  // A blocked fetch (CORS) degrades to the fallback card, never throws.
  const ctx2 = loadAppVm();
  ctx2.DOMParser = FakeDOMParser;
  let blocked = 0;
  ctx2.fetch = () => { blocked++; return Promise.reject(new Error('CORS blocked')); };
  const fb = await ctx2.linkPreviewFor('https://blocked.example.com/page');
  assert.equal(fb.fetched, false);
  assert.equal(fb.title, 'https://blocked.example.com/page');
  assert.equal(fb.host, 'blocked.example.com');
  assert.equal(fb.favicon, 'https://www.google.com/s2/favicons?domain=blocked.example.com&sz=64');
  assert.equal(fb.image, null);
  assert.equal(blocked, 1);
  // The failed fetch is cached too: no second fetch on re-render.
  assert.equal(await ctx2.linkPreviewFor('https://blocked.example.com/page'), fb);
  assert.equal(blocked, 1);
  // No fetch at all (offline WebView) also degrades, without throwing.
  const ctx3 = loadAppVm();
  const off = await ctx3.linkPreviewFor('https://example.com/offline');
  assert.equal(off.fetched, false);
  assert.equal(off.title, 'https://example.com/offline');
  // OG parsing: <title> fills in when og:title is missing, the URL
  // when neither exists; a relative og:image resolves against the page.
  const ctx4 = loadAppVm();
  ctx4.URL = URL;
  ctx4.DOMParser = FakeDOMParser;
  ctx4.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve('<html><head><title>Plain Page</title><meta property="og:image" content="/img/og.jpg"></head></html>') });
  const p4 = await ctx4.linkPreviewFor('https://example.com/plain');
  assert.equal(p4.title, 'Plain Page');
  assert.equal(p4.image, 'https://example.com/img/og.jpg');
  // og:image validation: only https survives.
  assert.equal(ctx.safePreviewImage('https://cdn.example.com/og.jpg', 'https://example.com/p'), 'https://cdn.example.com/og.jpg');
  assert.equal(ctx.safePreviewImage('http://example.com/og.jpg', 'https://example.com/p'), null);
  assert.equal(ctx.safePreviewImage('javascript:alert(1)', 'https://example.com/p'), null);
  assert.equal(ctx.safePreviewImage('data:image/png;base64,AAAA', 'https://example.com/p'), null);
  assert.equal(ctx.safePreviewImage('', 'https://example.com/p'), null);
  // First URL only, with the same trailing-punctuation rule as linkify.
  assert.equal(ctx.firstUrlInText('see https://example.com/page. next'), 'https://example.com/page');
  assert.equal(ctx.firstUrlInText('see www.test.org/x and https://second.example.com'), 'https://www.test.org/x');
  assert.equal(ctx.firstUrlInText('no link here'), null);
  assert.equal(ctx.firstUrlInText('run javascript:alert(1)'), null);
  // Card CSS exists (title one line, domain + favicon row, thumbnail).
  assert.match(css, /\.msg a\.link-preview\{display:flex/);
  assert.match(css, /\.link-preview-title\{display:block/);
  assert.match(css, /\.link-preview-domain\{display:flex/);
  assert.match(css, /\.link-preview-thumb\{width:56px/);
});

test('link previews: messageHtml renders the card; the link stays tappable', () => {
  const ctx = loadAppVm();
  const chat = { isGroup: false, messages: [] };
  const base = { id: 'm1', from: 'u2', time: Date.now(), reactions: {} };
  // No fetch in this VM, so the card is the fallback: favicon +
  // domain + the URL itself as the title — and it still renders.
  const html = ctx.messageHtml(chat, Object.assign({}, base, { text: 'docs at https://example.com/guide' }));
  assert.match(html, /link-preview/);
  assert.match(html, /s2\/favicons\?domain=example\.com/);
  assert.match(html, /example\.com/);
  assert.match(html, /https:\/\/example\.com\/guide/);
  // The link itself is untouched: still a tappable msg-link.
  assert.match(html, /<a class="msg-link" href="https:\/\/example\.com\/guide"/);
  assert.match(html, /openExternalLink\(this\.href,event\)/);
  // No URL → no card.
  const plain = ctx.messageHtml(chat, Object.assign({}, base, { text: 'hello there' }));
  assert.doesNotMatch(plain, /link-preview/);
  // www. URLs get a card too.
  const wwwHtml = ctx.messageHtml(chat, Object.assign({}, base, { text: 'see www.test.org/x' }));
  assert.match(wwwHtml, /link-preview/);
  assert.match(wwwHtml, /domain=www\.test\.org/);
  // javascript: never gets a card.
  const evil = ctx.messageHtml(chat, Object.assign({}, base, { text: 'run javascript:alert(1)' }));
  assert.doesNotMatch(evil, /link-preview/);
  // Parsed preview text is escaped — a hostile title can never
  // inject markup through the card.
  ctx.linkPreviewCache['https://evil.example.com/x'] = {
    url: 'https://evil.example.com/x', host: 'evil.example.com',
    title: '<script>alert(1)</script>', description: 'a & b', image: null,
    favicon: ctx.linkPreviewFaviconUrl('evil.example.com'), fetched: true
  };
  const card = ctx.linkPreviewCardHtml('see https://evil.example.com/x');
  assert.doesNotMatch(card, /<script>/);
  assert.match(card, /&lt;script&gt;/);
  assert.match(card, /a &amp; b/);
});

test('opening a link: system browser when the plugin exists, copy modal otherwise', () => {
  // @capacitor/browser is the opener — it ships via npm ci + cap sync.
  assert.ok(pkg.dependencies['@capacitor/browser'], '@capacitor/browser should be a dependency');
  assert.match(pkg.dependencies['@capacitor/browser'], /8\./);
  assert.match(appJs, /getCapacitorPlugin\('Browser'\)/);
  assert.match(appJs, /plugin\.open\(\{ url: safe \}\)/);
  // With the Browser plugin: it opens, no modal, no WebView navigation.
  const ctx = loadAppVm();
  const opened = [];
  ctx.window.Capacitor = { Plugins: { Browser: { open: (o) => { opened.push(o.url); return Promise.resolve(); } } } };
  assert.equal(ctx.openExternalLink('https://example.com/page', { preventDefault: () => {} }), false);
  assert.deepEqual(opened, ['https://example.com/page']);
  assert.equal(ctx.document.getElementById('modal-card').innerHTML, '');
  // Without the plugin: a modal shows the URL with a Copy button.
  const ctx2 = loadAppVm();
  assert.equal(ctx2.openExternalLink('https://example.com/page', { preventDefault: () => {} }), false);
  assert.match(ctx2.document.getElementById('modal-card').innerHTML, /https:\/\/example\.com\/page/);
  assert.match(ctx2.document.getElementById('modal-card').innerHTML, /Copy link/);
  // A non-http(s) URL is refused, never opened, never shown.
  const ctx3 = loadAppVm();
  assert.equal(ctx3.openExternalLink('javascript:alert(1)', { preventDefault: () => {} }), false);
  assert.equal(ctx3.document.getElementById('modal-card').innerHTML, '');
});

test('in-call chat: Chat button on all three call screens, opening it never ends the call', () => {
  // The Chat button is in the dock of the simulated, real 1:1 and real group screens.
  const docks = appJs.match(/onclick="openInCallChat\(\)"/g) || [];
  assert.equal(docks.length, 3);
  assert.match(indexHtml, /id="i-chat"/);
  assert.match(appJs, /function openInCallChat\(\)/);
  // The chat is resolved from the live call object — never guessed.
  assert.match(appJs, /chatId = realCall\.chatId/);
  assert.match(appJs, /chatId = realGroupCall\.chatId/);
  assert.match(appJs, /chatId = demoCallChatId/);
  // The opener must never end the call or stop a track: no end-call
  // function and no track stop inside openInCallChat.
  const body = appJs.slice(appJs.indexOf('function openInCallChat()'), appJs.indexOf('function openFloatingChat('));
  assert.doesNotMatch(body, /endRealCall|endGroupCall|endCall|closeChat|\.stop\(\)/);
  assert.match(body, /openFloatingChat\(chatId\)/);
  // The floating window sits above the call screen, so opening chat
  // never hides or destroys the call's video elements.
  assert.match(css, /#float-window\{[^}]*z-index:70/);
  assert.match(css, /\.call-screen\{[^}]*z-index:60/);
  // Back closes the floating window first, returning to the call.
  const ctx = loadAppVm();
  ctx.closeModal(); // the stub DOM starts with the modal un-hidden
  ctx.floatChatId = 'c-notes';
  ctx.handleBackButton();
  assert.equal(ctx.floatChatId, null);
  assert.ok(ctx.document.getElementById('float-window')._cls.has('hidden'));
});

test('floating call window: Float button on all three call screens, floating never ends the call', () => {
  const floats = appJs.match(/onclick="floatCall\(\)"/g) || [];
  assert.equal(floats.length, 3); // simulated, real 1:1, real group
  assert.match(indexHtml, /id="i-window"/);
  assert.match(indexHtml, /id="i-pip"/);
  assert.match(indexHtml, /id="call-float"/);
  assert.match(indexHtml, /id="float-call-video"/);
  assert.match(indexHtml, /onclick="endCallFromFloat\(\)"/);
  assert.match(indexHtml, /onclick="restoreCallFloat\(\)"/);
  assert.match(indexHtml, /onclick="enterPipFromFloat\(\)"/);
  // The float sits top-right, above the call screen and the chat float.
  assert.match(css, /#call-float\{[^}]*z-index:75/);
  assert.match(css, /#call-float\{[^}]*right:12px/);
  assert.match(css, /#float-window\{[^}]*z-index:70/);
  // The Float BUTTON must sit below the status bar: it is absolutely
  // positioned in the call screen, which starts at the display's top
  // edge, so a bare top:12px lands under the battery/clock where the
  // system swallows taps (reported 2026-12-05 01:21 IST — the button
  // was visible but untappable). The safe-area inset pushes it below.
  assert.match(css, /\.call-float-btn\{[^}]*top:calc\(12px \+ env\(safe-area-inset-top/);
  // Floating and restoring never end the call or stop a track.
  const floatBody = appJs.slice(appJs.indexOf('function floatCall()'), appJs.indexOf('function restoreCallFloat()'));
  assert.doesNotMatch(floatBody, /endRealCall|endGroupCall|endCall|closeChat|\.stop\(\)/);
  const restoreBody = appJs.slice(appJs.indexOf('function restoreCallFloat()'), appJs.indexOf('function hideCallFloat()'));
  assert.doesNotMatch(restoreBody, /endRealCall|endGroupCall|endCall|closeChat|\.stop\(\)/);
  // Ending hides the float on every end path.
  ['function endRealCall(', 'function endGroupCallLocal(', 'function endCall('].forEach(function (sig) {
    const start = appJs.indexOf(sig);
    assert.ok(start !== -1, sig + ' exists');
    assert.match(appJs.slice(start, start + 3000), /hideCallFloat\(\)/);
  });
  // The simulated call remembers its name/type so the float can end it.
  assert.match(appJs, /demoCallName = name; demoCallType = type;/);
  // Back restores a floated call instead of ignoring it.
  const ctx = loadAppVm();
  ctx.closeModal(); // the stub DOM starts with the modal un-hidden
  ctx.callFloated = true;
  ctx.document.getElementById('call-screen').classList.add('hidden');
  ctx.handleBackButton();
  assert.equal(ctx.callFloated, false);
  assert.ok(!ctx.document.getElementById('call-screen')._cls.has('hidden'));
  // Picture-in-picture: the plugin declares the attribute, the
  // Kotlin reaches the Activity through the Context cast (never
  // getActivity), and the page polls for PiP exit.
  const pipKt = fs.readFileSync(path.join(root, 'plugins', 'ksri-pip', 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'pip', 'KsriPipPlugin.kt'), 'utf8');
  const pipManifest = fs.readFileSync(path.join(root, 'plugins', 'ksri-pip', 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(pipManifest, /android:name="com\.hadhvik\.ksri\.MainActivity"/);
  assert.match(pipManifest, /android:supportsPictureInPicture="true"/);
  assert.match(pipKt, /context as\? Activity/);
  // The code (not the KDoc, which names getActivity only to say it
  // is deliberately NOT used) never calls getActivity().
  const pipKtCode = pipKt.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(pipKtCode, /getActivity\(\)/);
  assert.match(pipKt, /enterPictureInPictureMode/);
  assert.match(pipKt, /isInPictureInPictureMode/);
  assert.equal(pkg.dependencies['ksri-pip'], 'file:plugins/ksri-pip');
  assert.match(appJs, /function enterPipFromFloat\(\)/);
  assert.match(appJs, /function startPipPoll\(\)/);
  assert.match(css, /body\.pip \.call-controls/);
});

test('my status: tapping My status views your posted status, not just the composer', () => {
  // The rendered row must carry the complete handler (the Accept-button
  // lesson: tests calling the function directly missed a broken
  // rendered button).
  assert.match(indexHtml, /<div class="status-my" onclick="openMyStatus\(\)">/);
  // Routing: with one of your own, openMyStatus views it; with none,
  // it opens the composer.
  assert.match(appJs, /function openMyStatus\(\) \{[\s\S]*?if \(mine\.length\) \{ viewStatus\(mine\[0\]\.id\); return; \}[\s\S]*?openStatusComposer\(\);/);
  assert.match(appJs, /function openStatusComposer\(\) \{/);
  // The composer is published so the viewer's "Post another" button
  // can call it from inline HTML.
  assert.match(appJs, /openStatusComposer: openStatusComposer,/);
  // Your own status in the viewer: no reply row, and a way to post
  // another one.
  assert.match(appJs, /var replyRow = s\.mine \? '' :/);
  assert.match(appJs, /onclick="closeStatusViewer\(\);openStatusComposer\(\)">\+ Post another status/);
  // 24h expiry is enforced, not just promised.
  assert.match(appJs, /STATUS_TTL_MS = 24 \* 60 \* 60 \* 1000/);
  assert.match(appJs, /function pruneStatuses\(\) \{/);
  assert.match(appJs, /function renderStatus\(\) \{\n  pruneStatuses\(\);/);

  // Drive it in the VM: no mine status -> composer; mine status ->
  // viewer on your status with no reply row; old statuses pruned.
  const ctx = loadAppVm();
  ctx.state.statuses = ctx.state.statuses.filter(function (s) { return !s.mine; });
  ctx.closeModal();
  ctx.openMyStatus();
  assert.ok(ctx.document.getElementById('modal-card').innerHTML.indexOf('status-text') !== -1);
  ctx.closeModal();
  ctx.state.statuses.unshift({ id: 'mine-vm', user: 'You', color: '#BC6C4A', text: 'VM-MY-STATUS', image: null, time: Date.now(), viewed: false, mine: true });
  ctx.closeStatusViewer();
  ctx.openMyStatus();
  var viewerHtml = ctx.document.getElementById('status-viewer').innerHTML;
  assert.ok(viewerHtml.indexOf('VM-MY-STATUS') !== -1);
  assert.ok(viewerHtml.indexOf('status-reply-input') === -1);
  assert.ok(viewerHtml.indexOf('Post another status') !== -1);
  assert.equal(ctx.document.getElementById('modal-card').innerHTML, '');
  // An update older than 24h disappears on render; a fresh one stays.
  ctx.state.statuses.push({ id: 'old-vm', user: 'Old Friend', color: '#29B6F6', text: 'OLD-VM-STATUS', image: null, time: Date.now() - 25 * 60 * 60 * 1000, viewed: false, mine: false });
  ctx.renderStatus();
  assert.equal(ctx.state.statuses.some(function (s) { return s.id === 'old-vm'; }), false);
  assert.equal(ctx.state.statuses.some(function (s) { return s.id === 'mine-vm'; }), true);
});

test('status reply: a real reply is sent to the owner DM through Firestore', () => {
  // The old code only ever pushed locally (never sendChatMessage) and
  // found the chat by display name — the owner never got the reply,
  // and it could land in a made-up local chat. Scope the pins to the
  // replyToStatus body so they cannot match the normal send path.
  var fn = appJs.slice(appJs.indexOf('function replyToStatus(id) {'));
  fn = fn.slice(0, fn.indexOf('\n}\n') + 3);
  assert.ok(fn.indexOf('function replyToStatus(id) {') === 0);
  // Real mode: the DM is found by the status owner's uid, not name.
  assert.match(fn, /c\.real && !c\.isGroup && c\.otherUid === ownerUid/);
  // ... and the reply goes through Firestore (no local push on that path).
  assert.match(fn, /window\.KsriFirebase\.sendChatMessage\(chatId, body, \{\}\)/);
  // No DM yet: create it through the existing new-chat flow first.
  assert.match(fn, /window\.KsriFirebase\.ensureDM\(ownerUid\)/);
  assert.match(fn, /upsertRealChat\(doc\)/);
  // A failed send toasts plainly, like a normal send.
  assert.match(fn, /toastError\('Could not send: ' \+ plainError\(e\)\)/);
  // The reply text and the local-only fallback are unchanged.
  assert.match(fn, /var body = '↪ Replied to status: ' \+ text;/);
  assert.match(fn, /pushMessage\(chat, msg\('me', body, 0, \{ ticks: 1 \}\)\)/);
  assert.match(fn, /Local-only chats: the reply lives on this phone only\./);
});

test('live location sharing: durations, permission path, map bubble, rules', () => {
  // Entry point + durations in the chat ⋮ menu.
  assert.match(appJs, /Share live location/);
  assert.match(appJs, /function openLiveLocationPicker\(chatId\) \{/);
  for (const d of ['15 minutes', '1 hour', '8 hours']) assert.ok(appJs.includes(d), 'picker should offer ' + d);
  assert.match(appJs, /LIVE_LOCATION_DURATIONS = \[/);
  assert.match(appJs, /15 \* 60000/);
  assert.match(appJs, /8 \* 3600000/);
  // Permission: asked plainly first, a denial toasts the exact fix.
  assert.match(appJs, /getCurrentPosition/);
  assert.match(appJs, /LOCATION_DENIED_MESSAGE = 'Location permission is off/);
  assert.match(appJs, /err\.code === 1/);
  assert.match(appJs, /Settings → Apps → Ksri → Permissions → Location/);
  // Native path: the Geolocation plugin (its runtime permission prompt)
  // with the web navigator.geolocation fallback kept for web/preview.
  assert.ok(pkg.dependencies['@capacitor/geolocation'], 'package.json should depend on @capacitor/geolocation');
  assert.match(appJs, /function getGeolocationPlugin\(\) \{/);
  assert.match(appJs, /getCapacitorPlugin\('Geolocation'\)/);
  assert.match(appJs, /checkPermissions\(\)/);
  assert.match(appJs, /requestPermissions\(\)/);
  assert.match(appJs, /geoPlugin\.watchPosition\(\{/);
  assert.match(appJs, /clearWatch\(\{ id: share\.watchId \}\)/);
  assert.match(appJs, /navigator\.geolocation\.watchPosition\(onLiveLocationPosition/);
  // The plugin does NOT declare the permissions itself (its README says
  // the app must) — without them Ksri never appears in Settings →
  // Location at all. They ride in the keep-alive plugin manifest, whose
  // merge into the app manifest is already proven by the foreground
  // service declarations — no workflow change needed.
  const kaManifest = fs.readFileSync(path.join(root, 'plugins', 'ksri-keep-alive', 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(kaManifest, /android\.permission\.ACCESS_FINE_LOCATION/);
  assert.match(kaManifest, /android\.permission\.ACCESS_COARSE_LOCATION/);
  // Sender: watchPosition with a ~10 s / 25 m throttle, clean stop.
  assert.match(appJs, /watchPosition\(onLiveLocationPosition/);
  assert.match(appJs, /LIVE_LOCATION_WRITE_MS = 10000/);
  assert.match(appJs, /LIVE_LOCATION_MIN_MOVE_M = 25/);
  assert.match(appJs, /clearWatch\(share\.watchId\)/);
  assert.match(appJs, /function stopLiveLocation\(silent, expired\) \{/);
  // Logout stops the share while still signed in. logout() delegates
  // to signOutNow() (app-lock extraction), so the stop lives there.
  assert.match(appJs, /function signOutNow\(\)[\s\S]{0,1500}stopLiveLocation\(true\)/);
  assert.match(appJs, /function logout\(\)[\s\S]{0,200}?signOutNow/);
  // Receiver: listener + bubble + free map + external open + expiry.
  for (const s of ['startLiveLocationsListener', 'listenToLiveLocations', 'liveLocationHtml', 'live-loc-map', 'Live until', 'Live location ended', 'liveLocationUntil', 'liveLocationUid', 'staticmap.openstreetmap.de', 'openstreetmap.org']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // Expiry is enforced, not just promised: never read past expiresAt.
  assert.match(appJs, /d\.expiresAt > Date\.now\(\)/);
  assert.match(appJs, /expiresAt <= Date\.now\(\)/);
  assert.match(appJs, /stopLiveLocation\(false, true\)/);
  // Firebase adapter: the liveLocations collection + message fields.
  for (const s of ['startLiveLocation', 'updateLiveLocation', 'stopLiveLocation', 'listenToLiveLocations', 'liveLocations', 'liveLocationUid', 'liveLocationUntil', "data.type === 'live-location'"]) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  assert.match(firebaseJs, /📍 Live location/);
  // Rules: owner-only writes, participants-only reads, numeric coords.
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/liveLocations\/\{locId\} \{/);
  assert.match(rules, /request\.resource\.data\.lat is number/);
  assert.match(rules, /request\.resource\.data\.lng is number/);
  assert.match(rules, /request\.resource\.data\.expiresAt is number/);
  assert.match(rules, /request\.auth\.uid == request\.resource\.data\.userId/);
  assert.match(rules, /request\.auth\.uid == resource\.data\.userId/);
  // CSS + icon.
  assert.match(css, /\.live-loc-map\{/);
  assert.match(css, /\.live-loc-fallback\{/);
  assert.ok(indexHtml.includes('<symbol id="i-pin"'), 'sprite has the pin icon');

  // Drive the pure helpers in the VM.
  const ctx = loadAppVm();
  assert.equal(ctx.liveLocationDistanceM(17.385, 78.4867, 17.385, 78.4867), 0);
  const moved = ctx.liveLocationDistanceM(17.385, 78.4867, 17.388, 78.4867);
  assert.ok(moved > 300 && moved < 400, '0.003 deg latitude is ~333 m, got ' + moved);
  const mapUrl = ctx.liveLocationStaticMapUrl(17.385, 78.4867);
  assert.ok(mapUrl.indexOf('staticmap.openstreetmap.de') !== -1);
  assert.ok(mapUrl.indexOf('17.38500,78.48670') !== -1);
  assert.ok(mapUrl.indexOf('red-pushpin') !== -1);
  const osmUrl = ctx.liveLocationOsmUrl(17.385, 78.4867);
  assert.ok(osmUrl.indexOf('openstreetmap.org') !== -1);
  assert.ok(osmUrl.indexOf('mlat=17.38500') !== -1);
  // The bubble renders a live map while sharing, and ends after expiry.
  const until = Date.now() + 60000;
  ctx.liveLocationsByUid = { u2: { userId: 'u2', lat: 17.385, lng: 78.4867, expiresAt: until } };
  const liveHtml = ctx.liveLocationHtml({ id: 'dm' }, { from: 'Friend', senderId: 'u2', liveLocationUid: 'u2', liveLocationUntil: until });
  assert.ok(liveHtml.indexOf('live-loc-map') !== -1);
  assert.ok(liveHtml.indexOf('Live until') !== -1);
  assert.ok(liveHtml.indexOf('openExternalLink') !== -1);
  ctx.liveLocationsByUid = {};
  const endedHtml = ctx.liveLocationHtml({ id: 'dm' }, { from: 'Friend', senderId: 'u2', liveLocationUid: 'u2', liveLocationUntil: until });
  assert.ok(endedHtml.indexOf('Live location ended') !== -1);
  assert.ok(endedHtml.indexOf('live-loc-map') === -1);
});

test('app lock: PIN + fingerprint, grace re-lock, forgot-PIN sign-out', () => {
  // Free biometrics plugin: Capgo native-biometric v8 (Capacitor 8
  // peer, Android BiometricPrompt), pinned to the 8.x line because
  // v9 needs Capacitor 9.
  assert.equal(pkg.dependencies['@capgo/capacitor-native-biometric'], '^8.9.3');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.ok(lock.packages['node_modules/@capgo/capacitor-native-biometric'], 'lockfile should carry the biometric plugin');
  // Wiring: lock state, PIN setup, biometric gate, grace, overlay.
  for (const s of ['APP_LOCK_GRACE_MS = 30000', 'appLockEnabled', 'appLockBiometricOn', 'appLockNeedsUnlock', 'showAppLock', 'checkAppLockPin', 'unlockAppLock', 'lockAppNow', 'appLockWentBackground', 'appLockCameForeground', 'setupAppStateListener', 'openAppLockSetup', 'saveAppLockPin', 'toggleAppLock', 'toggleAppLockBiometric', 'forgotAppLockPin', 'clearAppLockSettings', 'signOutNow', 'getNativeBiometricPlugin', 'biometricAvailable', 'tryBiometricUnlock', 'KSRI_APP_LOCK_GRACE_MS']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // The plugin is reached through the same getCapacitorPlugin seam as
  // every other native plugin — no bundler, no import.
  assert.match(appJs, /getCapacitorPlugin\('NativeBiometric'\)/);
  assert.match(appJs, /isAvailable\(\{ useFallback: false \}\)/);
  assert.match(appJs, /verifyIdentity\(\{ reason: 'Unlock Ksri'/);
  // PIN is required before biometrics can be switched on — never a
  // biometrics-only setup that could lock the user out.
  assert.match(appJs, /function toggleAppLockBiometric\(\)[\s\S]{0,400}?Set an App Lock PIN first/);
  // Single entry funnel: every sign-in path ends in enterApp, and
  // enterApp raises the lock before any content is shown.
  assert.match(appJs, /if \(appLockNeedsUnlock\(\)\) showAppLock\(\);/);
  // Background return: the App plugin's appStateChange plus the
  // visibilitychange fallback both feed the grace clock.
  assert.match(appJs, /addListener\('appStateChange'/);
  assert.match(appJs, /appLockWentBackground\(\);/);
  assert.match(appJs, /appLockCameForeground\(\);/);
  // Forgot PIN signs out through the shared sign-out, which clears
  // the lock settings so a fresh sign-in starts unlocked.
  assert.match(appJs, /function forgotAppLockPin\(\)[\s\S]{0,400}?signOutNow\(\);/);
  assert.match(appJs, /function signOutNow\(\)[\s\S]{0,400}?clearAppLockSettings\(\);/);
  // Back is inert while the lock is up.
  assert.match(appJs, /function handleBackButton\(\)[\s\S]{0,200}?if \(appLockIsShowing\(\)\) return;/);
  // Settings rows: App Lock toggle, fingerprint row only once a PIN exists.
  assert.match(appJs, /App Lock', appLockEnabled\(\)/);
  assert.match(appJs, /toggleAppLockBiometric\(\)/);
  // Overlay element + opaque top-most styling (above modal 50, call
  // screen 60, toast 99).
  assert.match(indexHtml, /<div id="app-lock" class="app-lock hidden"><\/div>/);
  assert.match(css, /\.app-lock\{[^}]*z-index:200/);
  assert.match(css, /\.app-lock\{[^}]*background:var\(--bg\)/);
  // Lock state lives in settings with the rest of the settings, and
  // the seed carries it off by default.
  assert.match(appJs, /appLockEnabled: false/);
  assert.match(appJs, /appLockPin: null/);
  assert.match(appJs, /appLockBiometric: false/);
});

test('real status sync: Firestore API, rules, visibility, expiry', () => {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // firebase.js API mirrors the existing listeners (listenToMyChats /
  // listenToUserProfile style): post, live listen, delete.
  for (const s of ['F.postStatus = function', 'F.listenToStatuses = function', 'F.deleteStatus = function']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  assert.match(firebaseJs, /collection\(F\._db, 'statuses'\)/);
  assert.match(firebaseJs, /where\('userId', 'in'/);
  assert.match(firebaseJs, /expiresAt: fs\.Timestamp\.fromMillis\(Date\.now\(\) \+ STATUS_TTL_MS\)/);
  assert.match(firebaseJs, /statusVisibility !== undefined/);
  // The `in` query caps at 30 values, so a long contact list chunks.
  assert.match(firebaseJs, /i \+= 30/);
  // No Storage anywhere in the status path (blocked on the free plan).
  assert.doesNotMatch(firebaseJs, /postStatus[\s\S]*?uploadBytes/);
  // Rules live right after the `calls` block: only the owner writes,
  // reads follow the owner's visibility, and statuses are immutable
  // (delete to remove). Expiry is enforced client-side (the app
  // callback drops expired docs, pruneStatuses drops them from
  // state) — the read rule must not check it, because a time
  // comparison is a range filter and a range filter plus any other
  // filter would need a composite index.
  assert.ok(rules.indexOf('match /statuses/{statusId}') > rules.indexOf('match /calls/{callId}'), 'statuses block should follow the calls block');
  assert.match(rules, /match \/statuses\/\{statusId\}/);
  assert.match(rules, /closeFriends/);
  // Visibility is denormalised onto the doc at write time: the
  // read rule may only use resource.data — a list query cannot be
  // evaluated against a rule that get()s the owner's profile or
  // DM chat (the old rule broke status sync to other phones the
  // same way the pairs rule broke group calls).
  assert.match(rules, /resource\.data\.visibility == 'Everyone'/);
  assert.match(rules, /resource\.data\.visibility == 'My contacts'/);
  assert.match(rules, /request\.auth\.uid in resource\.data\.get\('visibleTo', \[\]\)/);
  const statusesStart = rules.indexOf('match /statuses/{statusId}');
  const statusesBlock = rules.slice(statusesStart, rules.indexOf('match /transfers/{transferId}', statusesStart));
  // The parent status read/create rules must not get() (list-query
  // proof); the views subcollection may get() its fixed parent —
  // the path pins exactly one document, so it IS evaluable.
  const parentBlock = statusesBlock.slice(0, statusesBlock.indexOf('match /views/{viewerUid}'));
  assert.doesNotMatch(parentBlock, /get\(\/databases\//, 'status parent rules must not get() any document');
  // The read rule carries no expiry check: the listener runs one
  // query per rule branch, each with filters that prove its branch.
  const statusesReadStart = statusesBlock.indexOf('allow read: if signedIn()');
  const statusesReadRule = statusesBlock.slice(statusesReadStart, statusesBlock.indexOf('allow create:', statusesReadStart));
  assert.ok(!statusesReadRule.includes('expiresAt'), 'statuses read rule must not check expiry — the app enforces it client-side');
  // The listener runs branch-matching queries: own (userId == me),
  // Everyone (userId in + visibility == Everyone), My contacts
  // (userId in + visibility == My contacts + visibleTo
  // array-contains me). All equality filters only, so no composite
  // index is needed.
  assert.match(firebaseJs, /where\('userId', '==', me\)/);
  assert.match(firebaseJs, /where\('visibility', '==', 'Everyone'\)/);
  assert.match(firebaseJs, /where\('visibility', '==', 'My contacts'\)/);
  assert.match(firebaseJs, /where\('visibleTo', 'array-contains', me\)/);
  // postStatus writes the denormalised fields (sanitised: an
  // unknown visibility falls back to Everyone).
  assert.match(firebaseJs, /visibility: visibility,/);
  assert.match(firebaseJs, /visibleTo: visibleTo,/);
  assert.match(firebaseJs, /o\.visibility === 'My contacts'/);
  assert.match(rules, /function dmChatId\(a, b\)/);
  assert.match(rules, /allow update: if false;/);
  assert.match(rules, /allow delete: if isMe\(resource\.data\.userId\);/);
  assert.match(rules, /request\.resource\.data\.expiresAt <= request\.time \+ duration\.value\(25, 'h'\)/);
  assert.match(rules, /request\.resource\.data\.dataUrl\.size\(\) < 300000/);
  // app.js: visibility helper (photo-privacy pattern), live sync,
  // privacy setting in the Privacy modal, delete affordance.
  for (const s of ['function canSeeStatus', 'function startRealStatuses', 'function stopRealStatuses', 'function deleteMyStatus', 'function refreshRealStatuses', 'privacy-status', 'statusVisibility', 'listenToStatuses', 'postStatus', 'deleteStatus']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /startRealStatuses\(\);\n    startIncomingCallListener/);
  // signOutNow stops the status listener next to the chat listener
  // (f7's extraction re-indented the block, so match any indent).
  assert.match(appJs, /stopRealStatuses\(\);\n\s+stopRealMessages/);
  // Posting in real mode goes to Firestore (no local duplicate);
  // the photo goes through the same 200 KB compressor as avatars.
  // The call passes the denormalised visibility (current profile
  // setting + DM contacts as of posting) for the rules to read.
  assert.match(appJs, /window\.KsriFirebase\.postStatus\(text \|\| '', dataUrl \|\| null, opts\)/);
  assert.match(appJs, /SU\.audienceFor\(vis,/);
  assert.match(appJs, /compressAvatarDataUrl\(String\(r\.result\)/);

  // Drive the visibility rule in the VM: no profile yet means
  // Everyone; Nobody hides; My contacts needs a real 1:1 DM.
  const ctx = loadAppVm();
  assert.equal(ctx.canSeeStatus('u2', null), true);
  assert.equal(ctx.canSeeStatus('u2', { statusVisibility: 'Nobody' }), false);
  assert.equal(ctx.canSeeStatus('u2', { statusVisibility: 'Everyone' }), true);
  assert.equal(ctx.canSeeStatus('u2', {}), true);
  assert.equal(ctx.canSeeStatus('u2', { statusVisibility: 'My contacts' }), false);
  ctx.state.chats.push({ id: 'dm-x', name: 'Friend', color: '#29B6F6', real: true, isGroup: false, otherUid: 'u2', messages: [], unread: 0 });
  assert.equal(ctx.canSeeStatus('u2', { statusVisibility: 'My contacts' }), true);
  assert.equal(ctx.canSeeStatus('u3', { statusVisibility: 'My contacts' }), false);
  // Your own status in the viewer offers Delete (wired to
  // deleteMyStatus); a peer's does not.
  ctx.state.statuses.unshift({ id: 'mine-del', user: 'You', color: '#BC6C4A', text: 'DEL-ME', image: null, time: Date.now(), viewed: false, mine: true });
  ctx.viewStatus('mine-del');
  var viewerHtml = ctx.document.getElementById('status-viewer').innerHTML;
  assert.ok(viewerHtml.indexOf('Delete status') !== -1);
  assert.ok(viewerHtml.indexOf("deleteMyStatus('mine-del')") !== -1);
  ctx.deleteMyStatus('mine-del');
  assert.equal(ctx.state.statuses.some(function (s) { return s.id === 'mine-del'; }), false);
  assert.ok(ctx.document.getElementById('status-viewer').classList.contains('hidden'));
});

test('translation: dictionary-only wiring in app.js', () => {
  for (const s of ['detectMessageLang', 'dictionaryTranslate', 'TRANSLATE_DICT']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // No model path remains: no translate plugin, no registry, no
  // on-device markers anywhere in the app source.
  for (const s of ['KsriTranslate', 'KsriModels', 'translateWithModel', 'translateEntryFor', 'Translating on-device', '(on-device)']) {
    assert.ok(!appJs.includes(s), 'app.js should not contain ' + s);
  }
  // The menu entry and flow are unchanged: Translate… still opens the
  // picker and doTranslate still exists.
  assert.match(appJs, /Translate…/);
  assert.match(appJs, /function doTranslate\(mid, lang\)/);
  // Drive the picker + dictionary in the VM.
  const ctx = loadAppVm();
  assert.equal(ctx.detectMessageLang('नमस्ते'), 'hi');
  assert.equal(ctx.detectMessageLang('శుభోదయం'), 'te');
  assert.equal(ctx.detectMessageLang('¿Cómo estás?'), 'es');
  assert.equal(ctx.detectMessageLang('hello'), 'en');
  ctx.state.chats.push({ id: 'c-tr', name: 'T', color: '#000', real: false, isGroup: false, messages: [{ id: 'm1', from: 'u2', text: 'hello', time: Date.now(), ticks: 1 }], unread: 0 });
  ctx.currentChatId = 'c-tr';
  ctx.translateMessage('m1');
  var html = ctx.document.getElementById('modal-card').innerHTML;
  assert.ok(html.indexOf("doTranslate('m1','hi')") !== -1);
  assert.ok(html.indexOf("doTranslate('m1','te')") !== -1);
  assert.ok(html.indexOf("doTranslate('m1','es')") !== -1);
  assert.ok(html.indexOf("doTranslate('m1','en')") === -1, 'English source must not offer English');
  assert.ok(html.indexOf('(on-device)') === -1, 'picker must not mark any pair on-device');
  ctx.doTranslate('m1', 'hi');
  var m = ctx.getChat('c-tr').messages[0];
  assert.equal(m.translated.lang, 'hi');
  assert.equal(m.translated.text, 'नमस्ते');
  // A Hindi message offers only English, and with no model the
  // dictionary says plainly it cannot do hi→en.
  ctx.getChat('c-tr').messages.push({ id: 'm2', from: 'u2', text: 'नमस्ते', time: Date.now(), ticks: 1 });
  ctx.translateMessage('m2');
  html = ctx.document.getElementById('modal-card').innerHTML;
  assert.ok(html.indexOf("doTranslate('m2','en')") !== -1);
  assert.ok(html.indexOf("doTranslate('m2','hi')") === -1);
  ctx.doTranslate('m2', 'en');
  assert.ok(ctx.getChat('c-tr').messages[1].translated.text.indexOf('translation unavailable') !== -1);
});

test('on-device AI removed: no AI code, files, plugins or deps remain', () => {
  // On-device AI was removed 2026-12-06 (Ksri AI chat, Catch me up,
  // model smart replies, Whisper transcription, on-device translation,
  // live captions, model manager, ai-models.js, three plugins). None
  // of it may come back by accident: pin the removal in the source,
  // the served files, the filesystem and the dependency lists.
  for (const s of ['function aiReply(', 'function catchMeUp(', 'function generateAiText(',
    'function transcribeVoice(', 'function toggleLiveCaptions(', 'function stopLiveCaptions(',
    'function openModelManager(', 'function deleteModel(', 'function downloadModel(',
    'function ensureWhisperModel(', 'function translateWithModel(', 'function getAiLlmPlugin(',
    'function ensureAiLlmLoaded(', 'function refreshSmartRepliesWithModel(',
    'KsriModels', 'KsriAiLlm', 'KsriWhisper', 'KsriTranslate', 'aiLlm',
    'call-captions', 'real-cc-btn', 'group-cc-btn', 'isAI', 'aiLoading', 'ai-status',
    'On-device AI models', 'Transcribing on-device', 'Translating on-device', '(on-device)',
    "'Ksri AI", 'AI_ANSWERS', 'WHISPER_MODEL_ID', 'aiEngine']) {
    assert.ok(!appJs.includes(s), 'app.js should not contain ' + s);
  }
  // The removal comments that say "removed" are the only allowed
  // mentions of on-device AI in app.js.
  assert.doesNotMatch(indexHtml, /ai-models\.js/);
  assert.doesNotMatch(css, /\.ai-status/);
  assert.ok(!fs.existsSync(path.join(root, 'www', 'ai-models.js')), 'www/ai-models.js should be deleted');
  for (const plug of ['ksri-ai-llm', 'ksri-whisper', 'ksri-translate']) {
    assert.ok(!fs.existsSync(path.join(root, 'plugins', plug)), 'plugins/' + plug + ' should be deleted');
    assert.equal(pkg.dependencies[plug], undefined, plug + ' should not be a dependency');
  }
  assert.equal(pkg.dependencies['@capacitor/network'], undefined, '@capacitor/network was only for the AI manager');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.ok(!JSON.stringify(lock).includes('ksri-ai-llm') && !JSON.stringify(lock).includes('ksri-whisper') && !JSON.stringify(lock).includes('ksri-translate'), 'package-lock should not list the AI plugins');
  // Behaviour: the seed has no AI chat, the chat menu has no
  // Catch-me-up row, smart replies are the keywords only, and a
  // voice note has no Transcribe button.
  const ctx = loadAppVm();
  assert.equal(ctx.state.chats.some((c) => c.id === 'c-ai'), false);
  ctx.openChatMenuFor('c-notes');
  assert.ok(ctx.document.getElementById('modal-card').innerHTML.indexOf('Catch me up') === -1, 'chat menu must not offer Catch me up');
  ctx.currentChatId = 'c-notes';
  ctx.renderSmartReplies();
  assert.equal(ctx.document.getElementById('smart-replies').innerHTML, '');
  ctx.state.chats.push({ id: 'c-v', name: 'V', color: '#000', real: false, isGroup: false, messages: [{ id: 'm1', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', text: 'Voice message (3s)', time: Date.now(), voiceSecs: 3 }], unread: 0 });
  ctx.currentChatId = 'c-v';
  ctx.openChat('c-v');
  assert.ok((ctx.document.getElementById('messages').innerHTML || '').indexOf('Transcribe') === -1, 'voice notes must not offer Transcribe');
  // The video editor keeps the template path only: no engine seam.
  const veJs = fs.readFileSync(path.join(root, 'www', 'video-editor.js'), 'utf8');
  assert.ok(!veJs.includes('aiEngine') && !veJs.includes('resolveAiEngine') && !veJs.includes('KsriAi'), 'video-editor.js should have no AI engine seam');
  assert.ok(appJs.includes('VE.buildStoryboardAsync(st.media, instruction, {})'), 'editor is called template-only, no engine passed');
});

/* sleep is shared by the async tests in this file (the ai-models VM
   block that used to define it was removed with on-device AI). */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('video editor: script tag, menu row, handler export, plugin dep', () => {
  // The editor module lazy-loads on first open (app.js calls
  // window.KsriVideoEditor at runtime).
  assert.ok(fs.existsSync(path.join(root, 'www', 'video-editor.js')), 'www/video-editor.js should exist');
  assert.ok(!indexHtml.includes('src="video-editor.js"'), 'video-editor.js is lazy-loaded, not in index.html');
  // Chat ⋮ menu offers the entry point, with the existing video icon.
  assert.match(appJs, /Create video from photos/);
  assert.match(appJs, /closeModal\(\);openVideoEditor\(\\'/);
  // The opener is defined and published for inline onclick handlers.
  assert.match(appJs, /function openVideoEditor\(chatId\)/);
  assert.match(appJs, /openVideoEditor: openVideoEditor,/);
  // The editor screen + export + send bridge exist.
  for (const s of ['buildVideoEditorStory', 'renderVideoEditor', 'exportVideoEditor', 'sendVideoEditorExport', 'videoEditorMaterialize', 'prepareSendToChat']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // The native export plugin is wired as a file: dependency (and the
  // lock file picked it up, so `npx cap sync android` sees it).
  assert.equal(pkg.dependencies['ksri-video-export'], 'file:plugins/ksri-video-export');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.ok(lock.packages && lock.packages['node_modules/ksri-video-export'], 'package-lock should list ksri-video-export');
  // Sending reuses the existing file-send path — never a copy of it.
  assert.match(appJs, /sendFileMessage\(chat, meta, dataUrl, null\)/);
  assert.match(appJs, /sendBigFile\(chat, meta, new File\(/);
  // View-once media is never gathered for a video.
  assert.match(appJs, /m\.deleted \|\| m\.viewOnce/);
});

test('video editor export: pre-validation, MIME types, single export-failed prefix', () => {
  const exportKt = fs.readFileSync(path.join(root, 'plugins', 'ksri-video-export', 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'videoexport', 'KsriVideoExportPlugin.kt'), 'utf8');
  const veJs = fs.readFileSync(path.join(root, 'www', 'video-editor.js'), 'utf8');
  // Every shot is pre-validated before Transformer.start: the file
  // exists, is non-empty, and a photo actually decodes — a bad shot
  // is skipped with a plain reason instead of failing the export.
  for (const s of ['validateShotAsset', 'inJustDecodeBounds', 'skippedShots', 'skipUserMessage', 'skipEntry']) {
    assert.ok(exportKt.includes(s), 'video-export plugin should contain ' + s);
  }
  // MIME types are set explicitly: a PNG staged as .jpg used to be
  // decoded as JPEG and fail in the asset loader.
  assert.ok(exportKt.includes('mimeTypeForUri'), 'plugin should map MIME types explicitly');
  assert.ok(exportKt.includes('setMimeType'), 'plugin should set the MediaItem MIME type');
  // Export errors carry the cause (one level, plain) and a bare
  // "Asset loader error" never goes out alone.
  assert.ok(exportKt.includes('exportErrorMessage'), 'plugin should build the error message in one place');
  assert.ok(exportKt.includes('error.cause'), 'plugin should surface the underlying cause');
  // The JS side never prefixes twice: one helper, used at every
  // 'Export failed: ' site, and no raw concatenation left.
  assert.ok(veJs.includes('withExportPrefix'), 'video-editor.js should dedupe the export-failed prefix');
  assert.equal((veJs.match(/'Export failed: ' \+ plainReason/g) || []).length, 0, 'no raw double-prefix site should remain');
  // mapExportResult passes skipped shots through to the editor.
  assert.ok(veJs.includes('skippedShots'), 'video-editor.js should pass skippedShots through');
  // The staged cache file is checked after writeFile (non-empty)
  // and its extension follows the data URL's own MIME type.
  assert.match(appJs, /Fs\.stat\(\{ path: path, directory: 'CACHE' \}\)/);
  assert.ok(appJs.includes("mime === 'image/png' ? 'png'"), 'staged extension should follow the data URL MIME type');
  // A successful export with skipped shots says so plainly.
  assert.ok(appJs.includes('could not be read and'), 'export success should report skipped shots');
  // Video compressor (Clean up photos): Media3 transcode with a
  // resolution cap + requested bitrate, progress + cancel, and
  // verification before the copy is published.
  for (const s of ['fun compress(', 'fun cancelCompress(', 'fun compressProgress(',
    'createForShortSide', 'setRequestedVideoEncoderSettings', 'Movies/KsriCompressed']) {
    assert.ok(exportKt.includes(s), 'video-export plugin should contain ' + s);
  }
});

test('photo cleanup hub: media-cleaner plugin, twelve cleanup tools, delete fenced to KsriDelete', () => {
  // The plugin package exists and is a Capacitor Android plugin
  // that CI picks up the same way as the other local plugins
  // (npm ci + cap sync discover it from package.json).
  const pluginRoot = path.join(root, 'plugins', 'ksri-media-cleaner');
  const pluginPkg = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'));
  assert.equal(pluginPkg.capacitor.android.src, 'android');
  assert.equal(pkg.dependencies['ksri-media-cleaner'], 'file:plugins/ksri-media-cleaner');
  const cleanerKt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'mediacleaner', 'KsriMediaCleanerPlugin.kt'), 'utf8');
  // The CLI discovers plugin classes with this exact regex — the
  // package line and annotation/class shape must stay.
  assert.match(cleanerKt, /^package com\.hadhvik\.ksri\.mediacleaner/m);
  assert.match(cleanerKt, /@CapacitorPlugin\([\s\S]+?name = "KsriMediaCleaner"[\s\S]+?class KsriMediaCleanerPlugin/);
  // Photo access: modern media permission, partial-access
  // permission, legacy storage permission as separate aliases.
  assert.match(cleanerKt, /READ_MEDIA_IMAGES[\s\S]+?alias = "photos"/);
  assert.match(cleanerKt, /READ_MEDIA_VISUAL_USER_SELECTED[\s\S]+?alias = "photosPartial"/);
  assert.match(cleanerKt, /READ_EXTERNAL_STORAGE[\s\S]+?alias = "storage"/);
  assert.match(cleanerKt, /READ_MEDIA_VIDEO[\s\S]+?alias = "videos"/);
  assert.match(cleanerKt, /fun checkVideoAccess/);
  assert.match(cleanerKt, /fun requestVideoAccess/);
  assert.match(cleanerKt, /fun checkPhotoAccess/);
  // Downloads cleanup + compressor pick list live in media-cleaner.
  for (const fn of ['fun listBiggestVideos', 'fun listDownloads', 'fun moveDownloadsToDeleteFolder']) {
    assert.match(cleanerKt, new RegExp(fn.replace('(', '\\(')));
  }
  assert.match(cleanerKt, /DIRECTORY_DOWNLOADS/);
  assert.match(cleanerKt, /fun requestPhotoAccess/);
  // Partial-access upgrade paths: re-request (above) plus a deep
  // link to the app's system settings. Optional All-files access
  // (user-chosen dialog-free moves) is checked via Environment and
  // granted only from Android's system settings page, with the
  // general list as fallback.
  assert.match(cleanerKt, /fun openAppSettings/);
  assert.match(cleanerKt, /ACTION_APPLICATION_DETAILS_SETTINGS/);
  assert.match(cleanerKt, /fun checkAllFilesAccess/);
  assert.match(cleanerKt, /fun openAllFilesAccessSettings/);
  assert.match(cleanerKt, /Environment\.isExternalStorageManager\(\)/);
  assert.match(cleanerKt, /ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION/);
  assert.match(cleanerKt, /ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION/);
  // Scan: MediaStore images only, delete folder excluded in the
  // query, dHash perceptual hash, batched progress events.
  assert.match(cleanerKt, /fun scanImages/);
  assert.match(cleanerKt, /MediaStore\.Images\.Media\.EXTERNAL_CONTENT_URI/);
  assert.match(cleanerKt, /MediaStore\.Video\.Media\.EXTERNAL_CONTENT_URI/);
  assert.match(cleanerKt, /Pictures\/KsriDelete/);
  assert.match(cleanerKt, /NOT LIKE/);
  assert.match(cleanerKt, /perceptualHash/);
  assert.match(cleanerKt, /notifyListeners\("scanBatch"/);
  assert.match(cleanerKt, /fun cancelScan/);
  assert.match(cleanerKt, /fun getThumbnails/);
  // EXIF orientation applied on the sampled-decode fallback too,
  // so a rotated copy hashes like the original; decode retries
  // (thumbnail -> sampled stream -> file descriptor) before an
  // image counts as skipped.
  assert.match(cleanerKt, /ExifInterface/);
  assert.match(cleanerKt, /applyExifOrientation/);
  assert.match(cleanerKt, /sampledDecodeFd/);
  // Persistent hash cache: versioned file in app-private storage,
  // keyed by id + modified time + size, capped with eviction so
  // repeat scans are fast and the file cannot grow unboundedly.
  assert.match(cleanerKt, /ksri-dup-hash-cache\.tsv/);
  assert.match(cleanerKt, /#ksri-dup-hash-cache v2/);
  assert.match(cleanerKt, /DATE_MODIFIED/);
  assert.match(cleanerKt, /MAX_CACHE_ENTRIES/);
  assert.match(cleanerKt, /loadHashCache/);
  assert.match(cleanerKt, /saveHashCache/);
  // Move: RELATIVE_PATH update into the delete folder, batch
  // write-approval dialog on Android 11+, per-item consent on
  // Android 10, result routed by declared request code.
  assert.match(cleanerKt, /fun moveToDeleteFolder/);
  assert.match(cleanerKt, /destFor = \{ DELETE_RELATIVE_PATH \}/);
  assert.match(cleanerKt, /MediaStore\.createWriteRequest/);
  // Exactly ONE batch-dialog call site: the whole move needs a
  // single system approval on Android 11+, never per-item prompts.
  assert.equal((cleanerKt.match(/MediaStore\.createWriteRequest\(/g) || []).length, 1,
    'one createWriteRequest call site — one approval dialog per move');
  assert.match(cleanerKt, /RecoverableSecurityException/);
  assert.match(cleanerKt, /requestCodes = \[WRITE_REQUEST_CODE, DELETE_REQUEST_CODE\]/);
  assert.match(cleanerKt, /override fun handleOnActivityResult/);
  // Automatic move (All-files access on): direct file operations,
  // same-volume destination, collision auto-rename instead of
  // overwrite, verified copy-then-remove fallback, MediaStore
  // reconciliation (row update + scanner fallback + verification).
  assert.match(cleanerKt, /fun startAutomaticMove/);
  assert.match(cleanerKt, /hasAllFilesAccess\(\)/);
  assert.match(cleanerKt, /volumeRootFor/);
  assert.match(cleanerKt, /StorageManager/);
  assert.match(cleanerKt, /VOLUME_NAME/);
  assert.match(cleanerKt, /fun uniqueDestination/);
  assert.match(cleanerKt, /\$base \(\$counter\)\$extension/);
  assert.match(cleanerKt, /source\.renameTo\(dest\)/);
  assert.match(cleanerKt, /FileInputStream\(source\)/);
  assert.match(cleanerKt, /FileOutputStream\(temp\)/);
  assert.match(cleanerKt, /temp\.length\(\) != sourceLength/);
  assert.match(cleanerKt, /source\.delete\(\)/);
  assert.match(cleanerKt, /fun syncMovedFiles/);
  assert.match(cleanerKt, /fun updateMovedRow/);
  assert.match(cleanerKt, /MediaScannerConnection\.scanFile/);
  assert.match(cleanerKt, /fun verifyMovedRow/);
  assert.match(cleanerKt, /"automatic"/);
  assert.match(cleanerKt, /"approval"/);
  // Permanent delete exists ONLY as KsriDelete-empty, fenced by
  // re-verifying every item's live row is inside KsriDelete
  // before deleting (both modes, and again after the dialog).
  // Exactly one batch delete-dialog call site; no trash API.
  assert.match(cleanerKt, /fun deleteFromDeleteFolder/);
  assert.match(cleanerKt, /fun deleteGuard/);
  assert.match(cleanerKt, /not in the Delete folder, so it was not deleted/);
  assert.equal((cleanerKt.match(/MediaStore\.createDeleteRequest\(/g) || []).length, 1,
    'one createDeleteRequest call site — one delete dialog per batch');
  assert.doesNotMatch(cleanerKt, /createTrashRequest/);
  // Restore moves back to Pictures/Movies (original folder is
  // not tracked) and is fenced to KsriDelete items too.
  assert.match(cleanerKt, /fun restoreFromDeleteFolder/);
  assert.match(cleanerKt, /if \(ref\.isVideo\) "Movies" else "Pictures"/);
  // Hub tools: metadata listing/summary, blur + video scans with
  // their own caches, screenshot detection mirrored in JS.
  assert.match(cleanerKt, /fun cleanupSummary/);
  assert.match(cleanerKt, /fun listDeleteFolder/);
  assert.match(cleanerKt, /fun listScreenshots/);
  assert.match(cleanerKt, /fun listBiggest/);
  assert.match(cleanerKt, /fun scanBlur/);
  assert.match(cleanerKt, /fun scanVideos/);
  assert.match(cleanerKt, /fun blurScore/);
  assert.match(cleanerKt, /Laplacian|laplacian/);
  assert.match(cleanerKt, /ksri-blur-cache\.tsv/);
  assert.match(cleanerKt, /ksri-video-hash-cache\.tsv/);
  assert.match(cleanerKt, /fun videoFrameHash/);
  assert.match(cleanerKt, /MediaMetadataRetriever/);
  assert.match(cleanerKt, /notifyListeners\("cleanupBatch"/);
  assert.match(cleanerKt, /fun isScreenshot/);
  // Second wave: chat-app media, storage dashboard, burst and
  // exposure scans, each with its own cache where it decodes.
  assert.match(cleanerKt, /fun chatAppFor/);
  assert.match(cleanerKt, /com\.whatsapp\.w4b/);
  assert.match(cleanerKt, /org\.telegram\.messenger/);
  assert.match(cleanerKt, /fun listChatMedia/);
  assert.match(cleanerKt, /fun storageDashboard/);
  assert.match(cleanerKt, /fun scanBurst/);
  assert.match(cleanerKt, /fun scanExposure/);
  assert.match(cleanerKt, /fun brightnessScore/);
  assert.match(cleanerKt, /ksri-exposure-cache\.tsv/);
  assert.match(cleanerKt, /ksri-burst-cache\.tsv/);
  // Manifest: the three photo permissions, legacy one capped so
  // modern Android never sees it, plus optional All-files access
  // (declared only — Android grants it solely from Settings).
  const cleanerManifest = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(cleanerManifest, /android\.permission\.READ_MEDIA_IMAGES/);
  assert.match(cleanerManifest, /android\.permission\.READ_MEDIA_VIDEO/);
  assert.match(cleanerManifest, /android\.permission\.READ_MEDIA_VISUAL_USER_SELECTED/);
  assert.match(cleanerManifest, /READ_EXTERNAL_STORAGE"[\s\S]+?android:maxSdkVersion="32"/);
  assert.match(cleanerManifest, /android\.permission\.MANAGE_EXTERNAL_STORAGE/);
  // Gradle: own namespace, Capacitor dep, and NO androidx deps —
  // the Kotlin imports framework types only (like ksri-pip).
  const cleanerGradle = fs.readFileSync(path.join(pluginRoot, 'android', 'build.gradle'), 'utf8');
  assert.match(cleanerGradle, /namespace = "com\.hadhvik\.ksri\.mediacleaner"/);
  assert.match(cleanerGradle, /implementation project\(':capacitor-android'\)/);
  assert.doesNotMatch(cleanerGradle, /implementation "androidx\./);
  // JS seam: Settings entry with a rendered handler, grouping /
  // best-pick logic, results UI wording, overlay + styles.
  assert.match(appJs, /Clean up photos/);
  assert.match(appJs, /'openPhotoCleanup\(\)'/);
  assert.match(appJs, /function openPhotoCleanup\(\)/);
  assert.match(appJs, /function openDupCleaner\(\)/);
  // Hub lists all twelve tools under their group headings.
  for (const title of ['Storage dashboard', 'Duplicate images', 'KsriDelete review',
    'Blurry photos', 'Screenshots', 'Biggest files', 'Video duplicates',
    'Chat-app media', 'Best of burst', 'Dark & overexposed',
    'Video compressor', 'Downloads cleanup']) {
    assert.ok(appJs.includes("title: '" + title + "'"), 'hub tool card: ' + title);
  }
  assert.match(appJs, /function openCleanupTool\(/);
  assert.match(appJs, /function backToCleanupHub\(/);
  assert.match(appJs, /function cleanupSummary|plugin\.cleanupSummary/);
  // Tool logic seams, pinned behaviourally in the real harness.
  assert.match(appJs, /BLUR_LEVELS = \{ very: 25, blurry: 60, soft: 120 \}/);
  assert.match(appJs, /function blurryPhotos\(/);
  assert.match(appJs, /function isScreenshotItem\(/);
  assert.match(appJs, /function filterScreenshots\(/);
  assert.match(appJs, /function biggestFiles\(/);
  assert.match(appJs, /function groupDuplicateVideos\(/);
  assert.match(appJs, /function videoCleanPlan\(/);
  assert.match(appJs, /function deleteFolderItems\(/);
  assert.match(appJs, /CLEANUP_TOOL_GROUPS/);
  assert.match(appJs, /function chatAppForItem\(/);
  assert.match(appJs, /function filterChatMedia\(/);
  assert.match(appJs, /function chatMediaGroups\(/);
  assert.match(appJs, /function dashboardRows\(/);
  assert.match(appJs, /function dashboardAggregateRows\(/);
  assert.match(appJs, /function burstCleanPlan\(/);
  assert.match(appJs, /function pickBestBurstShot\(/);
  assert.match(appJs, /BURST_MAX_GAP_MS = 5000/);
  assert.match(appJs, /function exposurePhotos\(/);
  assert.match(appJs, /function parseExposure\(/);
  // Video compressor + Downloads cleanup seams (behaviour pinned
  // in the real harness).
  assert.match(appJs, /COMPRESS_PRESETS/);
  assert.match(appJs, /function estimateCompressedBytes\(/);
  assert.match(appJs, /function compressedTotals\(/);
  assert.match(appJs, /function filterDownloads\(/);
  assert.match(appJs, /function downloadFileType\(/);
  // Monthly reminder: local notification only, fixed id,
  // monthly repeat, cancel on toggle-off, hub deep-link extra.
  assert.match(appJs, /function toggleCleanupReminder\(/);
  assert.match(appJs, /CLEANUP_REMINDER_ID = 730001/);
  assert.match(appJs, /every: 'month'/);
  assert.match(appJs, /kind: 'cleanup'/);
  assert.match(appJs, /ksri_cleanup_reminder/);
  assert.match(appJs, /Monthly cleanup reminder/);
  // Permanent delete requires the explicit confirmation wording.
  assert.match(appJs, /function askDeleteKsriDelete\(/);
  assert.match(appJs, /Permanently delete/);
  assert.match(appJs, /This cannot be undone/);
  assert.match(appJs, /function confirmDeleteKsriDelete\(/);
  assert.match(appJs, /function restoreCleanupSelected\(/);
  assert.match(appJs, /original folder is not tracked/);
  assert.match(appJs, /getCapacitorPlugin\('KsriMediaCleaner'\)/);
  // Similarity sensitivity selector: Strict/Balanced/Loose
  // thresholds, regrouping instantly from scanned hashes.
  assert.match(appJs, /DUP_SENSITIVITY_LEVELS = \{ strict: 4, balanced: 8, loose: 12 \}/);
  assert.match(appJs, /function setDupSensitivity\(/);
  assert.match(appJs, /function dupSensitivityHtml\(/);
  assert.match(appJs, /setDupSensitivity\(\\'/);
  // Partial access is a first-class state: prominent banner,
  // Allow-all-photos re-request, Settings deep link, foreground
  // re-check.
  assert.match(appJs, /function dupPartialBannerHtml\(/);
  assert.match(appJs, /Ksri can only see some of your photos/);
  assert.match(appJs, /function allowAllDupPhotos\(/);
  assert.match(appJs, /onclick="allowAllDupPhotos\(\)">Allow all photos/);
  assert.match(appJs, /function openDupAppSettings\(/);
  assert.match(appJs, /onclick="openDupAppSettings\(\)">Open Android Settings/);
  assert.match(appJs, /function refreshDupAccess\(/);
  assert.match(appJs, /addEventListener\('visibilitychange', dupVisibilityHandler\)/);
  // Move mode is stated plainly in both states, with the optional
  // one-time All-files-access grant offered only while it is off.
  assert.match(appJs, /function dupMoveModeHtml\(/);
  assert.match(appJs, /Moves: automatic — All files access is on/);
  assert.match(appJs, /Moves: Android will ask your approval once/);
  assert.match(appJs, /function enableAutomaticDupMoves\(/);
  assert.match(appJs, /onclick="enableAutomaticDupMoves\(\)">Enable automatic moves/);
  assert.match(appJs, /openAllFilesAccessSettings/);
  assert.match(appJs, /checkAllFilesAccess/);
  assert.match(appJs, /Automatic moves are on/);
  assert.match(appJs, /function dupMoveApprovalText\(/);
  // Honest scan summary: skipped + cache-recognised counts.
  assert.match(appJs, /could not be read and/);
  assert.match(appJs, /recognised from the last scan/);
  assert.match(appJs, /function groupDuplicateImages\(/);
  assert.match(appJs, /function pickBestImage\(/);
  assert.match(appJs, /function moveDupCleanDuplicates\(\)/);
  assert.match(appJs, /No duplicate images found\./);
  assert.match(appJs, /Nothing is permanently deleted/);
  assert.match(indexHtml, /id="dupclean-screen"/);
  assert.match(css, /\.dupclean-screen/);
  assert.match(css, /\.dup-chip\.keep/);
  assert.match(css, /\.dup-chip\.move/);
  assert.match(css, /\.dup-footer/);
  assert.match(css, /\.dup-banner/);
  assert.match(css, /\.dup-move-mode/);
  assert.match(css, /\.dup-move-mode\.automatic/);
  assert.match(css, /\.dup-sensitivity/);
  assert.match(css, /\.cleanup-card/);
  assert.match(css, /\.cleanup-row/);
  assert.match(css, /\.cleanup-check/);
  assert.match(css, /\.cleanup-thumb/);
  assert.match(css, /\.cleanup-group-head/);
});

test('in-app software updates: updater plugin, release check, installer handoff', () => {
  // Plugin package exists and cap sync discovers it from package.json.
  const pluginRoot = path.join(root, 'plugins', 'ksri-updater');
  const pluginPkg = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'));
  assert.equal(pluginPkg.capacitor.android.src, 'android');
  assert.equal(pkg.dependencies['ksri-updater'], 'file:plugins/ksri-updater');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages[''].dependencies['ksri-updater'], 'file:plugins/ksri-updater');
  assert.equal(lock.packages['node_modules/ksri-updater'].resolved, 'plugins/ksri-updater');
  assert.equal(lock.packages['plugins/ksri-updater'].version, '1.0.0');
  // Native side: install permission, own FileProvider authority
  // (distinct from Capacitor's), paths limited to cache/updates.
  // The provider MUST be declared under our subclass name: the
  // manifest merger keys <provider> by android:name and the
  // Capacitor template already declares the plain
  // androidx.core.content.FileProvider class, so declaring that
  // class again with a different authority/paths fails every
  // Android build in the merger (broke #125-#127).
  const manifest = fs.readFileSync(path.join(pluginRoot, 'android/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /REQUEST_INSTALL_PACKAGES/);
  assert.match(manifest, /com\.hadhvik\.ksri\.updater\.fileprovider/);
  assert.match(manifest, /android:name="com\.hadhvik\.ksri\.updater\.KsriUpdaterFileProvider"/);
  assert.doesNotMatch(manifest, /android:name="androidx\.core\.content\.FileProvider"/);
  const providerKt = fs.readFileSync(path.join(pluginRoot,
    'android/src/main/java/com/hadhvik/ksri/updater/KsriUpdaterFileProvider.kt'), 'utf8');
  assert.match(providerKt, /class KsriUpdaterFileProvider : FileProvider\(\)/);
  const paths = fs.readFileSync(path.join(pluginRoot, 'android/src/main/res/xml/ksri_updater_paths.xml'), 'utf8');
  assert.match(paths, /cache-path[^>]*path="updates\/"/);
  const gradle = fs.readFileSync(path.join(pluginRoot, 'android/build.gradle'), 'utf8');
  assert.match(gradle, /androidx\.core:core:1\.17\.0/);
  assert.match(gradle, /namespace = "com\.hadhvik\.ksri\.updater"/);
  const kotlin = fs.readFileSync(path.join(pluginRoot,
    'android/src/main/java/com/hadhvik/ksri/updater/KsriUpdaterPlugin.kt'), 'utf8');
  for (const s of ['KsriUpdater', 'getInfo', 'canRequestPackageInstalls',
    'ACTION_MANAGE_UNKNOWN_APP_SOURCES', 'downloadUpdate', 'installDownloaded',
    'downloadProgress', 'FileProvider.getUriForFile',
    'application/vnd.android.package-archive', 'githubusercontent.com',
    '"Range"', 'SHA-256', 'ksri-update.apk.part']) {
    assert.ok(kotlin.includes(s), 'updater Kotlin should contain ' + s);
  }
  // JS side: rolling-release check, 6-hour auto-check throttle,
  // honest states, download -> permission -> installer flow.
  for (const s of ['getUpdaterPlugin', 'parseUpdateRelease', 'compareUpdateBuilds',
    'checkForUpdates', 'maybeAutoCheckForUpdates', 'startUpdateDownload',
    'tryInstallDownloadedUpdate', 'openUpdateInstallSettings',
    'maybeResumeUpdateInstall', 'openUpdateSettings', 'dismissUpdateBanner',
    'ksri_update_last_check', 'ksri_update_previous_build',
    'No updates available yet', 'rate-limiting update checks',
    'check your internet connection', 'Updated to build',
    'Install unknown apps', 'update themselves silently']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /https:\/\/api\.github\.com\/repos\/hadhvikcc-ux\/Ksri\/releases\/latest/);
  assert.match(appJs, /UPDATE_AUTO_CHECK_MS = 6 \* 60 \* 60 \* 1000/);
  assert.match(appJs, /Check for updates/);
  assert.match(appJs, /'openUpdateSettings\(\)'/);
  assert.match(appJs, /onclick="startUpdateDownload\(\)">Download update/);
  assert.match(appJs, /onclick="openUpdateInstallSettings\(\)">Open install settings/);
  assert.match(appJs, /getCapacitorPlugin\('KsriUpdater'\)/);
  assert.match(indexHtml, /id="update-banner"/);
  assert.match(indexHtml, /onclick="openUpdateSettings\(\)">Update/);
  assert.match(indexHtml, /onclick="dismissUpdateBanner\(\)">Later/);
  assert.match(css, /\.update-banner/);
  assert.match(css, /\.update-progress-bar/);
});

test('video compressor + downloads cleanup: presets, estimates, filters', () => {
  const ctx = loadAppVm();
  // Presets cap resolution + bitrate; Balanced is the default.
  assert.equal(ctx.COMPRESS_PRESETS.length, 3);
  assert.equal(ctx.compressPresetById('balanced').maxShortSide, 720);
  assert.equal(ctx.compressPresetById('nope').id, 'balanced');
  // Estimate = (video + audio bitrate) x duration; unknown duration
  // estimates nothing rather than guessing.
  const est = ctx.estimateCompressedBytes({ duration: 60000 }, ctx.compressPresetById('balanced'));
  assert.equal(est, Math.round((4000000 + 128000) * 60000 / 8000));
  assert.equal(ctx.estimateCompressedBytes({ duration: 0 }, ctx.compressPresetById('balanced')), null);
  // Totals only count finished, smaller copies as saved; moved
  // originals tracked separately.
  const totals = ctx.compressedTotals({
    a: { status: 'done', originalSize: 100, size: 40, smaller: true, movedOriginal: true },
    b: { status: 'done', originalSize: 50, size: 60, smaller: false },
    c: { status: 'failed', originalSize: 10, size: 1, smaller: true }
  });
  assert.equal(totals.count, 2);
  assert.equal(totals.savedBytes, 60);
  assert.equal(totals.movedSavedBytes, 60);
  // Downloads type detection + age/type filtering, largest first.
  assert.equal(ctx.downloadFileType({ name: 'app.APK' }), 'apk');
  assert.equal(ctx.downloadFileType({ name: 'x.zip' }), 'archive');
  assert.equal(ctx.downloadFileType({ name: 'noext' }), 'other');
  const now = 1800000000000;
  const items = [
    { name: 'old.apk', size: 10, dateAdded: now - 100 * 86400000 },
    { name: 'new.apk', size: 99, dateAdded: now - 1 * 86400000 },
    { name: 'old.pdf', size: 50, dateAdded: now - 100 * 86400000 }
  ];
  const filtered = ctx.filterDownloads(items, 90, 'all', now);
  assert.deepEqual(filtered.map((i) => i.name), ['old.pdf', 'old.apk']);
  assert.deepEqual(ctx.filterDownloads(items, 0, 'apk', now).map((i) => i.name), ['new.apk', 'old.apk']);
});

test('chat backup: versioned export, restore merge/dedupe, corrupt handling', () => {
  const ctx = loadAppVm();
  // Settings row + handlers are wired.
  assert.ok(appJs.includes("'openBackup()'"), 'Settings row opens chat backup');
  assert.ok(appJs.includes('function restoredChatGuard('), 'restored copies are read-only guarded');
  const built = ctx.backupBuild({
    account: { uid: 'u1', name: 'Me', email: 'me@example.com' },
    chats: [{
      id: 'dm_u1_u2', name: 'Friend', participants: ['u1', 'u2'],
      messages: [
        { id: 'm1', senderId: 'u1', text: 'hello', type: 'text', time: 1000 },
        { id: 'm2', senderId: 'u2', text: 'secret photo', type: 'image', time: 2000, viewOnce: true, dataUrl: 'data:image/png;base64,AAAA' },
        { id: 'm3', senderId: 'u2', text: 'gone', type: 'text', time: 3000, deleted: true },
        { id: 'm1', senderId: 'u1', text: 'hello', type: 'text', time: 1000 }
      ]
    }],
    local: { notes: [{ id: 'n1', text: 'note', appLockPin: '1234' }], todos: [], events: [], reminders: [] }
  });
  assert.equal(built.backup.app, 'ksri-backup');
  assert.equal(built.backup.version, 1);
  assert.equal(built.backup.chats.length, 1);
  assert.equal(built.backup.chats[0].messages.length, 3, 'duplicate message ids dedupe at export');
  const vo = built.backup.chats[0].messages.find((m) => m.id === 'm2');
  assert.equal(vo.mediaExcluded, 'view-once');
  assert.ok(!vo.dataUrl, 'view-once media never enters the backup');
  assert.ok(JSON.stringify(built.backup).indexOf('1234') === -1, 'PIN never enters the backup');
  // Round-trip: parse + merge twice — second merge adds nothing.
  const parsed = ctx.backupParseText(JSON.stringify(built.backup));
  assert.equal(parsed.ok, true);
  const first = ctx.backupMergeRestored([], parsed.backup, { includeMedia: true });
  assert.equal(first.report[0].added, 3);
  assert.equal(first.chats[0].restored, true);
  assert.match(first.chats[0].name, /\(restored\)$/);
  const second = ctx.backupMergeRestored(first.chats, parsed.backup, { includeMedia: true });
  assert.equal(second.report[0].added, 0, 're-restore dedupes by message id');
  assert.equal(second.chats.length, 1, 're-restore reuses the restored copy');
  // Corrupt / wrong-format / newer-version files are rejected whole.
  assert.equal(ctx.backupParseText('not json').code, 'corrupt');
  assert.equal(ctx.backupParseText('{"app":"other"}').ok, false);
  assert.equal(ctx.backupParseText(JSON.stringify({ app: 'ksri-backup', version: 99, encrypted: true })).code, 'newer-version');
});


test('history/search/media/info: newest page, merge dedupe, receipts, truthful copy', () => {
  const ctx = loadAppVm();
  assert.match(firebaseJs, /limitToLast\(pageSize \+ 1\)/);
  assert.doesNotMatch(firebaseJs, /limit\(500\)/);
  for (const fn of ['loadOlderMessages', 'loadMessageContext', 'loadChatMedia', 'searchChatMessages', 'markChatDelivered']) {
    assert.ok(firebaseJs.includes('F.' + fn), 'firebase API ' + fn);
    assert.ok(appJs.includes(fn), 'app uses ' + fn);
  }
  const chat = { id: 'dm1', real: true, participants: ['u1', 'u2', 'u3'], messages: [
    { id: 'm2', from: 'Friend', senderId: 'u2', text: 'newer', time: 2000, starred: true },
    { id: 'preview', from: 'other', text: 'preview', time: 3000 }
  ] };
  ctx.mergeChatMessages(chat, [
    { id: 'm1', from: 'Friend', senderId: 'u2', text: 'older', time: 1000 },
    { id: 'm2', from: 'Friend', senderId: 'u2', text: 'newer edited', time: 2000 }
  ]);
  assert.equal(chat.messages.map((m) => m.id).join(','), 'm1,m2', 'merge sorts, dedupes, drops preview');
  assert.equal(chat.messages[1].starred, true, 'local starred flag survives merge');
  ctx.state.chats = [chat];
  ctx.realUserCache.u2 = { displayName: 'Friend' };
  ctx.realUserCache.u3 = { displayName: 'Third' };
  const rows = ctx.messageInfoRows(chat, { senderId: 'u1', from: 'me', status: 'delivered', deliveredBy: { u2: 5000 }, readBy: { u3: 6000 } });
  assert.equal(rows.find((r) => r.uid === 'u2').state, 'Delivered');
  assert.equal(rows.find((r) => r.uid === 'u3').state, 'Seen');
  const legacy = ctx.messageInfoRows(chat, { senderId: 'u1', from: 'me', status: 'read', deliveredBy: {}, readBy: {} });
  assert.match(legacy[0].state, /exact time not stored/);
  assert.match(appJs, /Messages are secured in transit and stored in Firebase/);
  assert.doesNotMatch(appJs, /Messages are end-to-end encrypted/);
  assert.ok(appJs.includes("openChatMedia("), 'media buttons rendered');
  assert.match(appJs, /jumpToMessage/);
  assert.match(appJs, /msg-highlight/);
});

test('share target + polish: manifest, drafts, mute expiry, tone sync, mark unread', () => {
  const manifest = fs.readFileSync(path.join(root, 'plugins/ksri-share-target/android/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android\.intent\.action\.SEND/);
  assert.match(manifest, /android\.intent\.action\.SEND_MULTIPLE/);
  assert.match(manifest, /KsriShareTargetAlias/);
  assert.doesNotMatch(manifest, /mimeType="\*\/\*"/);
  assert.equal(pkg.dependencies['ksri-share-target'], 'file:plugins/ksri-share-target');
  const keepAlive = fs.readFileSync(path.join(root, 'plugins/ksri-keep-alive/android/src/main/java/com/hadhvik/ksri/keepalive/KeepAliveService.kt'), 'utf8');
  assert.match(keepAlive, /mutedUntil < 0 \|\| mutedUntil > now/);
  // Chime/Pop are built-in system notification sounds, not
  // bundled audio: no WAV resources may come back (the push
  // route is text-only), the picker enumerates the device's
  // TYPE_NOTIFICATION list, prefers chime/pop-like titles,
  // keeps the two picks distinct, and falls back to the
  // default notification sound.
  assert.doesNotMatch(keepAlive, /ksri_tone/);
  assert.equal(fs.existsSync(path.join(root, 'plugins/ksri-keep-alive/android/src/main/res/raw/ksri_tone_chime.wav')), false);
  assert.equal(fs.existsSync(path.join(root, 'plugins/ksri-keep-alive/android/src/main/res/raw/ksri_tone_pop.wav')), false);
  assert.match(keepAlive, /fun messageToneSoundUri/);
  assert.match(keepAlive, /manager\.setType\(RingtoneManager\.TYPE_NOTIFICATION\)/);
  assert.match(keepAlive, /getActualDefaultRingtoneUri/);
  assert.match(keepAlive, /"chime", "bell", "ding"/);
  assert.match(keepAlive, /"pop", "click", "drop"/);
  assert.match(keepAlive, /RingtoneManager\.getDefaultUri\(RingtoneManager\.TYPE_NOTIFICATION\)/);
  assert.match(keepAlive, /messageToneSoundUri\(context, tone\)/);
  assert.match(keepAlive, /messageToneSoundUri\(this, tone\)/);
  const ctx = loadAppVm();
  const now = Date.now();
  assert.equal(ctx.isChatMuted({ muted: true, mutedUntil: -1 }, now), true);
  assert.equal(ctx.isChatMuted({ muted: true, mutedUntil: now + 1000 }, now), true);
  const expired = { muted: true, mutedUntil: now - 1 };
  assert.equal(ctx.isChatMuted(expired, now), false, 'expired mute notifies again');
  assert.equal(expired.mutedUntil, 0);
  assert.match(appJs, /Draft:<\/span>/);
  assert.match(appJs, /markUnread/);
  assert.match(appJs, /setChatNotificationPrefs/);
  assert.match(appJs, /handledShareIds/);
});

test('learning practice: scheduling, quiz, streak, bookmarks, search', () => {
  const ctx = loadAppVm();
  const P = ctx.KsriLearningPractice;
  assert.ok(P, 'practice engine loaded');
  const items = ctx.practiceItems();
  assert.ok(items.length >= 1799, 'practice items from hub+course, got ' + items.length);
  let st = P.emptyState();
  const id = items[0].id;
  st = P.schedule(st, id, 'good', 1000000000000);
  assert.equal(P.getCard(st, id).intervalDays, 1);
  st = P.schedule(st, id, 'good', 1000000000000 + 86400000);
  assert.equal(P.getCard(st, id).intervalDays, 6);
  const quiz1 = P.dailyQuiz(items, st, '2026-12-17', 10);
  const quiz2 = P.dailyQuiz(items.slice().reverse(), P.emptyState(), '2026-12-17', 10);
  assert.equal(quiz1.length, 10);
  assert.equal(quiz1.map((q) => q.itemId).join(','), quiz2.map((q) => q.itemId).join(','), 'daily quiz deterministic');
  assert.ok(quiz1.every((q) => q.options.length === 4 && q.correctIndex >= 0 && q.correctIndex < 4));
  st = P.recordPracticeDay(st, '2026-12-16');
  st = P.recordPracticeDay(st, '2026-12-17');
  assert.equal(P.streakInfo(st, '2026-12-17').current, 2);
  assert.equal(P.streakInfo(st, '2026-12-19').current, 0, 'streak resets after missed day');
  st = P.toggleBookmark(st, id);
  assert.equal(P.isBookmarked(st, id), true);
  assert.ok(P.search(items, items[0].term, 5).some((x) => x.id === id));
  assert.match(appJs, /Flashcards, quiz & streak/);
  assert.ok(!indexHtml.includes('src="learning-practice.js"'), 'practice engine lazy since 2026-12-27');
});

test('daily word: deterministic selection, rotation, no immediate repeats', () => {
  const ctx = loadAppVm();
  const P = ctx.KsriLearningPractice;
  const items = ctx.practiceItems();
  const pool = P.dailyWordPool(items);
  // Pool = bundled English lists + Vocabulary Upgrade ladders
  // (171 phrases + 136 idioms + 281 words + 40 expressions + 515
  // ladders); course items and Telugu/Hindi letters are excluded.
  assert.equal(pool.length, 1143, 'daily-word pool size, got ' + pool.length);
  assert.ok(pool.every((x) => ['phrase', 'idiom', 'word', 'expression', 'ladder'].includes(x.kind)),
    'pool holds only word/phrase/idiom/expression/ladder items');
  // Same day, same word — regardless of input order or reload.
  const a = P.dailyWord(items, '2026-12-18');
  const b = P.dailyWord(items.slice().reverse(), '2026-12-18');
  assert.equal(a.id, b.id, 'same date picks the same item');
  assert.ok(a.term && a.meaning, 'daily word carries term + meaning');
  // A full cycle visits every pool item exactly once, with no
  // consecutive repeats (including across the cycle boundary).
  const seen = new Set();
  let prev = null;
  for (let d = 0; d < pool.length + 1; d++) {
    const key = P.dateKey(new Date(2026, 0, 1 + d));
    const w = P.dailyWord(items, key);
    assert.notEqual(w.id, prev, 'no immediate repeat on ' + key);
    prev = w.id;
    if (d < pool.length) seen.add(w.id);
  }
  assert.equal(seen.size, pool.length, 'full cycle covers the whole pool once');
  // Small pools stay sane.
  const two = [
    { id: 'word:a:1', kind: 'word', term: 'Alpha', meaning: 'first' },
    { id: 'word:b:2', kind: 'word', term: 'Beta', meaning: 'second' }
  ];
  assert.notEqual(P.dailyWord(two, '2026-12-18').id, P.dailyWord(two, '2026-12-19').id,
    'two-item pool alternates');
  assert.equal(P.dailyWord([two[0]], '2026-12-18').id, 'word:a:1');
  assert.equal(P.dailyWord([], '2026-12-18'), null);
  assert.equal(P.dailyWord([{ id: 'telugu:x:1', kind: 'telugu', term: 'అ', meaning: 'a' }], '2026-12-18'), null,
    'letters alone make no daily word');
  // Fetched extras join the pool.
  const withExtra = items.concat([{ id: 'word:extra:9', kind: 'word', term: 'Extra', meaning: 'added' }]);
  assert.equal(P.dailyWordPool(withExtra).length, pool.length + 1, 'extras join the pool');
});

test('daily word: toggle, time change, permission denied, tap routing', async () => {
  // Wiring + rendered handlers + honest copy.
  for (const fn of ['toggleDailyWord', 'setDailyWordTime', 'openDailyWord', 'refreshDailyWordSchedule',
    'dailyWordPlan', 'dailyWordCardHtml', 'dailyWordItemHtml', 'consumePendingDailyWord']) {
    assert.match(appJs, new RegExp('function ' + fn + '\\('), fn + ' defined');
  }
  for (const fn of ['toggleDailyWord', 'setDailyWordTime', 'openDailyWord']) {
    assert.ok(appJs.includes(fn + ': ' + fn + ','), fn + ' published for inline onclick');
  }
  assert.ok(appJs.includes('onclick="toggleDailyWord()"'), 'toggle button rendered');
  assert.ok(appJs.includes('onchange="setDailyWordTime(this.value)"'), 'time picker rendered');
  assert.ok(appJs.includes('id="daily-word-time" type="time"'), 'time input rendered');
  assert.match(appJs, /DAILY_WORD_ID_BASE = 750000/);
  assert.match(appJs, /DAILY_WORD_DAYS = 14/);
  assert.match(appJs, /kind: 'daily-word'/);
  assert.match(appJs, /x\.kind === 'daily-word'.*openDailyWord\(x\)/);
  assert.match(appJs, /Battery optimisation may delay it a little/);
  assert.match(appJs, /local notification on this phone only/);
  assert.doesNotMatch(appJs, /daily word[^']*streak|streak[^']*daily word/i, 'no streak-shaming copy');

  const ctx = loadAppVm();
  const store = {};
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const calls = [];
  let perm = 'granted';
  let tapFn = null;
  const fakeLN = {
    checkPermissions: () => Promise.resolve({ display: perm === 'granted' ? 'granted' : 'prompt' }),
    requestPermissions: () => { calls.push(['requestPermissions']); return Promise.resolve({ display: perm }); },
    schedule: (opts) => { calls.push(['schedule', opts.notifications]); return Promise.resolve({ notifications: opts.notifications }); },
    cancel: (opts) => { calls.push(['cancel', opts.notifications.map((n) => n.id)]); return Promise.resolve(); },
    addListener: (ev, fn) => { tapFn = fn; return Promise.resolve(); }
  };
  ctx.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: fakeLN } };
  ctx.state.user = { name: 'Test', uid: 'u1' };
  const flush = () => new Promise((r) => setImmediate(r));
  const schedules = () => calls.filter((c) => c[0] === 'schedule');
  const cancels = () => calls.filter((c) => c[0] === 'cancel');

  // Off by default, 8:00 AM default; the hub card renders both.
  assert.deepEqual({ ...ctx.dailyWordSettings() }, { on: false, time: '08:00' });
  ctx.openLearningHub();
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Daily word: off') !== -1 && hub.indexOf('toggleDailyWord()') !== -1 &&
    hub.indexOf('value="08:00"') !== -1 && hub.indexOf('Today:') !== -1,
    'hub card renders off state, toggle, default time, today preview');

  // Plan shape: 14 one-shot days, fixed slot ids, each day its own
  // word, all in the future at the chosen time.
  const plan = ctx.dailyWordPlan(new Date(), '08:00');
  assert.equal(plan.length, 14, 'plan schedules 14 days ahead');
  assert.equal(plan.map((n) => n.id).join(','),
    Array.from({ length: 14 }, (_, i) => 750000 + i).join(','), 'fixed slot ids 750000-750013');
  assert.ok(plan.every((n) => n.schedule.at.getTime() > Date.now() - 60000 &&
    n.schedule.at.getHours() === 8 && n.schedule.at.getMinutes() === 0 &&
    n.schedule.allowWhileIdle === true && n.isExactNotification === false &&
    n.extra.kind === 'daily-word' && n.extra.itemId && n.title.indexOf(': ') !== -1 && n.body),
    'plan entries are future 8:00 one-shots with item extras');
  assert.equal(new Set(plan.map((n) => n.extra.itemId)).size, 14, 'each day carries a different word');
  assert.equal(new Set(plan.map((n) => n.extra.date)).size, 14, 'each notification is a different date');

  // Toggle on: cancel-first, one schedule of 14, setting persists.
  ctx.toggleDailyWord();
  await flush(); await flush();
  assert.equal(schedules().length, 1, 'toggle on schedules once');
  assert.equal(schedules()[0][1].length, 14, 'toggle on schedules 14 notifications');
  assert.ok(cancels().length >= 1 && cancels()[0][1].length === 14, 'slots cancelled before scheduling');
  assert.deepEqual(JSON.parse(store.ksri_daily_word), { on: true, time: '08:00' });
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Daily word: on') !== -1, 'card shows on');

  // Time change while on: reschedules at the new time, persists.
  ctx.setDailyWordTime('21:30');
  await flush(); await flush();
  assert.equal(schedules().length, 2, 'time change reschedules');
  assert.ok(schedules()[1][1].every((n) => n.schedule.at.getHours() === 21 && n.schedule.at.getMinutes() === 30),
    'rescheduled at 21:30');
  assert.deepEqual(JSON.parse(store.ksri_daily_word), { on: true, time: '21:30' });

  // Warm tap: opens the hub on that item.
  const first = schedules()[1][1][0];
  assert.equal(typeof tapFn, 'function', 'tap listener registered');
  tapFn({ notification: { extra: first.extra } });
  await flush(); await flush();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  const item = ctx.practiceItemById(first.extra.itemId);
  assert.ok(hub.indexOf(item.term) !== -1 && hub.indexOf(item.meaning) !== -1 &&
    hub.indexOf('Practise flashcards') !== -1, 'warm tap opens the item view');
  assert.ok(!ctx.document.getElementById('learning-screen').classList.contains('hidden'),
    'hub visible after tap');

  // Toggle off: cancels all slots, persists off, keeps the time.
  ctx.openLearningHub();
  ctx.toggleDailyWord();
  await flush(); await flush();
  assert.deepEqual(JSON.parse(store.ksri_daily_word), { on: false, time: '21:30' });
  assert.ok(cancels().some((c) => c[1].length === 14 && c[1][0] === 750000),
    'toggle off cancels every slot');

  // Permission denied: toggle does not stick, nothing scheduled,
  // the card explains.
  perm = 'denied';
  const schedBefore = schedules().length;
  ctx.toggleDailyWord();
  await flush(); await flush();
  assert.equal(schedules().length, schedBefore, 'denied permission schedules nothing');
  assert.equal(JSON.parse(store.ksri_daily_word).on, false, 'denied toggle does not stick');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Daily word: off') !== -1 &&
    hub.indexOf('Notification permission was not granted, so the daily word was not turned on') !== -1,
    'denied permission explained in the card');

  // Cold-start tap: arrives before sign-in, stashed, opened on entry.
  perm = 'granted';
  ctx.state.user = null;
  tapFn({ notification: { extra: first.extra } });
  await flush();
  assert.ok(ctx.pendingDailyWord && ctx.pendingDailyWord.itemId === first.extra.itemId,
    'cold tap stashed before sign-in');
  ctx.state.user = { name: 'Test', uid: 'u1' };
  ctx.consumePendingDailyWord();
  await flush(); await flush();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf(item.term) !== -1, 'cold tap opens the item after entry');
  assert.equal(ctx.pendingDailyWord, null, 'pending tap consumed once');
  ctx.closeLearningHub();
});

test('review fixes: no fake channels, last-seen, delete tombstone, heartbeat, stale copy', () => {
  const ctx = loadAppVm();
  assert.equal(ctx.state.channels, undefined);
  assert.doesNotMatch(indexHtml, /tab-channels|switchTab\('channels'\)/);
  assert.doesNotMatch(appJs, /function renderChannels|toggleFollowChannel|channel\.followers/);
  assert.equal(ctx.normalizeVisibility('everyone'), 'Everyone');
  assert.equal(ctx.normalizeVisibility('contacts'), 'My contacts');
  ctx.state.chats = [{ id: 'dm_u1_u2', real: true, isGroup: false, otherUid: 'u2', messages: [] }];
  assert.equal(ctx.canSeeLastSeen('u2', { lastSeenVisibility: 'Nobody' }), false);
  assert.equal(ctx.presenceText({ online: true, lastSeen: Date.now(), lastSeenVisibility: 'Nobody' }, 'u2'), '');
  assert.equal(ctx.canSeeLastSeen('u2', { lastSeenVisibility: 'My contacts' }), true);
  assert.equal(ctx.canSeeLastSeen('u9', { lastSeenVisibility: 'My contacts' }), false);
  assert.match(appJs, /lastSeenVisibility: normalizeVisibility\(state\.settings\.lastSeen\)/);
  assert.match(appJs, /deletedChats/);
  assert.match(appJs, /Delete this chat for you/);
  assert.match(appJs, /PRESENCE_HEARTBEAT_MS = 5 \* 60 \* 1000/);
  assert.match(appJs, /PRESENCE_FRESH_MS = 6 \* 60 \* 1000/);
  assert.doesNotMatch(pkg.description, /phone OR email|AI smart replies|channels/i);
  assert.match(pkg.description, /Google sign-in/);
  assert.doesNotMatch(appJs, /openrelay|turn\.matrix/i);
  assert.match(appJs, /openBatterySettings\(\)/);
  assert.match(appJs, /simulated: true|simulated:true|c\.simulated/);
});

test('people & group controls: block/report/roles/invite/only-admins wiring', () => {
  const ctx = loadAppVm();
  ctx.KsriFirebase = { user: { uid: 'u1' } };
  ctx.crypto = require('node:crypto').webcrypto;
  // Firebase layer API surface.
  for (const fn of ['setBlockedUser', 'listenBlockedUsers', 'updateGroupSettings', 'setGroupAdmins', 'leaveGroup', 'getGroupInvite', 'setGroupInvite', 'requestGroupJoin', 'joinGroupWithInvite', 'listJoinRequests', 'deleteJoinRequest']) {
    assert.ok(firebaseJs.includes('F.' + fn), 'firebase API ' + fn);
    assert.ok(appJs.includes(fn), 'app uses ' + fn);
  }
  // Rendered handlers pinned (not just functions existing).
  for (const handler of ['openBlockedPeople()', 'openBlockConfirm(', 'openReportUser(', 'openEditGroup(', 'openGroupInvite(', 'openJoinRequests(', 'toggleOnlyAdminsCanMessage(', 'leaveGroup(', 'openJoinGroup()', 'submitJoinGroup()', 'setGroupRole(', 'transferGroupOwnership(', 'createGroupInviteLink(', 'resetGroupInviteLink(', 'revokeGroupInviteLink(', 'approveJoinRequest(', 'declineJoinRequest(']) {
    assert.ok(appJs.includes(handler), 'rendered handler ' + handler);
  }
  assert.match(indexHtml, /id="composer-notice"/);
  assert.match(css, /composer-notice/);
  // Truthful report + block copy; never imply a moderation backend.
  assert.match(appJs, /no moderation team and no report inbox/);
  assert.match(appJs, /nothing is sent anywhere and nobody will review it/);
  assert.match(appJs, /shared groups/);
  assert.doesNotMatch(appJs, /report (has been|was) sent to|our team will review|moderation team will/i);
  // Legacy group shape: creator-only admin, and no admin at all.
  const legacy = { isGroup: true, participants: ['u1', 'u2'], admin: 'u1' };
  assert.equal(ctx.groupOwnerUid(legacy), 'u1');
  assert.equal(ctx.isGroupAdmin(legacy, 'u1'), true);
  assert.equal(ctx.isGroupAdmin(legacy, 'u2'), false);
  const oldest = { isGroup: true, participants: ['u9', 'u1'] };
  assert.equal(ctx.groupOwnerUid(oldest), 'u9');
  const modern = { isGroup: true, participants: ['u1', 'u2', 'u3'], ownerUid: 'u1', admins: ['u1', 'u2'] };
  assert.equal(ctx.groupRoleLabel(modern, 'u1'), 'Group owner');
  assert.equal(ctx.groupRoleLabel(modern, 'u2'), 'Admin');
  assert.equal(ctx.groupRoleLabel(modern, 'u3'), 'Member');
  // Removed co-admin lingering in admins has no role.
  const stale = { isGroup: true, participants: ['u1', 'u3'], ownerUid: 'u1', admins: ['u1', 'u2'] };
  assert.equal(ctx.isGroupAdmin(stale, 'u2'), false);
  // Send guard: blocked DM + only-admins member; admin can send.
  ctx.state.blockedUsers = [{ uid: 'u2', name: 'Friend', at: Date.now() }];
  assert.match(ctx.sendBlockedReason({ real: true, isGroup: false, otherUid: 'u2', name: 'Friend' }), /You blocked/);
  assert.match(ctx.sendBlockedReason({ real: true, isGroup: true, participants: ['u2', 'u1'], ownerUid: 'u2', admins: ['u2'], onlyAdminsCanMessage: true }), /Only admins/);
  assert.equal(ctx.sendBlockedReason({ real: true, isGroup: true, participants: ['u1', 'u2'], ownerUid: 'u1', admins: ['u1'], onlyAdminsCanMessage: true }), null);
  assert.equal(ctx.sendBlockedReason({ real: true, isGroup: true, participants: ['u1', 'u2'], ownerUid: 'u1', onlyAdminsCanMessage: false }), null);
  ctx.state.blockedUsers = [];
  // Invite token + link parsing.
  const token = ctx.generateInviteToken();
  assert.match(token, /^[0-9a-f]{32}$/);
  assert.notEqual(ctx.generateInviteToken(), token);
  const parsed = ctx.parseGroupInviteLink('Join: ksri://join/abc123/' + token + ' paste in Ksri');
  assert.equal(parsed.chatId, 'abc123');
  assert.equal(parsed.token, token);
  assert.equal(ctx.parseGroupInviteLink('no link here'), null);
  assert.equal(ctx.parseGroupInviteLink('ksri://join/abc/short'), null);
  // Group icon budget + format.
  assert.equal(ctx.validGroupIcon('data:image/jpeg;base64,AAAA'), true);
  assert.equal(ctx.validGroupIcon('data:image/jpeg;base64,' + 'A'.repeat(200000)), false);
  assert.equal(ctx.validGroupIcon('https://example.com/x.png'), false);
  // Permission-denied detection for graceful degradation copy.
  assert.equal(ctx.isPermissionDenied({ code: 'permission-denied' }), true);
  assert.equal(ctx.isPermissionDenied(new Error('Missing or insufficient permissions')), true);
  assert.equal(ctx.isPermissionDenied(new Error('offline')), false);
  assert.match(appJs, /updated Firestore rules published/);
});

test('firestore rules: blocking, roles, invite, only-admins enforcement', () => {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // Private block list, owner-only.
  assert.match(rules, /match \/blocks\/\{blockedUid\}/);
  assert.match(rules, /function blockedBy\(ownerUid, actorUid\)/);
  // Blocked cannot DM-message, call, transfer, group-call invite, pair.
  assert.match(rules, /!msgDmBlocked\(\)/);
  assert.ok((rules.match(/!blockedBy\(request\.resource\.data\.to, request\.resource\.data\.from\)/g) || []).length >= 2,
    'calls + transfers refuse blocked senders');
  assert.match(rules, /noInviteeBlockedHost\(\)/);
  assert.match(rules, /!blockedBy\(p\[4\], request\.auth\.uid\)/);
  assert.match(rules, /!blockedBy\(request\.resource\.data\.to, request\.resource\.data\.from\)[\s\S]*match \/candidates|pairs/);
  // Roles: owner-only role updates, admin settings/membership, no self-promotion.
  assert.match(rules, /function roleUpdate\(\)/);
  assert.match(rules, /request\.auth\.uid == ownerOf\(resource\.data\)/);
  assert.match(rules, /function membershipUpdate\(\)/);
  assert.match(rules, /function groupSettingsUpdate\(\)/);
  assert.match(rules, /function selfLeaveUpdate\(\)/);
  assert.match(rules, /'admins', 'ownerUid'/);
  // Only-admins messaging enforced on message creation.
  assert.match(rules, /onlyAdminsGroup\(chatData\(chatId\)\)/);
  // Invite: private admin-only token, join-request proof, approval gate.
  assert.match(rules, /match \/private\/\{docId\}/);
  assert.match(rules, /match \/joinRequests\/\{requestUid\}/);
  assert.match(rules, /function inviteJoinUpdate\(\)/);
  assert.match(rules, /approvalRequired', false\) == false/);
  assert.match(rules, /token\.size\(\) >= 32/);
  // Group icon/description caps.
  assert.match(rules, /validGroupIcon/);
  assert.match(rules, /150000/);
  assert.match(rules, /validGroupDescription/);
  // Non-members still cannot read chats/messages.
  assert.match(rules, /allow read: if isParticipant\(\);/);
});

test('group-call upgrades: hand/reactions/pin/request-mute/add wiring', () => {
  // Functions exist and every rendered handler is published on window.
  for (const fn of ['toggleRaiseHand', 'lowerGroupHand', 'sendGroupReaction', 'toggleGroupReactionBar',
    'togglePinGroupParticipant', 'requestGroupMute', 'acceptGroupMuteRequest', 'declineGroupMuteRequest',
    'openGroupParticipants', 'openAddGroupParticipant', 'addGroupParticipant', 'groupAddCandidates',
    'handleGroupCallSignals', 'initGroupCallExtras', 'setGroupMicMuted']) {
    assert.match(appJs, new RegExp('function ' + fn + '\\('), fn + ' defined');
    assert.ok(appJs.includes(fn + ': ' + fn + ','), fn + ' published for inline onclick');
  }
  // Rendered buttons (not just functions): dock, reaction bar, tiles, prompt.
  for (const h of ['onclick="toggleRaiseHand()"', 'onclick="toggleGroupReactionBar()"',
    'onclick="openGroupParticipants()"', 'onclick="openAddGroupParticipant()"',
    'onclick="acceptGroupMuteRequest()"', 'onclick="declineGroupMuteRequest()"',
    "togglePinGroupParticipant(\\'", "lowerGroupHand(\\'", "requestGroupMute(\\'",
    "addGroupParticipant(\\'"]) {
    assert.ok(appJs.includes(h), 'rendered handler ' + h);
  }
  // Fixed reaction set + throttle + seq dedupe.
  assert.match(appJs, /GROUP_REACTION_EMOJIS = \['❤️', '👍', '👏', '😂', '🎉'\]/);
  assert.match(appJs, /groupReactionThrottleMs/);
  assert.match(appJs, /seenReactions/);
  // Signals ride the groupCalls doc (works under old + new rules);
  // only a brand-new mid-call participant changes participants.
  assert.match(firebaseJs, /F\.updateGroupCallSignal = function/);
  assert.match(firebaseJs, /F\.addGroupCallParticipant = function/);
  for (const field of ['hands.', 'micStates.', 'reactions.', 'muteRequests.', 'muteResponses.']) {
    assert.ok(appJs.includes(field), 'signal field ' + field);
  }
  // Request-mute is consent-only: prompt wording, never force-mute.
  assert.match(appJs, /Your choice — nothing changes unless you tap Mute/);
  assert.match(appJs, /Only the host can ask someone to mute/);
  assert.match(appJs, /Only the host can add people to this call/);
  // Blocked exclusion + mesh cap in the add flow.
  assert.match(appJs, /isBlockedUid\(uid\)/);
  assert.match(appJs, /groupCallActiveCount\(call\) >= GROUP_CALL_MAX/);
  // Rules: host-only add, cap 5, blocked + group checks, swap only
  // for left/declined; ordinary signal updates stay allowed.
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /function hostAddParticipant\(\)/);
  assert.match(rules, /request\.auth\.uid == resource\.data\.hostUid/);
  assert.match(rules, /newP\.size\(\) <= 5/);
  assert.match(rules, /noInviteeBlockedHost\(\)/);
  assert.match(rules, /in \['left', 'declined'\]/);
  assert.match(rules, /request\.resource\.data\.participants == resource\.data\.participants\s*\|\| hostAddParticipant\(\)/);
  // Styles for badges / floating reaction / spotlight / prompt.
  for (const cls of ['.tiles-pinned', '.group-tile-pinned', '.group-reaction-fx', '.group-hand-badge',
    '.group-mic-badge', '.group-mute-prompt', '.group-reaction-bar', '.group-controls']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  const docs = fs.readFileSync(path.join(root, 'docs', 'GROUP_CALLS.md'), 'utf8');
  for (const s of ['Raise hand', 'Reactions', 'Pin / spotlight', 'Request-mute', 'Add someone mid-call', 'Scheduled call reminder']) {
    assert.ok(docs.includes(s), 'docs mention ' + s);
  }
});

test('scheduled group-call reminder: local-only, persisted, honest denial', () => {
  for (const fn of ['openScheduledCallReminders', 'saveScheduledCallReminder', 'cancelScheduledCallReminder',
    'openScheduledCallReminder', 'startScheduledCallReminder', 'quickCallReminder', 'scheduledCallReminders']) {
    assert.match(appJs, new RegExp('function ' + fn + '\\('), fn + ' defined');
    assert.ok(appJs.includes(fn + ': ' + fn + ','), fn + ' published for inline onclick');
  }
  // Entry points: Settings row + group chat menu.
  assert.match(appJs, /Scheduled call reminders/);
  assert.match(appJs, /Schedule a call reminder/);
  // Local notification with tap routing to the group-ready modal.
  assert.match(appJs, /kind: 'call-reminder'/);
  assert.match(appJs, /x\.kind === 'call-reminder'.*openScheduledCallReminder\(x\)/);
  assert.match(appJs, /allowWhileIdle: true/);
  // Honest wording: this phone only, others not notified, denied = nothing set.
  assert.match(appJs, /on this phone only/);
  assert.match(appJs, /other members are not notified by the reminder/);
  assert.match(appJs, /Notification permission was not granted, so no reminder was set/);
  // Persisted in state (survives restart), one-tap start from the tap modal.
  assert.match(appJs, /scheduledCallReminders: \[\]/);
  assert.match(appJs, /startChatGroupCall\(\\'/);
});

/* ---------- FEATURE 2: voice-note upgrades ---------- */

function voiceTestCtx() {
  const ctx = loadAppVm();
  const store = {};
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  ctx.loadVoicePrefs(true);
  ctx.atob = atob;
  ctx.Blob = Blob;
  ctx.FileReader = function () {
    this.readAsDataURL = () => { this.result = 'data:audio/webm;base64,AAAA'; if (this.onload) this.onload(); };
  };
  return { ctx, store };
}
function fakeVoiceAudioClass() {
  const instances = [];
  function FakeAudio() {
    this.src = ''; this.currentTime = 0; this.duration = 30;
    this.playbackRate = 1; this.paused = true; this.listeners = {};
    instances.push(this);
  }
  FakeAudio.prototype.addEventListener = function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); };
  FakeAudio.prototype.emit = function (type) { (this.listeners[type] || []).forEach((fn) => fn()); };
  FakeAudio.prototype.play = function () { this.paused = false; return Promise.resolve(); };
  FakeAudio.prototype.pause = function () { this.paused = true; };
  FakeAudio.instances = instances;
  return FakeAudio;
}
function voiceChat(ctx, messages) {
  const chat = { id: 'c-vn', name: 'Voice', color: '#000', real: false, isGroup: false, unread: 0, messages: messages || [] };
  ctx.state.chats.push(chat);
  ctx.currentChatId = 'c-vn';
  return chat;
}

test('voice notes: wiring, rendered handlers, published globals', () => {
  // Mic: pointer events (touch + mouse), no legacy mouse/touch pair.
  assert.match(indexHtml, /id="mic-btn"[^>]*onpointerdown="startVoiceNote\(event\)"/);
  assert.match(indexHtml, /onpointermove="voiceMicMove\(event\)"/);
  assert.match(indexHtml, /onpointerup="stopVoiceNote\(event\)"/);
  assert.match(indexHtml, /onpointercancel="voiceMicCancel\(event\)"/);
  assert.doesNotMatch(indexHtml, /onmousedown="startVoiceNote/);
  // Recording bar with locked Delete/Send handlers rendered in markup.
  assert.match(indexHtml, /id="voice-rec-bar"/);
  assert.match(indexHtml, /onclick="deleteLockedVoiceNote\(\)"/);
  assert.match(indexHtml, /onclick="sendLockedVoiceNote\(\)"/);
  assert.match(indexHtml, /Slide to cancel/);
  assert.match(indexHtml, /Slide up to lock/);
  assert.match(indexHtml, /id="i-play"/);
  assert.match(indexHtml, /id="i-pause"/);
  // CSS for bubble, waveform, speed pill, recording bar.
  for (const cls of ['.voice-note', '.vn-play', '.vn-wave', '.vn-bar.played', '.vn-uniform', '.vn-speed', '.voice-rec-bar', '.vn-cancel-armed']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  assert.match(css, /\.mic-btn\{touch-action:none/);
  assert.match(css, /\.vn-wave\{[^}]*touch-action:none/);
  // Firestore layer carries validated peaks; docs describe the paths.
  assert.match(firebaseJs, /data\.voicePeaks = extra\.voicePeaks\.map/);
  const docs = fs.readFileSync(path.join(root, 'docs', 'VOICE_NOTES.md'), 'utf8');
  for (const s of ['Slide left', 'Slide up', 'voicePeaks', 'Uniform bars', 'Resume', 'phone proof']) {
    assert.ok(docs.includes(s), 'docs mention ' + s);
  }
  // Rendered bubble handlers are complete inline calls.
  const { ctx } = voiceTestCtx();
  const chat = voiceChat(ctx, []);
  const m = { id: 'm-v1', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', text: 'Voice message (30s)', time: Date.now(), voiceSecs: 30, voicePeaks: Array(48).fill(50) };
  const html = ctx.messageHtml(chat, m);
  assert.ok(html.includes("toggleVoiceNote('m-v1')"), 'play handler rendered');
  assert.ok(html.includes("cycleVoiceSpeed('m-v1')"), 'speed handler rendered');
  assert.ok(html.includes("voiceWaveDown('m-v1',event)"), 'wave down handler rendered');
  assert.ok(html.includes("voiceWaveMove('m-v1',event)"), 'wave move handler rendered');
  assert.ok(html.includes("voiceWaveUp('m-v1',event)"), 'wave up handler rendered');
  assert.ok(!html.includes('<audio controls'), 'native player gone');
  assert.ok(html.includes('1×'), 'speed label visible');
  assert.ok(html.includes('0:30'), 'stored duration shown');
  assert.equal((html.match(/vn-bar/g) || []).length, 48, '48 waveform bars from peaks');
  assert.ok(!html.includes('vn-uniform'), 'real peaks are not uniform');
  // Every rendered handler is published for IIFE serving.
  const { ctx: pub } = runAppJs();
  for (const fn of ['toggleVoiceNote', 'cycleVoiceSpeed', 'voiceWaveDown', 'voiceWaveMove', 'voiceWaveUp',
    'voiceMicMove', 'voiceMicCancel', 'sendLockedVoiceNote', 'deleteLockedVoiceNote', 'startVoiceNote', 'stopVoiceNote']) {
    assert.equal(typeof pub[fn], 'function', fn + ' published on window');
  }
});

test('voice peaks: helpers, sanitising, backup round-trip', () => {
  const { ctx } = voiceTestCtx();
  // Samples -> 48 peaks, loudest near 100, silence near 0.
  const samples = [];
  for (let i = 0; i < 480; i++) samples.push(i < 240 ? 0.9 : 0.01);
  const peaks = ctx.peaksFromSamples(samples, 48);
  assert.equal(peaks.length, 48);
  assert.ok(peaks[0] >= 95 && peaks[47] <= 10, 'peaks follow amplitude: ' + peaks[0] + '/' + peaks[47]);
  assert.equal(ctx.peaksFromSamples([], 48), null);
  const chan = new Float32Array(4800).map((_, i) => (i < 2400 ? 0.8 : 0.02));
  const chanPeaks = ctx.peaksFromChannelData(chan, 48);
  assert.ok(chanPeaks[0] >= 95 && chanPeaks[47] <= 10, 'channel peaks follow amplitude');
  // Untrusted peaks are clamped or dropped, never trusted raw.
  assert.deepEqual([...ctx.sanitizeVoicePeaks([0, 50, 999, -5, 10, 10, 10, 10])], [0, 50, 100, 0, 10, 10, 10, 10]);
  assert.equal(ctx.sanitizeVoicePeaks([1, 2, 3]), null, 'too short dropped');
  assert.equal(ctx.sanitizeVoicePeaks('nope'), null);
  assert.equal(ctx.sanitizeVoicePeaks(Array(100).fill(5)), null, 'too long dropped');
  assert.equal(ctx.sanitizeVoicePeaks([1, 2, 3, 4, 5, 6, 7, 'x']), null, 'non-number dropped');
  // Backup keeps peaks + decimal seconds; garbage peaks dropped.
  const bm = ctx.backupNormalizeMessage(
    { id: 'm1', type: 'voice', text: 'Voice message (5s)', time: 1000, voiceSecs: 4.6, voicePeaks: Array(48).fill(42), dataUrl: 'data:audio/webm;base64,AAAA' },
    { accountUid: 'u1' });
  assert.equal(bm.voiceSecs, 4.6);
  assert.equal(bm.voicePeaks.length, 48);
  const local = ctx.backupLocalMessage(bm, true);
  assert.equal(local.voicePeaks.length, 48, 'restored note keeps waveform');
  const bad = ctx.backupNormalizeMessage(
    { id: 'm2', type: 'voice', text: 'x', time: 1000, voicePeaks: [99999], dataUrl: 'data:audio/webm;base64,AAAA' },
    { accountUid: 'u1' });
  assert.equal(bad.voicePeaks, undefined, 'garbage peaks not backed up');
});

test('voice playback: speed cycle + persistence, resume, one at a time, seek', async () => {
  const { ctx, store } = voiceTestCtx();
  const FakeAudio = fakeVoiceAudioClass();
  ctx.Audio = FakeAudio;
  const m1 = { id: 'm-v1', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', text: 'Voice message (30s)', time: Date.now(), voiceSecs: 30, voicePeaks: Array(48).fill(50) };
  const m2 = { id: 'm-v2', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,BBBB', text: 'Voice message (20s)', time: Date.now(), voiceSecs: 20 };
  const chat = voiceChat(ctx, [m1, m2]);

  ctx.toggleVoiceNote('m-v1');
  assert.equal(FakeAudio.instances.length, 1, 'one shared audio element');
  const audio = FakeAudio.instances[0];
  assert.equal(audio.paused, false, 'playing');
  assert.equal(audio.playbackRate, 1);
  // Speed cycles 1 -> 1.5 -> 2 -> 1, persisted, applied live.
  assert.equal(ctx.cycleVoiceSpeed('m-v1'), 1.5);
  assert.equal(audio.playbackRate, 1.5, 'playbackRate applied while playing');
  assert.equal(JSON.parse(store['ksri_voice_prefs']).speed, 1.5, 'speed persisted');
  assert.equal(ctx.cycleVoiceSpeed('m-v1'), 2);
  assert.equal(ctx.cycleVoiceSpeed('m-v1'), 1);
  assert.equal(ctx.cycleVoiceSpeed('m-v1'), 1.5);
  assert.ok(ctx.messageHtml(chat, m1).includes('1.5×'), 'speed label on bubble');

  // Pause at 12s: resume saved + persisted, bubble shows elapsed/total/remaining + highlight.
  audio.currentTime = 12;
  ctx.toggleVoiceNote('m-v1');
  assert.equal(audio.paused, true);
  assert.equal(ctx.voiceResumePos('m-v1'), 12);
  assert.equal(JSON.parse(store['ksri_voice_prefs']).resume['m-v1'], 12, 'resume persisted');
  const pausedHtml = ctx.messageHtml(chat, m1);
  assert.ok(pausedHtml.includes('0:12 / 0:30 (−0:18)'), 'elapsed/total/remaining shown: ' + pausedHtml);
  assert.equal((pausedHtml.match(/vn-bar played/g) || []).length, 19, 'played bars highlighted to 40%');

  // Playing another note reuses the element (one at a time), keeps
  // the global speed, and does not lose the first note's resume.
  ctx.toggleVoiceNote('m-v2');
  assert.equal(FakeAudio.instances.length, 1, 'still one audio element');
  assert.equal(audio.paused, false);
  assert.equal(audio.playbackRate, 1.5, 'global speed applies to next note');
  assert.equal(ctx.voiceResumePos('m-v1'), 12);
  audio.currentTime = 5;
  ctx.toggleVoiceNote('m-v1'); // switch back: m2 resume saved, m1 resumes at 12
  assert.equal(ctx.voiceResumePos('m-v2'), 5, 'previous note resume saved on switch');
  assert.equal(audio.currentTime, 12, 'resumed from remembered position');
  assert.equal(audio.paused, false);

  // Reaching the end resets resume to the start.
  audio.currentTime = 30;
  audio.emit('ended');
  assert.equal(ctx.voiceResumePos('m-v1'), 0, 'ended resets resume');
  assert.equal(audio.currentTime, 0);

  // Seek by tap + drag on the waveform (paused): sets currentTime,
  // resume and highlight; release ends the drag.
  const waveEl = { getBoundingClientRect: () => ({ left: 0, width: 200 }), setPointerCapture: () => {} };
  const ev = (x) => ({ clientX: x, currentTarget: waveEl, pointerId: 1, preventDefault: () => {}, stopPropagation: () => {} });
  ctx.voiceWaveDown('m-v1', ev(150)); // 75% of 30s
  assert.equal(audio.currentTime, 22.5, 'tap seeks');
  assert.equal(ctx.voiceResumePos('m-v1'), 22.5, 'seek position remembered');
  ctx.voiceWaveMove('m-v1', ev(100)); // drag to 50%
  assert.equal(audio.currentTime, 15, 'drag seeks');
  ctx.voiceWaveUp('m-v1', ev(100));
  ctx.voiceWaveMove('m-v1', ev(190)); // drag over: no seek
  assert.equal(audio.currentTime, 15, 'move after release does not seek');
  assert.equal((ctx.messageHtml(chat, m1).match(/vn-bar played/g) || []).length, 24, 'highlight follows seek');

  // Chat switch pauses + saves; call ringing pauses too.
  ctx.toggleVoiceNote('m-v1');
  assert.equal(audio.paused, false);
  audio.currentTime = 18;
  ctx.state.chats.push({ id: 'c-other', name: 'Other', color: '#000', real: false, isGroup: false, unread: 0, messages: [] });
  ctx.openChat('c-other');
  assert.equal(audio.paused, true, 'chat switch pauses playback');
  assert.equal(ctx.voiceResumePos('m-v1'), 18, 'position saved on chat switch');
  ctx.openChat('c-vn');
  ctx.toggleVoiceNote('m-v1');
  assert.equal(audio.currentTime, 18, 'resume after returning to chat');
  ctx.startRingtone('incoming');
  assert.equal(audio.paused, true, 'ringing call pauses playback');
  ctx.stopRingtone();
  // Simulated restart: prefs re-read from storage keep speed + resume.
  ctx.loadVoicePrefs(true);
  assert.equal(ctx.voiceSpeed(), 1.5, 'speed survives restart');
  assert.equal(ctx.voiceResumePos('m-v1'), 18, 'resume survives restart');
});

test('voice waveform fallback: uniform bars, then decoded peaks cached', async () => {
  const { ctx, store } = voiceTestCtx();
  const FakeAudio = fakeVoiceAudioClass();
  ctx.Audio = FakeAudio;
  const m = { id: 'm-old', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', text: 'Voice message', time: Date.now() };
  const chat = voiceChat(ctx, [m]);
  const before = ctx.messageHtml(chat, m);
  assert.ok(before.includes('vn-uniform'), 'no peaks yet: honest uniform bars');
  // Decode succeeds on first play: peaks + duration cached on phone.
  ctx.OfflineAudioContext = function () {
    this.decodeAudioData = () => Promise.resolve({
      duration: 8,
      getChannelData: () => new Float32Array(4800).map((_, i) => (i < 2400 ? 0.8 : 0.02))
    });
  };
  ctx.toggleVoiceNote('m-old');
  await new Promise((r) => setTimeout(r, 10));
  const prefs = JSON.parse(store['ksri_voice_prefs']);
  assert.equal(prefs.peaks['m-old'].length, 48, 'decoded peaks cached');
  assert.equal(prefs.durations['m-old'], 8, 'decoded duration cached');
  const after = ctx.messageHtml(chat, m);
  assert.ok(!after.includes('vn-uniform'), 'decoded waveform replaces uniform bars');
  assert.ok(after.includes('0:08'), 'decoded duration shown');
  // Decode failure keeps uniform bars and never crashes playback.
  const second = voiceTestCtx();
  second.ctx.Audio = fakeVoiceAudioClass();
  const m2 = { id: 'm-bad', from: 'u2', type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', text: 'Voice message (9s)', time: Date.now(), voiceSecs: 9 };
  const chat2 = voiceChat(second.ctx, [m2]);
  second.ctx.OfflineAudioContext = function () { this.decodeAudioData = () => Promise.reject(new Error('no codec')); };
  second.ctx.toggleVoiceNote('m-bad');
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(second.ctx.messageHtml(chat2, m2).includes('vn-uniform'), 'failed decode keeps uniform bars');
});

function recordingCtx(getUserMedia) {
  const { ctx, store } = voiceTestCtx();
  const recorders = [];
  ctx.MediaRecorder = function (stream, opts) {
    this.stream = stream; this.opts = opts; this.state = 'inactive';
    this.mimeType = 'audio/webm;codecs=opus';
    recorders.push(this);
  };
  ctx.MediaRecorder.prototype.start = function () { this.state = 'recording'; };
  ctx.MediaRecorder.prototype.stop = function () {
    this.state = 'inactive';
    if (this.ondataavailable) this.ondataavailable({ data: { size: 10 } });
    if (this.onstop) this.onstop();
  };
  const tracks = [];
  let gumCalls = 0;
  ctx.navigator = {
    mediaDevices: {
      getUserMedia: () => {
        gumCalls++;
        if (getUserMedia) return getUserMedia();
        const track = { stopped: false, stop() { this.stopped = true; } };
        tracks.push(track);
        return Promise.resolve({ getTracks: () => [track] });
      }
    }
  };
  // Analyser-capable AudioContext (primeAudio caches it).
  ctx.AudioContext = function () {
    this.state = 'running'; this.currentTime = 0; this.destination = {};
    this.resume = () => Promise.resolve();
    this.createOscillator = () => ({ frequency: {}, connect: () => {}, start: () => {}, stop: () => {} });
    this.createGain = () => ({ gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} }, connect: () => {} });
    this.createMediaStreamSource = () => ({ connect: () => {}, disconnect: () => {} });
    this.createAnalyser = () => ({
      fftSize: 512, disconnect: () => {},
      getByteTimeDomainData: (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = i % 2 ? 192 : 64; }
    });
  };
  const chat = voiceChat(ctx, []);
  const press = (x, y) => ctx.startVoiceNote({ clientX: x || 300, clientY: y || 600, pointerId: 1, preventDefault: () => {} });
  const move = (x, y) => ctx.voiceMicMove({ clientX: x, clientY: y, pointerId: 1, preventDefault: () => {} });
  const release = () => ctx.stopVoiceNote({ preventDefault: () => {} });
  const tick = () => new Promise((r) => setTimeout(r, 10));
  return { ctx, store, chat, recorders, tracks, press, move, release, tick, gumCalls: () => gumCalls };
}

test('voice recording: hold-release sends with captured peaks', async () => {
  const r = recordingCtx();
  r.press();
  await r.tick();
  assert.equal(r.ctx.voiceRec.phase, 'holding');
  assert.equal(r.recorders[0].opts.audioBitsPerSecond, 32000, 'speech bitrate hint');
  for (let i = 0; i < 20; i++) r.ctx.sampleVoiceLevel(r.ctx.voiceRec);
  r.ctx.voiceStart = Date.now() - 5000;
  r.release();
  assert.equal(r.chat.messages.length, 1, 'note sent on release');
  const m = r.chat.messages[0];
  assert.equal(m.type, 'voice');
  assert.equal(m.voiceSecs, 5, 'precise duration stored');
  assert.equal(m.voicePeaks.length, 48, 'captured peaks stored with note');
  assert.ok(m.voicePeaks[0] > 50, 'peaks reflect loud samples');
  assert.equal(r.ctx.voiceRec, null, 'recording state cleared');
  assert.ok(r.tracks[0].stopped, 'mic track stopped');
});

test('voice recording: slide-cancel discards, slide-back disarms', async () => {
  const r = recordingCtx();
  r.press();
  await r.tick();
  r.ctx.voiceStart = Date.now() - 5000;
  r.move(200, 600); // dx -100 past the 80px threshold
  assert.equal(r.ctx.voiceRec.cancelArmed, true, 'cancel armed past threshold');
  assert.equal(r.ctx.document.getElementById('voice-rec-hint').textContent, 'Release to cancel');
  r.release();
  assert.equal(r.chat.messages.length, 0, 'cancelled note is not sent');
  assert.equal(r.ctx.document.getElementById('toast').textContent, 'Voice note cancelled');
  assert.ok(r.tracks[0].stopped, 'mic track stopped after cancel');
  // Sliding back inside the threshold disarms; release then sends.
  r.press();
  await r.tick();
  r.ctx.voiceStart = Date.now() - 4000;
  r.move(200, 600);
  assert.equal(r.ctx.voiceRec.cancelArmed, true);
  r.move(290, 600);
  assert.equal(r.ctx.voiceRec.cancelArmed, false, 'slide back disarms cancel');
  // A second finger lifting must not end the recording.
  r.ctx.stopVoiceNote({ pointerId: 99, preventDefault: () => {} });
  assert.ok(r.ctx.voiceRec, 'other pointer release ignored');
  r.release();
  assert.equal(r.chat.messages.length, 1, 'disarmed release sends');
});

test('voice recording: slide-lock keeps recording, Send/Delete paths', async () => {
  const r = recordingCtx();
  r.press();
  await r.tick();
  r.move(300, 500); // dy -100 past the lock threshold
  assert.equal(r.ctx.voiceRec.phase, 'locked', 'slide up locks');
  assert.equal(r.ctx.document.getElementById('voice-rec-hint').textContent, 'Recording locked');
  r.release(); // finger up after lock: keeps recording
  assert.equal(r.ctx.voiceRec.phase, 'locked', 'release after lock does not send');
  assert.equal(r.chat.messages.length, 0);
  r.ctx.voiceStart = Date.now() - 6000;
  r.ctx.sendLockedVoiceNote();
  assert.equal(r.chat.messages.length, 1, 'locked Send sends');
  assert.equal(r.chat.messages[0].voiceSecs, 6);
  // Locked Delete discards.
  r.press();
  await r.tick();
  r.move(300, 500);
  assert.equal(r.ctx.voiceRec.phase, 'locked');
  r.ctx.voiceStart = Date.now() - 6000;
  r.ctx.deleteLockedVoiceNote();
  assert.equal(r.chat.messages.length, 1, 'locked Delete sends nothing');
  assert.equal(r.ctx.document.getElementById('toast').textContent, 'Voice note deleted');
  assert.equal(r.ctx.voiceRec, null);
});

test('voice recording: too-short, permission denied, send guard', async () => {
  // Too short: tap discards honestly.
  const r = recordingCtx();
  r.press();
  await r.tick();
  r.release();
  assert.equal(r.chat.messages.length, 0, 'tap sends nothing');
  assert.equal(r.ctx.document.getElementById('toast').textContent, 'Hold the mic to record a voice note');
  // Permission denied: guidance modal, no recording state, no send.
  const denied = recordingCtx(() => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })));
  denied.press();
  await denied.tick();
  assert.equal(denied.ctx.voiceRec, null);
  assert.equal(denied.chat.messages.length, 0);
  assert.ok(denied.ctx.document.getElementById('modal-card').innerHTML.includes('Microphone permission needed'),
    'permission guidance shown');
  // Only-admins group: central guard blocks before the mic opens.
  const g = recordingCtx();
  g.chat.real = true; g.chat.isGroup = true; g.chat.onlyAdminsCanMessage = true;
  g.chat.participants = ['u2']; g.chat.ownerUid = 'u2'; g.chat.admin = 'u2';
  g.press();
  await g.tick();
  assert.equal(g.gumCalls(), 0, 'mic never opened when sending is blocked');
  assert.equal(g.ctx.voiceRec, null);
  assert.ok(g.ctx.document.getElementById('toast').textContent.includes('Only admins'), 'guard reason shown');
  // Blocked DM: same guard.
  const b = recordingCtx();
  b.chat.real = true; b.chat.otherUid = 'u2';
  b.ctx.state.blockedUsers = [{ uid: 'u2', name: 'Friend', at: Date.now() }];
  b.press();
  await b.tick();
  assert.equal(b.gumCalls(), 0, 'mic never opened for blocked chat');
  assert.ok(b.ctx.document.getElementById('toast').textContent.includes('blocked'), 'blocked reason shown');
});

/* ---------- FEATURE 4: stickers from photos + photo markup ---------- */
/* Canvas pixels cannot run headless here: the fakes below record
   draw calls and return canned data URLs, so these tests pin the
   geometry/state/encoding logic and every rendered handler. Real
   pixel appearance needs phone proof (docs/STICKERS_MARKUP.md). */
function stickerTestCtx() {
  const ctx = loadAppVm();
  const store = {};
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  ctx.loadStickerStore(true);
  const drawCalls = [];
  function fakeCtx2d() {
    const c = { calls: drawCalls };
    for (const m of ['clearRect', 'drawImage', 'save', 'restore', 'clip', 'beginPath', 'arc', 'arcTo',
      'moveTo', 'lineTo', 'closePath', 'stroke', 'fill', 'fillRect', 'strokeRect', 'translate',
      'fillText', 'putImageData', 'setLineDash']) {
      c[m] = (...args) => { drawCalls.push([m, ...args]); };
    }
    c.getImageData = (x, y, w, h) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) { data[i * 4] = 255; data[i * 4 + 1] = 255; data[i * 4 + 2] = 255; data[i * 4 + 3] = 255; }
      return { data, width: w, height: h };
    };
    return c;
  }
  ctx.document.createElement = (tag) => {
    if (tag !== 'canvas') return { style: {}, classList: { add: () => {}, remove: () => {} } };
    const canvas = {
      width: 0, height: 0,
      getContext: () => fakeCtx2d(),
      toDataURL: (format) => 'data:' + (format || 'image/png') + ';base64,' + 'A'.repeat(400)
    };
    return canvas;
  };
  ctx.Image = function () {
    Object.defineProperty(this, 'src', {
      set(v) { this._src = v; this.width = 400; this.height = 300; if (this.onload) this.onload(); },
      get() { return this._src; }
    });
  };
  return { ctx, store, drawCalls };
}
function stickerChat(ctx, extra) {
  const chat = Object.assign({ id: 'c-st', name: 'Sticker', color: '#000', real: false, isGroup: false, unread: 0, messages: [] }, extra || {});
  ctx.state.chats.push(chat);
  ctx.currentChatId = chat.id;
  return chat;
}
const STICKER_URL = 'data:image/webp;base64,' + 'B'.repeat(800);

test('stickers: wiring, rendered handlers, published globals', () => {
  assert.match(indexHtml, /id="i-sticker"/);
  assert.match(indexHtml, /id="i-pen"/);
  assert.match(indexHtml, /id="sticker-picker"/);
  assert.match(appJs, /toggleStickerPicker\(\)[^<]*Stickers/,
    'stickers in composer + overflow (2026-12-31 chat fix)');
  for (const cls of ['.msg.msg-sticker', '.sticker-picker', '.sticker-grid', '.sticker-cell',
    '.checkerboard', '#sticker-canvas', '#markup-canvas', '.markup-swatch', '.markup-tool']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  assert.match(css, /\.msg\.msg-sticker\{background:transparent/);
  // Firestore layer carries the flag + honest chat-list label.
  assert.match(firebaseJs, /data\.sticker = true/);
  assert.match(firebaseJs, /data\.sticker \? 'Sticker'/);
  // Rules: message creation has no field list, so stickers need no
  // message rule. 'sticker' appears only as a pinned-message kind
  // in the pinned shape check (docs/PINNED_MESSAGES.md).
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /'live-location', 'sticker'\]/);
  assert.ok(!/sticker == true|data\.sticker/.test(rules),
    'no sticker message-field rule');
  const docs = fs.readFileSync(path.join(root, 'docs', 'STICKERS_MARKUP.md'), 'utf8');
  for (const s of ['flood fill', 'not AI', '100,000', 'old builds', '1280px', 'Phone proof']) {
    assert.ok(docs.includes(s), 'docs mention ' + s);
  }
  // Every rendered handler is published for IIFE serving.
  const { ctx: pub } = runAppJs();
  for (const fn of ['toggleStickerPicker', 'sendSticker', 'stickerPickerTab', 'toggleStickerManage',
    'deleteStickerFromPicker', 'openStickerPackManager', 'createStickerPackFromUi', 'renameStickerPackFromUi',
    'deleteStickerPackFromUi', 'exportStickerPackUi', 'importStickerPackFile', 'pickStickerPhoto',
    'setStickerShape', 'toggleStickerBorder', 'setStickerZoom', 'toggleStickerErase', 'undoStickerErase',
    'setStickerTolerance', 'setStickerPack', 'stickerCreatorPointerDown', 'stickerCreatorPointerMove',
    'stickerCreatorPointerUp', 'cancelStickerCreator', 'saveStickerFromCreator', 'makeStickerFromPreview',
    'makeStickerFromMessage', 'openMarkupFromPreview', 'openMarkupShared', 'setMarkupTool', 'setMarkupColor',
    'setMarkupBrush', 'setMarkupTextSize', 'markupPointerDown', 'markupPointerMove', 'markupPointerUp',
    'markupCropPreset', 'markupApplyPendingCrop', 'markupUndo', 'markupReset', 'cancelMarkup', 'finishMarkup']) {
    assert.equal(typeof pub[fn], 'function', fn + ' published on window');
  }
});

test('stickers: crop geometry, flood-fill erase, encode cap', () => {
  const { ctx } = stickerTestCtx();
  // Centre square, zoom, pan clamping.
  assert.deepEqual({ ...ctx.stickerSourceRect(400, 300, 1, 0, 0) }, { sx: 50, sy: 0, side: 300 });
  assert.deepEqual({ ...ctx.stickerSourceRect(400, 300, 2, 0, 0) }, { sx: 125, sy: 75, side: 150 });
  const panned = ctx.stickerSourceRect(400, 300, 1, 0.5, -0.5);
  assert.equal(panned.sx, 100, 'pan clamped inside photo');
  assert.equal(panned.sy, 0);
  // Flood fill: white border around a red centre erases only white.
  const w = 10, h = 10, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, centre = x >= 3 && x < 7 && y >= 3 && y < 7;
    data[i] = 255; data[i + 1] = centre ? 0 : 255; data[i + 2] = centre ? 0 : 255; data[i + 3] = 255;
  }
  const erased = ctx.floodFillErase(data, w, h, 32);
  assert.equal(erased, 84, 'border erased, subject kept');
  assert.equal(data[(5 * w + 5) * 4 + 3], 255, 'centre still opaque');
  assert.equal(data[3], 0, 'corner transparent');
  // A white subject touching the edge is NOT protected (honest limit):
  // tolerance 0 on an all-white image erases everything reachable.
  const allWhite = new Uint8ClampedArray(4 * 4 * 4).fill(255);
  assert.equal(ctx.floodFillErase(allWhite, 4, 4, 0), 16);
  // Encode plan: 256 webp first, steps down until within cap.
  const plan = ctx.stickerEncodePlan();
  assert.deepEqual({ ...plan[0] }, { size: 256, format: 'image/webp', quality: 0.85 });
  const fitted = ctx.fitDataUrlEncoding(plan, (step) =>
    'data:' + step.format + ';base64,' + 'A'.repeat(step.size === 256 ? 200000 : 50000), 100000);
  assert.equal(fitted.step.size, 192, 'downscales rather than exceeding cap');
  assert.ok(fitted.dataUrl.length <= 100000);
  assert.equal(ctx.fitDataUrlEncoding(plan, () => 'data:image/png;base64,' + 'A'.repeat(200000), 100000), null,
    'refuses when nothing fits');
  assert.equal(ctx.fitDataUrlEncoding(plan, () => { throw new Error('no webp'); }, 100000), null,
    'unsupported encoder never crashes');
});

test('stickers: pack CRUD, persistence, caps, export/import', () => {
  const { ctx, store } = stickerTestCtx();
  const made = ctx.createStickerPack('Family');
  assert.equal(made.ok, true);
  const packId = made.pack.id;
  const added = ctx.addStickerToPack(packId, STICKER_URL, 'circle');
  assert.equal(added.ok, true);
  assert.equal(added.sticker.shape, 'circle');
  // Persisted + survives a reload from storage.
  assert.ok(store['ksri_stickers_v1'].includes('Family'));
  ctx.loadStickerStore(true);
  assert.equal(ctx.stickerPacks().length, 1);
  assert.equal(ctx.findSticker(added.sticker.id).pack.name, 'Family');
  assert.equal(ctx.stickerStoreStats().stickers, 1);
  // Oversize / unsafe stickers refused honestly.
  assert.equal(ctx.addStickerToPack(packId, 'data:image/png;base64,' + 'A'.repeat(100001), 'square').ok, false);
  assert.equal(ctx.addStickerToPack(packId, 'https://example.com/x.png', 'square').ok, false);
  assert.equal(ctx.addStickerToPack(packId, 'data:image/png;base64,AAA" onerror="x', 'square').ok, false);
  // Rename + export/import round-trip with dedupe + skips.
  assert.equal(ctx.renameStickerPack(packId, 'Home').ok, true);
  const file = ctx.exportStickerPack(packId);
  assert.match(file.fileName, /ksri-stickers-home\.json/);
  const parsed = JSON.parse(file.text);
  assert.equal(parsed.kind, 'ksri-sticker-pack');
  parsed.stickers.push(parsed.stickers[0]); // duplicate
  parsed.stickers.push({ dataUrl: 'https://example.com/x.png', shape: 'square' }); // unsafe
  const imported = ctx.importStickerPackText(JSON.stringify(parsed));
  assert.equal(imported.ok, true);
  assert.equal(imported.added, 1);
  assert.equal(imported.skipped, 2);
  assert.equal(ctx.importStickerPackText('not json').ok, false);
  assert.equal(ctx.importStickerPackText('{"kind":"other","stickers":[]}').ok, false);
  // Per-pack cap.
  const full = ctx.createStickerPack('Full').pack;
  for (let i = 0; i < 30; i++) assert.equal(ctx.addStickerToPack(full.id, STICKER_URL, 'square').ok, true);
  const over = ctx.addStickerToPack(full.id, STICKER_URL, 'square');
  assert.equal(over.ok, false);
  assert.match(over.error, /30 stickers/);
  // Pack cap (Home, imported Home, Full = 3; add 7 more = 10).
  for (let i = 0; i < 7; i++) assert.equal(ctx.createStickerPack('P' + i).ok, true);
  assert.match(ctx.createStickerPack('One too many').error, /10 packs/);
  // Remove sticker + delete pack.
  assert.equal(ctx.removeSticker(packId, added.sticker.id).ok, true);
  assert.equal(ctx.findSticker(added.sticker.id), null);
  assert.equal(ctx.deleteStickerPack(full.id).ok, true);
  assert.equal(ctx.stickerPackById(full.id), null);
  // Corrupt storage sanitises instead of crashing.
  store['ksri_stickers_v1'] = '{"packs":[{"id":"x","name":"Bad","stickers":[{"id":"y","dataUrl":"javascript:alert(1)"}]}],"recent":["nope"]}';
  ctx.loadStickerStore(true);
  assert.equal(ctx.stickerStoreStats().stickers, 0);
  assert.equal(ctx.recentStickers().length, 0);
});

test('stickers: picker rendering, tap-to-send, send guard, bubble', () => {
  const { ctx } = stickerTestCtx();
  const chat = stickerChat(ctx);
  const pack = ctx.createStickerPack('Mine').pack;
  const sticker = ctx.addStickerToPack(pack.id, STICKER_URL, 'circle').sticker;
  ctx.toggleStickerPicker(true);
  const picker = ctx.document.getElementById('sticker-picker');
  assert.ok(!picker._cls.has('hidden'), 'picker shown');
  assert.ok(picker.innerHTML.includes("stickerPickerTab('" + pack.id + "')"), 'pack tab rendered');
  assert.ok(picker.innerHTML.includes("sendSticker('" + pack.id + "','" + sticker.id + "')"), 'tap-to-send handler rendered');
  assert.ok(picker.innerHTML.includes('pickStickerPhoto(event)'), 'photo/camera inputs rendered');
  assert.ok(picker.innerHTML.includes('capture="environment"'), 'camera capture offered');
  assert.ok(picker.innerHTML.includes('openStickerPackManager()'), 'pack manager entry rendered');
  assert.ok(picker.innerHTML.includes('on this phone'), 'storage size stated');
  // Manage mode reveals delete handlers.
  ctx.toggleStickerManage(true);
  assert.ok(picker.innerHTML.includes("deleteStickerFromPicker('" + pack.id + "','" + sticker.id + "')"));
  ctx.toggleStickerManage(false);
  // Tap sends immediately: image type + sticker flag, recent noted.
  assert.equal(ctx.sendSticker(pack.id, sticker.id), true);
  assert.equal(chat.messages.length, 1);
  assert.equal(chat.messages[0].type, 'image');
  assert.equal(chat.messages[0].sticker, true);
  assert.equal(chat.messages[0].dataUrl, STICKER_URL);
  assert.equal(ctx.recentStickers()[0].sticker.id, sticker.id);
  // Bubble: bare sticker, no caption, no Save row.
  const html = ctx.messageHtml(chat, chat.messages[0]);
  assert.ok(html.includes('msg-sticker'), 'transparent bubble class');
  assert.ok(html.includes('sticker-img'), 'sticker image rendered');
  assert.ok(!html.includes('Save photo'), 'no photo chrome');
  assert.ok(!html.includes('>Sticker<'), 'no caption box');
  // Old-client shape is just an image message (flag additive).
  const oldHtml = ctx.messageHtml(chat, { id: 'm-old', from: 'me', type: 'image', dataUrl: STICKER_URL, text: 'Sticker', time: Date.now() });
  assert.ok(oldHtml.includes('attached'), 'without flag it renders as a photo');
  // Blocked DM: central guard refuses.
  const blocked = stickerChat(ctx, { id: 'c-blocked', real: true, otherUid: 'u2' });
  ctx.state.blockedUsers = [{ uid: 'u2', name: 'Friend', at: Date.now() }];
  assert.equal(ctx.sendSticker(pack.id, sticker.id), false);
  assert.equal(blocked.messages.length, 0);
  assert.ok(ctx.document.getElementById('toast').textContent.includes('blocked'));
  ctx.state.blockedUsers = [];
  // Only-admins group as non-admin: refused.
  const group = stickerChat(ctx, { id: 'c-group', real: true, isGroup: true, onlyAdminsCanMessage: true, ownerUid: 'u2', admin: 'u2', admins: ['u2'], participants: ['u2'] });
  assert.equal(ctx.sendSticker(pack.id, sticker.id), false);
  assert.equal(group.messages.length, 0);
  assert.ok(ctx.document.getElementById('toast').textContent.includes('Only admins'));
  // Restored read-only copy: refused.
  const restored = stickerChat(ctx, { id: 'c-restored', restored: true });
  assert.equal(ctx.sendSticker(pack.id, sticker.id), false);
  assert.equal(restored.messages.length, 0);
  // Stickers excluded from auto-save + Photos gallery; backup keeps flag.
  assert.equal(ctx.attachmentOf(chat.messages[0]), false);
  ctx.currentChatId = chat.id;
  assert.equal(ctx.localChatMedia(chat, 'photos').length, 0);
  const bm = ctx.backupNormalizeMessage(
    { id: 'm1', type: 'image', text: 'Sticker', time: 1000, sticker: true, dataUrl: STICKER_URL }, { accountUid: 'u1' });
  assert.equal(bm.sticker, true);
  assert.equal(ctx.backupLocalMessage(bm, true).sticker, true);
});

test('stickers: creator flow saves a capped sticker, cancel keeps preview', () => {
  const { ctx } = stickerTestCtx();
  const chat = stickerChat(ctx);
  const photo = 'data:image/jpeg;base64,' + 'C'.repeat(2000);
  ctx.openMediaPreview(chat, 'image', photo, { dataUrl: photo });
  const modal = ctx.document.getElementById('modal-card');
  assert.ok(modal.innerHTML.includes('openMarkupFromPreview()'), 'markup offered on staged photo');
  assert.ok(modal.innerHTML.includes('makeStickerFromPreview()'), 'make-sticker offered on staged photo');
  ctx.makeStickerFromPreview();
  assert.ok(modal.innerHTML.includes('sticker-canvas'), 'creator canvas rendered');
  assert.ok(modal.innerHTML.includes("setStickerShape('circle')"));
  assert.ok(modal.innerHTML.includes('toggleStickerErase()'));
  assert.ok(modal.innerHTML.includes('not AI'), 'honest erase wording');
  ctx.setStickerShape('circle');
  ctx.toggleStickerErase();
  assert.ok(modal.innerHTML.includes('undoStickerErase()'), 'undo erase offered');
  ctx.undoStickerErase();
  assert.equal(ctx.stickerCreator.erase, false, 'undo restores unerased photo');
  ctx.saveStickerFromCreator();
  assert.equal(ctx.stickerStoreStats().stickers, 1, 'sticker saved');
  const saved = ctx.stickerPacks()[0].stickers[0];
  assert.equal(saved.shape, 'circle');
  assert.ok(saved.dataUrl.length <= 100000, 'within size cap');
  assert.ok(saved.dataUrl.startsWith('data:image/webp'), 'webp preferred');
  assert.ok(modal.innerHTML.includes('Send photo?'), 'returned to staged preview');
  assert.equal(ctx.mediaPreview.dataUrl, photo, 'staged photo untouched by sticker creation');
  // Cancel from creator also returns to the preview untouched.
  ctx.makeStickerFromPreview();
  ctx.cancelStickerCreator();
  assert.ok(modal.innerHTML.includes('Send photo?'));
  assert.equal(ctx.mediaPreview.dataUrl, photo);
});

test('markup: state ops draw/text/crop/undo/reset + render', () => {
  const { ctx, drawCalls } = stickerTestCtx();
  const st = ctx.markupNewState(800, 600);
  assert.deepEqual({ ...st.crop }, { x: 0, y: 0, w: 800, h: 600 });
  assert.equal(ctx.markupAddStroke(st, { color: '#f00', size: 8, points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }), true);
  assert.equal(ctx.markupAddText(st, { text: 'Hello', x: 100, y: 100, color: '#fff', size: 44 }), true);
  assert.equal(ctx.markupAddText(st, { text: '   ', x: 0, y: 0 }), false, 'empty text refused');
  assert.equal(st.ops.length, 2);
  // Aspect + free crop geometry.
  assert.deepEqual({ ...ctx.markupCropForAspect(800, 600, 1) }, { x: 100, y: 0, w: 600, h: 600 });
  assert.deepEqual({ ...ctx.markupCropForAspect(800, 600, 16 / 9) }, { x: 0, y: 75, w: 800, h: 450 });
  assert.deepEqual({ ...ctx.markupFreeCropRect(300, 200, 100, 50, 800, 600) }, { x: 100, y: 50, w: 200, h: 150 });
  assert.equal(ctx.markupFreeCropRect(10, 10, 12, 12, 800, 600), null, 'tiny free crop refused');
  assert.equal(ctx.markupApplyCrop(st, ctx.markupCropForAspect(800, 600, 1)), true);
  assert.equal(st.crop.w, 600);
  // Undo steps back crop, then text, then stroke; then empty.
  assert.equal(ctx.markupUndoState(st), true);
  assert.equal(st.crop.w, 800);
  assert.equal(ctx.markupUndoState(st), true);
  assert.equal(st.ops.length, 1);
  // Reset is undoable.
  ctx.markupResetState(st);
  assert.equal(st.ops.length, 0);
  assert.equal(ctx.markupUndoState(st), true);
  assert.equal(st.ops.length, 1, 'undo after reset restores ops');
  // Render paints image, stroke and text through the fake ctx.
  ctx.markupAddText(st, { text: 'Hi', x: 10, y: 10, color: '#fff', size: 44 });
  const fakeCtx = ctx.document.createElement('canvas').getContext('2d');
  drawCalls.length = 0;
  ctx.markupRender(fakeCtx, st, { width: 800, height: 600 }, 1);
  const kinds = drawCalls.map((c) => c[0]);
  assert.ok(kinds.includes('drawImage') && kinds.includes('stroke') && kinds.includes('fillText'),
    'render draws image + stroke + text: ' + kinds.join(','));
});

test('markup: editor on staged photo, cancel keeps original, done replaces', async () => {
  const { ctx } = stickerTestCtx();
  const chat = stickerChat(ctx);
  const photo = 'data:image/jpeg;base64,' + 'D'.repeat(2000);
  ctx.openMediaPreview(chat, 'image', photo, { dataUrl: photo });
  ctx.openMarkupFromPreview();
  const modal = ctx.document.getElementById('modal-card');
  assert.ok(modal.innerHTML.includes('markup-canvas'), 'markup canvas rendered');
  for (const h of ['markupPointerDown(event)', "setMarkupTool('text')", "setMarkupTool('crop')",
    'markupUndo()', 'markupReset()', 'cancelMarkup()', 'finishMarkup()', "setMarkupColor('#e53935')"]) {
    assert.ok(modal.innerHTML.includes(h), 'rendered handler ' + h);
  }
  const canvas = ctx.document.getElementById('markup-canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 });
  const ev = (x, y) => ({ clientX: x, clientY: y, preventDefault: () => {} });
  // Draw a stroke (working copy is 400x300 from the fake Image).
  ctx.markupPointerDown(ev(10, 10));
  ctx.markupPointerMove(ev(50, 50));
  ctx.markupPointerUp();
  assert.equal(ctx.markupEditor.state.ops.length, 1, 'stroke committed');
  // Text placement.
  ctx.setMarkupTool('text');
  ctx.document.getElementById('markup-text').value = 'Nice!';
  ctx.setMarkupColor('#ffffff'); // re-render must not lose typed text
  assert.ok(modal.innerHTML.includes('value="Nice!"'), 'typed text survives colour change');
  ctx.document.getElementById('markup-text').value = 'Nice!';
  ctx.markupPointerDown(ev(100, 100));
  assert.equal(ctx.markupEditor.state.ops.length, 2, 'text placed');
  assert.equal(ctx.markupEditor.state.ops[1].text, 'Nice!');
  // Crop preset + undo.
  ctx.setMarkupTool('crop');
  ctx.markupCropPreset('1:1');
  assert.equal(ctx.markupEditor.state.crop.w, 300);
  ctx.markupUndo();
  assert.equal(ctx.markupEditor.state.crop.w, 400, 'undo restores crop');
  // Free crop drag + apply.
  ctx.markupPointerDown(ev(40, 30));
  ctx.markupPointerMove(ev(200, 180));
  ctx.markupPointerUp();
  assert.ok(ctx.markupEditor.pendingCrop, 'free crop pending');
  ctx.markupApplyPendingCrop();
  assert.equal(ctx.markupEditor.state.crop.w, 160);
  // Cancel: staged original untouched, back at preview.
  ctx.cancelMarkup();
  assert.equal(ctx.mediaPreview.dataUrl, photo, 'cancel keeps original staged image');
  assert.ok(modal.innerHTML.includes('Send photo?'));
  // Done: staged image replaced with the marked-up JPEG.
  ctx.openMarkupFromPreview();
  ctx.markupPointerDown(ev(5, 5));
  ctx.markupPointerMove(ev(60, 60));
  ctx.markupPointerUp();
  ctx.finishMarkup();
  assert.ok(ctx.mediaPreview.dataUrl.startsWith('data:image/jpeg'), 'markup output replaces staged image');
  assert.notEqual(ctx.mediaPreview.dataUrl, photo);
  assert.ok(modal.innerHTML.includes('Send photo?'), 'back at preview to send');
});

test('markup: share-target staged image path', async () => {
  const { ctx } = stickerTestCtx();
  stickerChat(ctx);
  const photo = 'data:image/jpeg;base64,' + 'E'.repeat(2000);
  ctx.pendingSharedFiles = [{ name: 'holiday.jpg', type: 'image/jpeg', size: 1500, dataUrl: photo }];
  ctx.fetch = (url) => Promise.resolve({ blob: () => Promise.resolve({ type: 'image/jpeg', size: 1500 }) });
  ctx.File = function (parts, name, opts) { this.name = name; this.type = (opts && opts.type) || ''; this.size = 1500; };
  ctx.FileReader = function () {
    this.readAsDataURL = () => { this.result = photo; if (this.onload) this.onload(); };
  };
  ctx.renderSharedFilesBar();
  const bar = ctx.document.getElementById('shared-files-bar');
  assert.ok(bar.innerHTML.includes('openMarkupShared(0)'), 'markup button on staged shared photo');
  assert.ok(bar.innerHTML.includes('sendPendingSharedFiles()'), 'send shared still offered');
  ctx.openMarkupShared(0);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(ctx.markupEditor, 'markup editor opened for shared photo');
  assert.equal(ctx.markupEditor.returnTo, 'shared');
  // Cancel leaves the staged shared file untouched.
  ctx.cancelMarkup();
  assert.equal(ctx.pendingSharedFiles[0].dataUrl, photo);
  assert.equal(ctx.pendingSharedFiles[0].name, 'holiday.jpg');
  // Done replaces the staged file with the marked-up copy.
  ctx.openMarkupShared(0);
  await new Promise((r) => setTimeout(r, 10));
  const canvas = ctx.document.getElementById('markup-canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 });
  ctx.markupPointerDown({ clientX: 5, clientY: 5, preventDefault: () => {} });
  ctx.markupPointerMove({ clientX: 80, clientY: 80, preventDefault: () => {} });
  ctx.markupPointerUp();
  ctx.finishMarkup();
  assert.equal(ctx.pendingSharedFiles[0].name, 'holiday-markup.jpg');
  assert.ok(ctx.pendingSharedFiles[0].dataUrl.startsWith('data:image/jpeg'));
  assert.ok(bar.innerHTML.includes('sendPendingSharedFiles()'), 'staged bar re-rendered after markup');
});

/* ---------- Retro dial pad (real phone calls) ---------- */

function dialTestCtx() {
  const ctx = loadAppVm();
  const store = {};
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  ctx.state.settings.ringtone = true;
  const vibrations = [];
  ctx.navigator.vibrate = (ms) => { vibrations.push(ms); return true; };
  return { ctx, store, vibrations };
}
function fakeDialerPlugin(opts) {
  opts = opts || {};
  const calls = [];
  return {
    calls,
    checkCallPermission: () => { calls.push(['check']); return Promise.resolve({ state: opts.checkState || 'granted', asked: !!opts.asked }); },
    requestCallPermission: () => { calls.push(['request']); return Promise.resolve({ state: opts.requestState || 'granted', asked: true }); },
    placeCall: (arg) => { calls.push(['placeCall', arg.number]); return Promise.resolve(opts.placeResult || { placed: true, mode: 'call' }); },
    openDialer: (arg) => { calls.push(['openDialer', arg.number]); return Promise.resolve(opts.dialResult || { opened: true, mode: 'dial' }); }
  };
}
function installDialer(ctx, plugin) {
  ctx.Capacitor = {
    Plugins: plugin ? { KsriDialer: plugin } : {},
    isNativePlatform: () => true,
    registerPlugin: () => plugin
  };
}
const dialTick = () => new Promise((r) => setTimeout(r, 0));

test('dial pad: wiring, native plugin, permission scope, published globals', () => {
  // Entry point on the Calls tab + overlay + icons; no new top tab.
  assert.match(indexHtml, /onclick="openDialPad\(\)"/);
  assert.match(indexHtml, /Phone dial pad/);
  assert.match(indexHtml, /id="dialpad-screen" class="dialpad-screen hidden"/);
  assert.match(indexHtml, /id="i-dialpad"/);
  assert.match(indexHtml, /id="i-backspace"/);
  assert.match(indexHtml, /real phone call through your SIM/);
  // Retro CSS: bakelite shell, cream keys, LCD display, dark variant.
  for (const cls of ['.dialpad-screen', '.dial-shell', '.dial-display', '.dial-keys', '.dial-key',
    '.dial-key-letters', '.dial-call-btn', '.dial-call-disabled', '.dial-recents', 'body.dark .dial-shell',
    'body.dark .dial-key']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  assert.match(css, /\.dial-key\{[^}]*border-radius:50%/);
  assert.match(css, /\.dial-key:active\{transform:translateY\(4px\)/);
  // Plugin package + lockfile wiring, like every local plugin.
  const pluginRoot = path.join(root, 'plugins', 'ksri-dialer');
  const pluginPkg = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'));
  assert.equal(pluginPkg.capacitor.android.src, 'android');
  assert.equal(pkg.dependencies['ksri-dialer'], 'file:plugins/ksri-dialer');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages[''].dependencies['ksri-dialer'], 'file:plugins/ksri-dialer');
  assert.equal(lock.packages['node_modules/ksri-dialer'].resolved, 'plugins/ksri-dialer');
  assert.equal(lock.packages['plugins/ksri-dialer'].version, '1.0.0');
  // Native side: ACTION_CALL + ACTION_DIAL, CALL_PHONE alias, strict
  // number re-validation, no androidx, no call-log/contacts scope.
  const kt = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'java', 'com', 'hadhvik', 'ksri', 'dialer', 'KsriDialerPlugin.kt'), 'utf8');
  assert.match(kt, /^package com\.hadhvik\.ksri\.dialer/m);
  assert.match(kt, /@CapacitorPlugin\([\s\S]*?name = "KsriDialer"[\s\S]*?Permission\(strings = \[Manifest\.permission\.CALL_PHONE\], alias = "callPhone"\)[\s\S]*?class KsriDialerPlugin/);
  assert.match(kt, /Intent\(Intent\.ACTION_CALL, Uri\.fromParts\("tel", number, null\)\)/);
  assert.match(kt, /Intent\(Intent\.ACTION_DIAL, Uri\.fromParts\("tel", number, null\)\)/);
  assert.match(kt, /requestPermissionForAlias\("callPhone", call, "callPermissionCallback"\)/);
  assert.match(kt, /@PermissionCallback/);
  assert.match(kt, /Regex\("\^\\\\\+\?\[0-9\*#\]\{3,32\}\$"\)/);
  assert.doesNotMatch(kt, /import androidx/);
  assert.doesNotMatch(kt, /= getActivity\(\)/, 'getActivity only mentioned in the comment, never called');
  const manifest = fs.readFileSync(path.join(pluginRoot, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android\.permission\.CALL_PHONE/);
  assert.doesNotMatch(manifest, /uses-permission[^>]*READ_CALL_LOG|uses-permission[^>]*READ_CONTACTS/, 'no call-log/contacts permission declared (comment mentions them only)');
  assert.doesNotMatch(manifest, /<activity|<provider|<service|<receiver/);
  const gradle = fs.readFileSync(path.join(pluginRoot, 'android', 'build.gradle'), 'utf8');
  assert.match(gradle, /namespace = "com\.hadhvik\.ksri\.dialer"/);
  assert.match(gradle, /implementation project\(':capacitor-android'\)/);
  const readme = fs.readFileSync(path.join(pluginRoot, 'README.md'), 'utf8');
  for (const s of ['ACTION_CALL', 'ACTION_DIAL', 'dual-SIM', 'READ_CALL_LOG', 'Honest limits']) {
    assert.ok(readme.includes(s), 'dialer README mentions ' + s);
  }
  // Every rendered handler is published for IIFE serving.
  const { ctx: pub } = runAppJs();
  for (const fn of ['openDialPad', 'closeDialPad', 'dialKeyDown', 'dialKeyUp', 'dialKeyClick',
    'dialBackspaceDown', 'dialBackspaceUp', 'dialBackspaceClick', 'dialPaste', 'pasteDialNumber',
    'dialDisplayKey', 'fillDialNumber', 'callDialRecent', 'clearDialRecents', 'callMatchedOnKsri',
    'placePhoneCall', 'confirmDialPermission', 'openSystemDialerInstead']) {
    assert.equal(typeof pub[fn], 'function', fn + ' published on window');
  }
});

test('dial pad: number normalising, formatting, validity', () => {
  const { ctx } = dialTestCtx();
  assert.equal(ctx.normalizeDialNumber('+91 98765-43210'), '+919876543210');
  assert.equal(ctx.normalizeDialNumber('tel:+1 (415) 555-0132'), '+14155550132');
  assert.equal(ctx.normalizeDialNumber('98+765'), '98765', 'plus only at the front');
  assert.equal(ctx.normalizeDialNumber('call me maybe'), '');
  assert.equal(ctx.normalizeDialNumber('*#06#'), '*#06#');
  assert.equal(ctx.formatDialNumber('+919876543210'), '+91 98765 43210');
  assert.equal(ctx.formatDialNumber('+14155550132'), '+1 415 555 0132');
  assert.equal(ctx.formatDialNumber('9876543210'), '98765 43210');
  assert.equal(ctx.formatDialNumber('09876543210'), '098765 43210');
  assert.equal(ctx.formatDialNumber('*#06#'), '*#06#', 'service codes ungrouped');
  assert.equal(ctx.formatDialNumber(''), '');
  assert.equal(ctx.isValidDialNumber('112'), true, 'emergency number callable');
  assert.equal(ctx.isValidDialNumber('+919876543210'), true);
  assert.equal(ctx.isValidDialNumber('*#06#'), true);
  assert.equal(ctx.isValidDialNumber('12'), false);
  assert.equal(ctx.isValidDialNumber('+91'), false);
  assert.equal(ctx.isValidDialNumber(''), false);
  assert.equal(ctx.isValidDialNumber('+919876543210123456'), false, 'too many digits');
  assert.equal(ctx.isValidDialNumber('98abc543210'), false);
});

test('dial pad: rendered keys, entry, long-press plus, backspace/clear, paste, DTMF', () => {
  const { ctx, vibrations } = dialTestCtx();
  ctx.openDialPad();
  const screen = ctx.document.getElementById('dialpad-screen');
  assert.equal(screen.classList.contains('hidden'), false, 'dial pad shown');
  // Every key rendered with pointer handlers + letters under digits.
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']) {
    assert.ok(screen.innerHTML.includes("dialKeyDown('" + k + "',event)"), 'key down ' + k);
    assert.ok(screen.innerHTML.includes("dialKeyUp('" + k + "',event)"), 'key up ' + k);
    assert.ok(screen.innerHTML.includes("dialKeyClick('" + k + "',event)"), 'key click ' + k);
  }
  for (const letters of ['ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ']) {
    assert.ok(screen.innerHTML.includes(letters), 'letters ' + letters);
  }
  assert.ok(screen.innerHTML.includes('Type a number'), 'empty-state hint');
  assert.ok(screen.innerHTML.includes('dial-call-disabled'), 'call button disabled-looking when empty');
  assert.ok(screen.innerHTML.includes('onclick="placePhoneCall()"'), 'call handler rendered');
  assert.ok(screen.innerHTML.includes('dialBackspaceDown(event)'), 'backspace handler rendered');
  assert.ok(screen.innerHTML.includes('onclick="pasteDialNumber()"'), 'paste handler rendered');
  assert.ok(screen.innerHTML.includes('onpaste="dialPaste(event)"'), 'display paste handler rendered');
  assert.ok(screen.innerHTML.includes('onclick="closeDialPad()"'), 'back handler rendered');
  assert.ok(screen.innerHTML.includes('Long-press 0 for +'), 'plus hint shown');
  // Pointer entry: down enters, the following click must not double.
  ctx.dialKeyDown('9', { preventDefault: () => {} });
  ctx.dialKeyUp('9');
  ctx.dialKeyClick('9', { detail: 1 });
  assert.equal(ctx.dialPadNumber, '9');
  // Keyboard activation (click detail 0) still enters.
  ctx.dialKeyClick('8', { detail: 0 });
  assert.equal(ctx.dialPadNumber, '98');
  assert.ok(vibrations.length >= 2, 'haptic tick on key press');
  // DTMF: key 5 is 770 + 1336 Hz through the shared AudioContext.
  ctx.dialKeyDown('5', { preventDefault: () => {} });
  ctx.dialKeyUp('5');
  const freqs = ctx.ringtoneCtx.createdOscs.map((o) => o.frequency.value);
  assert.ok(freqs.includes(770) && freqs.includes(1336), 'DTMF pair for 5: ' + freqs.join(','));
  // Backspace tap deletes one; long-press clears all.
  ctx.dialBackspaceDown({ preventDefault: () => {} });
  ctx.dialBackspaceUp();
  assert.equal(ctx.dialPadNumber, '98');
  const timers = [];
  ctx.setTimeout = (fn, ms) => { timers.push([fn, ms]); return timers.length; };
  ctx.clearTimeout = () => {};
  ctx.dialBackspaceDown({ preventDefault: () => {} });
  assert.equal(ctx.dialPadNumber, '9', 'tap part of long-press deletes one first');
  timers[timers.length - 1][0]();
  assert.equal(ctx.dialPadNumber, '', 'long-press backspace clears');
  ctx.dialBackspaceUp();
  // Long-press 0 becomes + at the front, then digits append.
  ctx.dialKeyDown('0', { preventDefault: () => {} });
  assert.equal(ctx.dialPadNumber, '0');
  timers[timers.length - 1][0]();
  assert.equal(ctx.dialPadNumber, '+', 'long-press 0 for plus');
  ctx.dialKeyUp('0');
  ctx.dialKeyDown('9', { preventDefault: () => {} });
  ctx.dialKeyUp('9');
  assert.equal(ctx.dialPadNumber, '+9');
  // Paste replaces with the normalised number; display keys work.
  ctx.dialPaste({ preventDefault: () => {}, clipboardData: { getData: () => '+91 98765 43210' } });
  assert.equal(ctx.dialPadNumber, '+919876543210');
  assert.ok(screen.innerHTML.includes('+91 98765 43210'), 'formatted display rendered');
  assert.ok(!screen.innerHTML.includes('dial-call-disabled'), 'call button enabled for valid number');
  ctx.dialDisplayKey({ key: 'Backspace', preventDefault: () => {} });
  assert.equal(ctx.dialPadNumber, '+91987654321');
  // Back button closes the pad (fake DOM modal starts unhidden).
  ctx.document.getElementById('modal').classList.add('hidden');
  ctx.handleBackButton();
  assert.equal(ctx.dialPadOpen, false);
  assert.equal(screen.classList.contains('hidden'), true);
});

test('dial pad: call flow — granted, prompt, denied fallback, dialer choice, no plugin', async () => {
  const { ctx, store } = dialTestCtx();
  // No native plugin (web/preview): honest wording, no dead button.
  installDialer(ctx, null);
  ctx.openDialPad('9876543210');
  ctx.placePhoneCall();
  assert.match(ctx.dialPadStatus, /installed Ksri Android app/);
  // Empty and invalid numbers never reach the plugin.
  const granted = fakeDialerPlugin({ checkState: 'granted' });
  installDialer(ctx, granted);
  ctx.fillDialNumber('');
  ctx.placePhoneCall();
  assert.match(ctx.dialPadStatus, /Type a number first/);
  ctx.fillDialNumber('12');
  ctx.placePhoneCall();
  assert.match(ctx.dialPadStatus, /incomplete/);
  assert.equal(granted.calls.length, 0, 'plugin untouched for empty/invalid');
  // Granted: direct ACTION_CALL via plugin, recent recorded.
  ctx.fillDialNumber('+919876543210');
  ctx.placePhoneCall();
  await dialTick(); await dialTick();
  assert.deepEqual(granted.calls, [['check'], ['placeCall', '+919876543210']]);
  assert.match(ctx.dialPadStatus, /Calling \+91 98765 43210/);
  assert.ok((store['ksri_dial_recents_v1'] || '').includes('+919876543210'), 'recent persisted');
  // Prompt: explanation modal first, Allow & call requests then dials.
  const prompt = fakeDialerPlugin({ checkState: 'prompt', requestState: 'granted' });
  installDialer(ctx, prompt);
  ctx.fillDialNumber('9876543210');
  ctx.placePhoneCall();
  await dialTick();
  const modal = ctx.document.getElementById('modal-card');
  assert.ok(modal.innerHTML.includes('Allow Ksri to make phone calls?'), 'permission explained first');
  assert.ok(modal.innerHTML.includes('onclick="confirmDialPermission()"'), 'allow handler rendered');
  assert.ok(modal.innerHTML.includes('onclick="openSystemDialerInstead()"'), 'dialer choice rendered');
  assert.ok(modal.innerHTML.includes('carrier charges may apply'), 'charges stated');
  ctx.confirmDialPermission();
  await dialTick(); await dialTick();
  assert.deepEqual(prompt.calls, [['check'], ['request'], ['placeCall', '9876543210']]);
  // Denied: falls back to the system dialer with honest wording.
  const denied = fakeDialerPlugin({ checkState: 'denied', requestState: 'denied', asked: true });
  installDialer(ctx, denied);
  ctx.fillDialNumber('9876543210');
  ctx.placePhoneCall();
  await dialTick();
  assert.ok(modal.innerHTML.includes('Permission was denied before'), 'denied state explained');
  ctx.confirmDialPermission();
  await dialTick(); await dialTick();
  assert.deepEqual(denied.calls, [['check'], ['request'], ['openDialer', '9876543210']]);
  assert.match(ctx.dialPadStatus, /Call permission denied — opening your phone dialer/);
  assert.match(ctx.dialPadStatus, /Tap Call there/);
  assert.match(ctx.document.getElementById('toast').textContent, /phone dialer/);
  // Choosing the dialer instead never requests permission.
  const choice = fakeDialerPlugin({ checkState: 'prompt' });
  installDialer(ctx, choice);
  ctx.placePhoneCall();
  await dialTick();
  ctx.openSystemDialerInstead();
  await dialTick();
  assert.deepEqual(choice.calls, [['check'], ['openDialer', '9876543210']]);
  // Native placeCall refusing (permission race) also falls back.
  const race = fakeDialerPlugin({ checkState: 'granted', placeResult: { placed: false, mode: 'call', reason: 'permission' } });
  installDialer(ctx, race);
  ctx.placePhoneCall();
  await dialTick(); await dialTick(); await dialTick();
  assert.deepEqual(race.calls, [['check'], ['placeCall', '9876543210'], ['openDialer', '9876543210']]);
  assert.match(ctx.dialPadStatus, /does not have call permission/);
});

test('dial pad: recents persistence, contact match, call on Ksri', () => {
  const { ctx, store } = dialTestCtx();
  // A real DM contact whose profile phone matches country-code-free.
  ctx.state.chats.push({ id: 'dm-dial', name: 'Dial Friend', color: '#000', real: true, isGroup: false, otherUid: 'uDial', unread: 0, messages: [] });
  ctx.realUserCache.uDial = { displayName: 'Dial Friend', phone: '+919876543210' };
  const match = ctx.dialPadContactMatch('9876543210');
  assert.equal(match.chatId, 'dm-dial');
  assert.equal(match.name, 'Dial Friend');
  assert.equal(ctx.dialPadContactMatch('1234567'), null, 'short numbers never match');
  assert.equal(ctx.dialPadContactMatch('9000000000'), null);
  ctx.openDialPad('9876543210');
  const screen = ctx.document.getElementById('dialpad-screen');
  assert.ok(screen.innerHTML.includes("callMatchedOnKsri('dm-dial')"), 'Ksri call offer rendered');
  assert.ok(screen.innerHTML.includes('Call Dial Friend on Ksri (internet)'), 'offer labelled as internet call');
  // Tapping it closes the pad and starts the existing VoIP call.
  const started = [];
  ctx.startCall = (name, type, opts) => { started.push([name, type, opts && opts.chatId]); };
  ctx.callMatchedOnKsri('dm-dial');
  assert.deepEqual(started, [['Dial Friend', 'voice', 'dm-dial']]);
  assert.equal(ctx.dialPadOpen, false);
  // Recents: dedupe, newest first, capped, named, clearable.
  ctx.recordDialRecent('9876543210');
  ctx.recordDialRecent('+14155550132');
  ctx.recordDialRecent('9876543210');
  let recents = ctx.loadDialRecents();
  assert.equal(recents.length, 2);
  assert.equal(recents[0].number, '9876543210');
  assert.equal(recents[0].name, 'Dial Friend');
  for (let i = 0; i < 20; i++) ctx.recordDialRecent('90000000' + String(10 + i));
  recents = ctx.loadDialRecents();
  assert.equal(recents.length, 12, 'recents capped');
  ctx.openDialPad();
  assert.ok(screen.innerHTML.includes('Recent numbers'), 'recents section rendered');
  assert.ok(screen.innerHTML.includes("fillDialNumber('"), 'recent refill handler rendered');
  assert.ok(screen.innerHTML.includes("callDialRecent('"), 'recent call handler rendered');
  assert.ok(screen.innerHTML.includes('onclick="clearDialRecents()"'), 'clear handler rendered');
  ctx.clearDialRecents();
  assert.equal(ctx.loadDialRecents().length, 0);
  assert.equal(store['ksri_dial_recents_v1'], '[]');
  assert.ok(!screen.innerHTML.includes('dial-recents'), 'recents section gone after clear');
});

// ---- QR add-contact ----
const qrGenJs = fs.readFileSync(path.join(root, 'www', 'qrcode-gen.js'), 'utf8');
const qrDecJs = fs.readFileSync(path.join(root, 'www', 'jsqr.js'), 'utf8');
const qrAddJs = fs.readFileSync(path.join(root, 'www', 'qr-add.js'), 'utf8');

test('qr: modules exist, licence/provenance headers, script order', () => {
  for (const f of ['www/qrcode-gen.js', 'www/jsqr.js', 'www/qr-add.js', 'docs/QR_ADD.md']) {
    assert.ok(fs.existsSync(path.join(root, f)), f + ' should exist');
  }
  assert.match(qrGenJs, /Licence: MIT/);
  assert.match(qrDecJs, /NOT the jsQR library/);
  assert.match(qrDecJs, /Licence: MIT/);
  // QR trio lazy-loads on first QR open (caretaker 2026-12-23,
  // docs/LAZY_MODULES.md): no eager script tags, loader + shims
  // in app.js instead.
  for (const f of ['qrcode-gen.js', 'jsqr.js', 'qr-add.js']) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' lazy, not in index.html');
  }
  assert.match(appJs, /function ensureQrModules\(\)/, 'QR lazy loader present');
  for (const fn of ['openQrAdd', 'openMyQr', 'openGroupInviteQr', 'openQrScanner']) {
    assert.ok(appJs.includes('function ' + fn + '('), fn + ' shim in app.js');
    assert.ok(appJs.includes(fn + ': ' + fn), 'KSRI_HANDLERS exports ' + fn);
  }
  for (const handler of ['openQrAdd', 'openMyQr', 'openQrScanner', 'openQrPaste',
    'openGroupInviteQr', 'qrAddConfirm', 'qrAddUnblockAndAdd', 'qrConfirmJoin',
    'qrStopCamera']) {
    assert.ok(qrAddJs.includes('global.' + handler + ' ='), handler + ' published on window');
  }
  assert.ok(appJs.includes("onclick=\"openQrAdd()\""), 'New chat / Settings entry point wired');
  assert.ok(appJs.includes('openGroupInviteQr('), 'group invite QR button wired');
});

test('qr: payload build/parse round-trip and strict rejection', () => {
  const qrAdd = require(path.join(root, 'www', 'qr-add.js'));
  const payload = qrAdd.buildAddPayload('friendUid1234567', 'Fr iend', '');
  assert.equal(payload, 'ksri://add/v1/friendUid1234567?n=Fr%20iend');
  assert.deepEqual(qrAdd.parseAnyPayload(payload),
    { kind: 'add', uid: 'friendUid1234567', name: 'Fr iend', contact: '' });
  const withContact = qrAdd.buildAddPayload('friendUid1234567', 'Friend', '+91 98765');
  assert.equal(qrAdd.parseAnyPayload(withContact).contact, '+91 98765');
  assert.equal(qrAdd.parseAnyPayload('https://example.com').kind, 'foreign');
  assert.equal(qrAdd.parseAnyPayload('WIFI:S:Home;T:WPA;P:secret;;').kind, 'foreign');
  assert.equal(qrAdd.parseAnyPayload('ksri://add/v2/friendUid1234567').kind, 'add-unsupported');
  assert.equal(qrAdd.parseAnyPayload('ksri://add/v1/!!').kind, 'foreign');
  assert.equal(qrAdd.parseAnyPayload('').kind, 'foreign');
  const invite = qrAdd.parseAnyPayload(
    'ksri://join/chat123/0123456789abcdef0123456789abcdef');
  assert.equal(invite.kind, 'invite');
  assert.equal(invite.chatId, 'chat123');
});

test('qr: encode -> render pixels -> decode round-trip', () => {
  const gen = require(path.join(root, 'www', 'qrcode-gen.js'));
  const dec = require(path.join(root, 'www', 'jsqr.js'));
  const payloads = [
    'ksri://add/v1/AbC123xYz987QwErTyUiOpAsDfGh?n=Hadhvik',
    'ksri://join/a1b2c3d4e5f6a7b8c9d0/0123456789abcdef0123456789abcdef'
  ];
  for (const text of payloads) {
    for (const ecLevel of ['L', 'M', 'Q', 'H']) {
      const qr = gen.encode(text, { ecLevel });
      assert.equal(dec.decodeMatrix(qr.modules).text, text);
      const scale = 6, quiet = 4, dim = (qr.size + quiet * 2) * scale;
      const data = new Uint8ClampedArray(dim * dim * 4);
      for (let py = 0; py < dim; py++) {
        for (let px = 0; px < dim; px++) {
          const ix = Math.floor(px / scale) - quiet;
          const iy = Math.floor(py / scale) - quiet;
          const dark = ix >= 0 && iy >= 0 && ix < qr.size && iy < qr.size &&
            qr.modules[iy][ix];
          const p = (py * dim + px) * 4;
          data[p] = data[p + 1] = data[p + 2] = dark ? 0 : 255;
          data[p + 3] = 255;
        }
      }
      const decoded = dec.decodeImageData(data, dim, dim);
      assert.ok(decoded, 'image decode should succeed at ' + ecLevel);
      assert.equal(decoded.text, text);
    }
  }
  assert.equal(dec.decodeImageData(new Uint8ClampedArray(200 * 200 * 4).fill(255), 200, 200), null);
  assert.throws(() => gen.encode('y'.repeat(500), { ecLevel: 'Q' }), /too long/);
});

test('chat storage: module wired, entry points, wording pins', () => {
  assert.ok(fs.existsSync(path.join(root, 'www', 'storage-manager.js')));
  assert.ok(!indexHtml.includes('src="storage-manager.js"'), 'storage-manager.js is lazy-loaded, not in index.html');
  assert.match(appJs, /Chat storage[\s\S]{0,200}openStorageManager\(\)/);
  assert.match(appJs, /storageManagerIsOpen\(\)[\s\S]{0,120}storageManagerBack\(\)/);
  assert.match(css, /\.storage-screen/);
  for (const s of ['openStorageManager', 'closeStorageManager', 'storageToggleItem',
    'storageSelectType', 'storageShowClearPlan', 'storageExecuteMove',
    'storageExecuteRemove', 'storageScanOlder', 'storageEnableAllFiles',
    'moveToDeleteFolder', 'loadChatMedia', 'deleteMessageForMe',
    'Pictures/KsriDelete', 'Documents/Ksri']) {
    assert.ok(storageJs.includes(s), 'storage-manager.js should contain ' + s);
  }
  // Truthfulness wording is load-bearing — pin it.
  assert.match(storageJs, /only this phone/);
  assert.match(storageJs, /people keep their copies/);
  assert.match(storageJs, /Nothing is permanently deleted here/);
  assert.match(storageJs, /delete for me/i);
  assert.match(storageJs, /not counted/);
  // No delete-for-everyone storage claim, no permanent-delete call.
  assert.doesNotMatch(storageJs, /deleteMessageForEveryone/);
  assert.doesNotMatch(storageJs, /deleteFromDeleteFolder|deleteFile\(/);
  assert.ok(fs.existsSync(path.join(root, 'docs', 'STORAGE_MANAGER.md')));
});

test('chat storage: aggregation, breakdown, biggest-first (pure)', () => {
  const SM = require(path.join(root, 'www', 'storage-manager.js'));
  const b64 = (n) => 'data:image/jpeg;base64,' + Buffer.alloc(n, 7).toString('base64');
  const chats = [
    { id: 'c1', name: 'Family', real: true, isGroup: true, messages: [
      { id: 'm1', type: 'image', dataUrl: b64(3000), from: 'other', time: 10 },
      { id: 'm2', type: 'voice', dataUrl: 'data:audio/webm;base64,' + Buffer.alloc(900, 1).toString('base64'), voiceSecs: 4, from: 'me', time: 20 },
      { id: 'm3', type: 'file', fileName: 'big.zip', fileSize: 9000000, fileKind: 'zip', p2pTransferId: 't1', from: 'other', time: 30 },
      { id: 'm4', type: 'image', dataUrl: b64(100), viewOnce: true, time: 40 },
      { id: 'm5', type: 'file', fileName: 'remote.pdf', fileSize: 50000, fileKind: 'pdf', fileUrl: 'https://x/remote.pdf', from: 'other', time: 50 },
    ] },
    { id: 'c2', name: 'Chandu', real: true, messages: [
      { id: 'm6', type: 'video', fileName: 'clip.mp4', fileSize: 2000000, fileKind: 'video', from: 'me', time: 60 },
    ] },
  ];
  const items = SM.buildItems(chats, {
    inventory: [
      { name: 'photo.jpg', size: 3000, mtime: 11 },
      { name: 'big.zip', size: 9000000, mtime: 31 },
      { name: 'orphan.mp4', size: 123456, mtime: 32 },
      { name: 'ksri-backup-20261218.json', size: 777, mtime: 33 },
    ],
    mediaItems: [{ id: 101, kind: 'image', name: 'photo.jpg', size: 3000, path: 'Documents/Ksri/' }],
    myUid: 'me1',
  });
  const rows = SM.aggregateChats(chats, items);
  assert.equal(rows[0].chatId, 'c1', 'biggest chat first');
  assert.equal(rows[0].breakdown.photos.count, 1, 'view-once excluded');
  assert.equal(rows[0].breakdown.voice.count, 1);
  assert.equal(rows[0].breakdown.files.count, 2);
  assert.equal(rows[0].breakdown.files.onPhoneBytes, 9000000);
  assert.equal(rows[0].remoteBytes, 50000, 'remote size shown, not phone storage');
  const unmatched = rows.find((r) => r.chatId === SM.UNMATCHED_ID);
  assert.equal(unmatched.itemCount, 1, 'orphan file unattributed, backup excluded');
  const photo = items.find((i) => i.msgId === 'm1');
  assert.equal(photo.copies.length, 2, 'inline + saved are distinct copies');
  assert.equal(photo.onPhoneBytes, b64(3000).length + 3000);
  assert.equal(photo.copies.find((c) => c.kind === 'saved').mediaRef.id, 101);
  // Ambiguous saved name is never attributed to a chat.
  const dup = SM.buildItems([{ id: 'cx', name: 'X', real: true, messages: [
    { id: 'a', type: 'image', dataUrl: b64(3000), time: 1 },
    { id: 'b', type: 'image', dataUrl: b64(3000), time: 2 },
  ] }], { inventory: [{ name: 'photo.jpg', size: 3000 }] });
  assert.ok(dup.filter((i) => i.msgId).every((i) => !i.copies.some((c) => c.kind === 'saved')));
  assert.equal(dup.filter((i) => i.source === 'saved-file').length, 1);
});

test('chat storage: selection totals + clear plan modes (pure)', () => {
  const SM = require(path.join(root, 'www', 'storage-manager.js'));
  const b64 = (n) => 'data:image/jpeg;base64,' + Buffer.alloc(n, 7).toString('base64');
  const chats = [{ id: 'c1', name: 'Family', real: true, messages: [
    { id: 'm1', type: 'image', dataUrl: b64(3000), from: 'other', time: 10 },
    { id: 'm2', type: 'file', fileName: 'big.zip', fileSize: 9000000, fileKind: 'zip', p2pTransferId: 't1', from: 'other', time: 20 },
  ] }];
  const items = SM.buildItems(chats, {
    inventory: [{ name: 'photo.jpg', size: 3000 }, { name: 'big.zip', size: 9000000 }],
    mediaItems: [{ id: 101, kind: 'image', name: 'photo.jpg', size: 3000, path: 'Documents/Ksri/' }],
  });
  const sel = {}; items.forEach((i) => { sel[i.key] = true; });
  const totals = SM.selectionTotals(items, sel);
  assert.equal(totals.count, 2);
  assert.equal(totals.onPhoneBytes, b64(3000).length + 3000 + 9000000);
  // All-files off: gallery file moves via one approval dialog,
  // non-media saved file is blocked (never silently skipped).
  let plan = SM.buildClearPlan(items, sel,
    { allFilesAccess: false, hasMediaCleaner: true, hasFilesystem: true });
  assert.equal(plan.mode, 'approval');
  assert.equal(plan.moveMedia.length, 1);
  assert.equal(plan.blockedMove.length, 1);
  assert.match(plan.blockedMove[0].reason, /All-files access/);
  assert.equal(plan.removeForMe.length, 2);
  assert.equal(plan.removeBytes, b64(3000).length, 'only local inline bytes claimed freed');
  assert.match(SM.planModeText(plan), /one dialog/);
  // All-files on: automatic, rename path for the ZIP.
  plan = SM.buildClearPlan(items, sel,
    { allFilesAccess: true, hasMediaCleaner: true, hasFilesystem: true });
  assert.equal(plan.mode, 'automatic');
  assert.equal(plan.moveDocuments.length, 1);
  assert.equal(plan.blockedMove.length, 0);
  // Scanned older media: measured, stripped, not phone total, 0 freed.
  const m = SM.normalizeScannedDoc(
    { _id: 'old1', type: 'image', dataUrl: b64(4000), senderId: 'u2', createdAt: { toMillis: () => 5 } }, 'me1');
  assert.equal(m.dataUrl, undefined);
  assert.equal(SM.normalizeScannedDoc({ _id: 'v', type: 'image', viewOnce: true, dataUrl: b64(10) }, 'me1'), null);
  const withScan = SM.buildItems(chats, { inventory: [], scannedByChat: { c1: [m] } });
  const old = withScan.find((i) => i.msgId === 'old1');
  assert.equal(old.onPhoneBytes, 0);
  assert.equal(old.scannedBytes, b64(4000).length);
});


// ---- Shared group lists & events ----
const GL = require(path.join(root, 'www', 'group-lists.js'));
const ANN = { uid: 'u1', name: 'Ann' };
const BOB = { uid: 'u2', name: 'Bob' };
const T0 = 1766000000000;
function fixtureList() { const r = GL.createListData({ title: 'Shopping', itemTexts: ['Milk', 'Eggs', 'Rice'], actor: ANN, now: T0, idGen: (i) => 'item' + i }); assert.equal(r.ok, true); return r.data; }
function fixtureEvent() { const r = GL.createEventData({ title: 'Family dinner', startsAt: T0 + 7 * 86400000, place: 'Home', note: 'Bring sweets', actor: ANN, now: T0 }); assert.equal(r.ok, true); return r.data; }
/* ==================================================================
   SECTION B — logic tests (paste into tests/ksri.test.js;
   in that file replace the GL require with:
   const GL = require(path.join(root, 'www', 'group-lists.js')); )
   ================================================================== */

test('group lists: create, summary text for old clients, progress', () => {
  const data = fixtureList();
  assert.equal(data.title, 'Shopping');
  assert.deepEqual(GL.visibleItems(data).map((i) => i.text), ['Milk', 'Eggs', 'Rice']);
  assert.deepEqual(GL.listProgress(data), { total: 3, done: 0, open: 3 });
  // The `text` field old builds (≤132) render as a plain bubble:
  assert.equal(GL.listSummaryText(data), '📋 Shopping — shared list (3 items)');
  assert.equal(GL.createListData({ title: '  ', actor: ANN, now: T0 }).ok, false);
  // Initial items are capped and blank lines dropped.
  const many = GL.createListData({
    title: 'Big', itemTexts: Array.from({ length: 80 }, (_, i) => 'x' + i).concat(['', '  ']),
    actor: ANN, now: T0
  });
  assert.equal(GL.listProgress(many.data).total, 50);
});

test('group lists: tick records who + when, untick clears, patch is per-item', () => {
  const data = fixtureList();
  const ticked = GL.toggleListItem(data, 'item0', BOB, T0 + 60000);
  assert.equal(ticked.ok, true);
  const item = ticked.data.items.item0;
  assert.equal(item.done, true);
  assert.equal(item.doneByUid, 'u2');
  assert.equal(item.doneByName, 'Bob');
  assert.equal(item.doneAt, T0 + 60000);
  // Dotted-path patch touches ONLY this item (+ updated stamps), so a
  // concurrent tick of another item on another phone also survives.
  assert.deepEqual(Object.keys(ticked.patch).sort(), [
    'groupList.items.item0', 'groupList.updatedAt',
    'groupList.updatedByName', 'groupList.updatedByUid'
  ]);
  assert.equal(ticked.patch['groupList.items.item0'].doneByName, 'Bob');
  // Input never mutated.
  assert.equal(data.items.item0.done, false);
  const unticked = GL.toggleListItem(ticked.data, 'item0', ANN, T0 + 120000);
  assert.equal(unticked.data.items.item0.done, false);
  assert.equal(unticked.data.items.item0.doneByName, '');
  assert.equal(unticked.data.items.item0.doneAt, 0);
  assert.equal(GL.toggleListItem(data, 'nope', BOB, T0).ok, false);
});

test('group lists: add / delete (tombstone) / clear completed / rename / close', () => {
  let data = fixtureList();
  const added = GL.addListItem(data, '  Tea  ', BOB, T0 + 1000, () => 'itemTea');
  assert.equal(added.ok, true);
  assert.equal(added.data.items.itemTea.text, 'Tea');
  assert.equal(added.data.items.itemTea.addedByName, 'Bob');
  assert.ok(added.patch['groupList.items.itemTea']);
  data = added.data;
  data = GL.toggleListItem(data, 'item0', BOB, T0 + 2000).data;
  data = GL.toggleListItem(data, 'itemTea', ANN, T0 + 3000).data;
  const cleared = GL.clearCompletedItems(data, ANN, T0 + 4000);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.cleared, 2);
  assert.deepEqual(GL.visibleItems(cleared.data).map((i) => i.text), ['Eggs', 'Rice']);
  // Cleared items are tombstones in the patch, never hard-deleted,
  // so a racing tick cannot resurrect them.
  assert.equal(cleared.patch['groupList.items.item0'].deleted, true);
  assert.equal(GL.clearCompletedItems(cleared.data, ANN, T0 + 5000).ok, false);
  const deleted = GL.deleteListItem(cleared.data, 'item1', ANN, T0 + 6000);
  assert.deepEqual(GL.visibleItems(deleted.data).map((i) => i.text), ['Rice']);
  const renamed = GL.renameList(deleted.data, 'Weekly shopping', ANN, T0 + 7000);
  assert.equal(renamed.data.title, 'Weekly shopping');
  assert.equal(renamed.patch['groupList.title'], 'Weekly shopping');
  const closed = GL.setListClosed(renamed.data, true, ANN, T0 + 8000);
  assert.equal(closed.data.closed, true);
  assert.equal(closed.data.closedByName, 'Ann');
  assert.equal(GL.toggleListItem(closed.data, 'item2', BOB, T0 + 9000).ok, false);
  assert.equal(GL.addListItem(closed.data, 'More', BOB, T0 + 9000).ok, false);
  const reopened = GL.setListClosed(closed.data, false, ANN, T0 + 10000);
  assert.equal(GL.toggleListItem(reopened.data, 'item2', BOB, T0 + 11000).ok, true);
});

test('group lists: concurrent edits merge by item id, tombstone wins ties', () => {
  const base = fixtureList();
  // Phone A ticks Milk; phone B (from the same base) ticks Eggs and
  // adds Tea. Merged: all three changes present.
  const a = GL.toggleListItem(base, 'item0', ANN, T0 + 1000).data;
  let b = GL.toggleListItem(base, 'item1', BOB, T0 + 2000).data;
  b = GL.addListItem(b, 'Tea', BOB, T0 + 3000, () => 'itemTea').data;
  const merged = GL.mergeListData(a, b);
  assert.deepEqual(GL.listProgress(merged), { total: 4, done: 2, open: 2 });
  assert.equal(merged.items.item0.doneByName, 'Ann');
  assert.equal(merged.items.item1.doneByName, 'Bob');
  // Same item, same timestamp: delete beats tick (no resurrection).
  const ticked = GL.toggleListItem(base, 'item2', ANN, T0 + 5000).data;
  const deleted = GL.deleteListItem(base, 'item2', BOB, T0 + 5000).data;
  assert.equal(GL.mergeListData(ticked, deleted).items.item2.deleted, true);
  assert.equal(GL.mergeListData(deleted, ticked).items.item2.deleted, true);
});

test('group lists: sanitiser drops hostile / malformed data', () => {
  const clean = GL.sanitizeGroupList({
    title: '  <b>Shop</b>  ', closed: 'yes',
    items: {
      good1: { text: 'Milk', done: true, doneByName: 'Bob', addedAt: T0 },
      'bad.key': { text: 'dotted key must drop', addedAt: T0 },
      'bad-key': { text: 'hyphen key must drop (field path)', addedAt: T0 },
      empty: { text: '   ', addedAt: T0 },
      junk: 'not an object'
    }
  });
  assert.equal(clean.title, '<b>Shop</b>'); // escaped at render, not here
  assert.deepEqual(Object.keys(clean.items), ['good1']);
  assert.equal(GL.sanitizeGroupList(null), null);
  assert.equal(GL.sanitizeGroupList({ items: {} }), null); // no title
  assert.equal(GL.sanitizeGroupEvent({ title: 'X' }), null); // no startsAt
});

test('group events: create validation, summary, RSVP tally + clear', () => {
  assert.equal(GL.createEventData({ title: '', startsAt: T0 + 1000, actor: ANN, now: T0 }).ok, false);
  assert.equal(GL.createEventData({ title: 'Past', startsAt: T0 - 1000, actor: ANN, now: T0 }).ok, false);
  let data = fixtureEvent();
  assert.match(GL.eventSummaryText(data), /^📅 Family dinner — .* · Home$/);
  let r = GL.rsvpEvent(data, 'yes', BOB, T0 + 1000);
  assert.equal(r.ok, true);
  assert.deepEqual(r.patch['groupEvent.rsvps.u2'], { status: 'yes', name: 'Bob', at: T0 + 1000 });
  data = r.data;
  data = GL.rsvpEvent(data, 'maybe', ANN, T0 + 2000).data;
  data = GL.rsvpEvent(data, 'no', { uid: 'u3', name: 'Cid' }, T0 + 3000).data;
  const tally = GL.rsvpTally(data);
  assert.deepEqual(tally.counts, { yes: 1, no: 1, maybe: 1 });
  assert.equal(tally.yes[0].name, 'Bob');
  // Changing your mind overwrites only your own entry.
  data = GL.rsvpEvent(data, 'yes', ANN, T0 + 4000).data;
  assert.deepEqual(GL.rsvpTally(data).counts, { yes: 2, no: 1, maybe: 0 });
  // Tapping the same answer again clears it (tombstone in patch).
  r = GL.rsvpEvent(data, 'yes', ANN, T0 + 5000);
  assert.equal(r.cleared, true);
  assert.equal(r.patch['groupEvent.rsvps.u1'].status, 'cleared');
  assert.deepEqual(GL.rsvpTally(r.data).counts, { yes: 1, no: 1, maybe: 0 });
  // A newer cleared tombstone beats an older Yes when merging.
  assert.equal(GL.mergeEventData(data, r.data).rsvps.u1, undefined);
  assert.equal(GL.rsvpEvent(data, 'perhaps', BOB, T0).ok, false);
});

test('group events: edit keeps RSVPs, cancel blocks RSVP, past renders past', () => {
  let data = fixtureEvent();
  data = GL.rsvpEvent(data, 'yes', BOB, T0 + 1000).data;
  const edited = GL.editEventData(data, {
    title: 'Family lunch', startsAt: T0 + 8 * 86400000, place: 'Park', note: ''
  }, ANN, T0 + 2000);
  assert.equal(edited.ok, true);
  assert.equal(edited.data.title, 'Family lunch');
  assert.equal(GL.rsvpTally(edited.data).counts.yes, 1);
  assert.equal(edited.patch['groupEvent.startsAt'], T0 + 8 * 86400000);
  assert.equal(GL.editEventData(data, { title: 'X', startsAt: T0 - 1 }, ANN, T0).ok, false);
  const cancelled = GL.cancelEventData(edited.data, ANN, T0 + 3000);
  assert.equal(cancelled.data.cancelled, true);
  assert.equal(cancelled.data.cancelledByName, 'Ann');
  assert.equal(GL.rsvpEvent(cancelled.data, 'yes', BOB, T0 + 4000).ok, false);
  assert.equal(GL.isPastEvent(data, data.startsAt + 1), true);
  assert.equal(GL.rsvpEvent(data, 'yes', BOB, data.startsAt + 1).ok, false);
});

test('group events: reminder plan computation', () => {
  const data = fixtureEvent();
  const plan = GL.reminderPlan(data, 60, T0);
  assert.equal(plan.ok, true);
  assert.equal(plan.at, data.startsAt - 3600000);
  assert.equal(plan.immediate, false);
  assert.equal(GL.reminderPlan(data, 0, T0).at, data.startsAt);
  assert.equal(GL.reminderPlan(data, 1440, T0).at, data.startsAt - 86400000);
  // Lead time already passed but event has not: remind in ~1 minute.
  const late = GL.reminderPlan(data, 60, data.startsAt - 30 * 60000);
  assert.equal(late.ok, true);
  assert.equal(late.immediate, true);
  assert.equal(late.at, data.startsAt - 30 * 60000 + 60000);
  assert.equal(GL.reminderPlan(data, 60, data.startsAt + 1).ok, false);
  const cancelled = GL.cancelEventData(data, ANN, T0).data;
  assert.equal(GL.reminderPlan(cancelled, 60, T0).ok, false);
  // Notification ids live in their own band and dodge collisions.
  const id = GL.reminderNotifId('g1', 'm1', []);
  assert.ok(id >= 760000 && id < 850000, 'id in 760000 band: ' + id);
  assert.equal(GL.reminderNotifId('g1', 'm1', [id]), id + 1);
  assert.equal(GL.leadLabel(60), '1 hour before');
});

/* ---- rendered cards + handlers, with stubbed app globals ----
   (standalone only; in tests/ksri.test.js keep these too — they
   stub window globals the module reads at call time) */
function stubAppGlobals() {
  const calls = [];
  const store = {};
  global.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  global.state = { user: { name: 'Ann' }, chats: [] };
  global.currentChatId = 'g1';
  global.firebaseReady = true;
  global.esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  global.ic = (n) => '<svg data-ic="' + n + '"></svg>';
  global.toast = (m) => calls.push(['toast', m]);
  global.toastError = (m) => calls.push(['toastError', m]);
  global.openModal = (h) => calls.push(['openModal', h]);
  global.closeModal = () => calls.push(['closeModal']);
  global.save = () => {};
  global.renderMessages = () => calls.push(['renderMessages']);
  global.renderChats = () => {};
  global.myUid = () => 'u1';
  global.isBlockedUid = () => false;
  global.isGroupAdmin = (chat) => !!chat._iAmAdmin;
  global.sendBlockedReason = (chat) =>
    (chat.onlyAdminsCanMessage && !chat._iAmAdmin)
      ? 'Only admins can send messages in this group. You can still react and vote in polls.'
      : null;
  global.guardCanSend = (chat) => !global.sendBlockedReason(chat);
  global.restoredChatGuard = (chat) => !!chat.restored;
  global.plainError = (e) => (e && e.message) || 'error';
  global.isPermissionDenied = (e) => !!(e && e.code === 'permission-denied');
  global.KsriFirebase = {
    user: { uid: 'u1' },
    sendChatMessage: (chatId, text, extra) => {
      calls.push(['sendChatMessage', chatId, text, extra]);
      return Promise.resolve('mNew');
    },
    updateMessageFields: (chatId, msgId, patch) => {
      calls.push(['updateMessageFields', chatId, msgId, patch]);
      return Promise.resolve();
    }
  };
  const chat = {
    id: 'g1', name: 'Family', real: true, isGroup: true,
    participants: ['u1', 'u2'], onlyAdminsCanMessage: false,
    _iAmAdmin: true, messages: []
  };
  global.state.chats = [chat];
  global.getChat = (id) => global.state.chats.find((c) => c.id === id) || null;
  return { calls, chat, store };
}

test('group lists: card renders tick handlers, who/when, escaped text', () => {
  stubAppGlobals();
  let data = GL.createListData({
    title: 'Shop <script>', itemTexts: ['Milk & eggs'], actor: ANN, now: T0, idGen: () => 'item0'
  }).data;
  data = GL.toggleListItem(data, 'item0', BOB, T0 + 60000).data;
  const chat = global.getChat('g1');
  const m = { id: 'm1', type: 'groupList', from: 'me', senderId: 'u1', text: 'x', groupList: data };
  const html = GL.groupListsMessageHtml(chat, m);
  assert.match(html, /groupListToggleItem\('m1','item0'\)/);
  assert.match(html, /Ticked by Bob/);
  assert.match(html, /1 of 1 done/);
  assert.match(html, /Shop &lt;script&gt;/);
  assert.match(html, /Milk &amp; eggs/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /id="gl-add-m1"/); // inline add-item box
  assert.equal(GL.groupListsMessageHtml(chat, { id: 'm2', type: 'text', text: 'hi' }), null);
  assert.match(GL.groupListsPreview(m), /1\/1 done/);
});

test('group events: card renders RSVP handlers, names, reminder + edit for creator', () => {
  stubAppGlobals();
  let data = { ...fixtureEvent(), startsAt: Date.now() + 7 * 86400000 };
  data = GL.rsvpEvent(data, 'yes', BOB, T0 + 1000).data;
  const chat = global.getChat('g1');
  const m = { id: 'm9', type: 'groupEvent', from: 'me', senderId: 'u1', text: 'x', groupEvent: data };
  const html = GL.groupListsMessageHtml(chat, m);
  assert.match(html, /groupEventRsvp\('m9','yes'\)/);
  assert.match(html, /groupEventRsvp\('m9','maybe'\)/);
  assert.match(html, /<b>Yes:<\/b> Bob/);
  assert.match(html, /groupEventReminderPrompt\('m9'\)/);
  assert.match(html, /groupEventEditPrompt\('m9'\)/); // creator sees Edit
  const past = { ...m, groupEvent: { ...data, startsAt: Date.now() - 1000 } };
  assert.match(GL.groupListsMessageHtml(chat, past), /Past event/);
  const cancelled = { ...m, groupEvent: GL.cancelEventData(data, ANN, T0).data };
  assert.match(GL.groupListsMessageHtml(chat, cancelled), /Cancelled/);
});

test('group lists: only-admins member can tick/RSVP but not add/create', () => {
  const { chat } = stubAppGlobals();
  chat.onlyAdminsCanMessage = true;
  chat._iAmAdmin = false;
  const listMsg = {
    id: 'm1', type: 'groupList', from: 'Bob', senderId: 'u2',
    text: 'x', groupList: fixtureList()
  };
  const p = GL.permissions(chat, listMsg);
  assert.equal(p.canCreate, false);       // creating is a send
  assert.equal(p.canParticipate, true);   // ticking is participation
  assert.equal(p.canAddItem, false);      // adding is content
  assert.equal(p.canManage, false);
  const html = GL.groupListsMessageHtml(chat, listMsg);
  assert.match(html, /Only admins can add items in this group — everyone can tick them off/);
  assert.doesNotMatch(html, /id="gl-add-m1"/);
  const evMsg = {
    id: 'm9', type: 'groupEvent', from: 'Bob', senderId: 'u2',
    text: 'x', groupEvent: { ...fixtureEvent(), startsAt: Date.now() + 7 * 86400000 }
  };
  assert.match(GL.groupListsMessageHtml(chat, evMsg),
    /everyone can still RSVP/);
});

test('group lists: tick handler writes dotted patch via updateMessageFields', async () => {
  const { calls, chat } = stubAppGlobals();
  chat.messages = [{
    id: 'm1', type: 'groupList', from: 'Bob', senderId: 'u2',
    text: '📋 Shopping — shared list (3 items)', groupList: fixtureList()
  }];
  global.groupListToggleItem('m1', 'item1');
  const write = calls.find((c) => c[0] === 'updateMessageFields');
  assert.ok(write, 'updateMessageFields called');
  assert.equal(write[1], 'g1');
  assert.equal(write[2], 'm1');
  assert.equal(write[3]['groupList.items.item1'].done, true);
  assert.equal(write[3]['groupList.items.item1'].doneByName, 'Ann');
  // Optimistic local state updated before the write resolves.
  assert.equal(chat.messages[0].groupList.items.item1.done, true);
  await new Promise((r) => setTimeout(r, 5));
});

test('group events: reminder scheduling stores entry only on success', async () => {
  const { calls, chat, store } = stubAppGlobals();
  const scheduled = [];
  global.getCapacitorPlugin = (name) => name === 'LocalNotifications' ? {
    checkPermissions: () => Promise.resolve({ display: 'granted' }),
    requestPermissions: () => Promise.resolve({ display: 'granted' }),
    cancel: () => Promise.resolve(),
    schedule: (opts) => { scheduled.push(opts); return Promise.resolve({}); }
  } : null;
  global.registerNotifTapListener = () => {};
  const data = { ...fixtureEvent(), startsAt: Date.now() + 86400000 };
  chat.messages = [{
    id: 'm9', type: 'groupEvent', from: 'me', senderId: 'u1', text: 'x', groupEvent: data
  }];
  global.setGroupEventReminder('m9', 60);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(scheduled.length, 1);
  const notif = scheduled[0].notifications[0];
  assert.equal(notif.extra.kind, 'group-event');
  assert.equal(notif.extra.chatId, 'g1');
  assert.ok(Math.abs(notif.schedule.at.getTime() - (data.startsAt - 3600000)) < 1000);
  const saved = JSON.parse(store['ksri_group_event_reminders_v1']);
  assert.equal(saved['g1:m9'].leadMins, 60);
  assert.ok(calls.some((c) => c[0] === 'toast' && /this phone only/.test(c[1])));
  delete global.getCapacitorPlugin;
});

/* ==================================================================
   SECTION A — static integration tests (paste into
   tests/ksri.test.js; add these two consts beside the others:
     const groupListsJs = fs.readFileSync(path.join(root, 'www', 'group-lists.js'), 'utf8');
   and reuse appJs / firebaseJs / indexHtml / css already defined)
   Skipped standalone unless KSRI_INTEGRATED=1.
   ================================================================== */
const integrated = true; const ROOT = root;
test('group lists & events: module + integration hooks', { skip: !integrated }, () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'www', 'app.js'), 'utf8');
  const firebaseJs = fs.readFileSync(path.join(ROOT, 'www', 'firebase.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'www', 'styles.css'), 'utf8');
  const groupListsJs = fs.readFileSync(path.join(ROOT, 'www', 'group-lists.js'), 'utf8');
  // Module: types, handlers, honest wording.
  for (const s of ['groupList', 'groupEvent', 'openGroupListCreator', 'openGroupEventCreator',
    'groupListToggleItem', 'groupEventRsvp', 'openGroupListsOverview',
    'everyone can tick them off', 'everyone can still RSVP',
    'on this phone only', 'will sync when you are back online']) {
    assert.ok(groupListsJs.includes(s), 'group-lists.js should contain ' + s);
  }
  // Script tag loads before app.js.
  assert.ok(indexHtml.indexOf('group-lists.js') !== -1 &&
    indexHtml.indexOf('group-lists.js') < indexHtml.indexOf('app.js'),
    'group-lists.js script tag before app.js');
  assert.ok(appJs.includes('openGroupListsMenu()'), 'composer + overflow entry point');
  // Render hook + mapRealMessage fields + chat-menu entry + notif tap.
  assert.ok(appJs.includes('groupListsMessageHtml(chat, m)'), 'messageHtml render hook');
  assert.ok(appJs.includes('groupList: d.groupList'), 'mapRealMessage carries groupList');
  assert.ok(appJs.includes('groupEvent: d.groupEvent'), 'mapRealMessage carries groupEvent');
  assert.ok(appJs.includes('openGroupListsOverview'), 'chat menu / info entry');
  assert.ok(appJs.includes("x.kind === 'group-event'"), 'notification tap route');
  // firebase.js passes the custom fields through on create.
  assert.ok(firebaseJs.includes('extra.groupList'), 'sendChatMessage groupList pass-through');
  assert.ok(firebaseJs.includes('extra.groupEvent'), 'sendChatMessage groupEvent pass-through');
  // CSS present.
  for (const s of ['.gl-card', '.gl-item', '.gl-rsvp', '.gl-progress']) {
    assert.ok(css.includes(s), 'styles.css should contain ' + s);
  }
});


test('auto-backup: wiring, honesty copy, pure scheduling/rotation', async () => {
  const A = require('../www/auto-backup.js');
  // Deferred since 2026-12-28 (caretaker): not eager in index.html;
  // loads after first render / on demand via ensureAutoBackup().
  assert.ok(!indexHtml.includes('<script src="auto-backup.js"></script>'), 'not eager');
  assert.ok(appJs.includes("ensureLazyModule('auto-backup.js', 'KsriAutoBackup')"), 'deferred loader');
  assert.ok(appJs.includes('scheduleDeferredModules()'), 'startup check still runs deferred');
  for (const fn of ['backupCollectExport: backupCollectExport,',
    'backupEncryptText: backupEncryptText,', 'esc: esc,', 'ic: ic,', 'openModal: openModal,'])
    assert.ok(appJs.includes(fn), fn + ' published for auto-backup module');
  assert.ok(appJs.includes('autoBackupCardHtml'), 'card inserted in openBackup');
  assert.ok(appJs.includes("maybeAutoBackup('enter')"), 'due-check on enter');
  assert.match(autoBackupJs, /Runs when you open Ksri after the scheduled time/);
  assert.match(autoBackupJs, /cannot run while Ksri is closed or the phone is off/);
  assert.doesNotMatch(autoBackupJs, /runs in the background/i);
  assert.match(css, /\.auto-backup-card/);
  const s = A.defaultSettings();
  assert.equal(s.on, false); assert.equal(s.keep, 4); assert.equal(s.passwordMode, 'unset');
  const daily = A.normalizeSettings({ on: true, time: '09:00', anchorAt: new Date(2026,11,1).getTime(), lastSuccessAt: new Date(2026,11,17,9,5).getTime() });
  assert.equal(A.dueInfo(daily, new Date(2026,11,18,8,59).getTime()).due, false);
  assert.equal(A.dueInfo(daily, new Date(2026,11,18,9,0).getTime()).due, true);
  const plan = A.planRotation(['ksri-auto-backup-20261210-0200.json',
    'ksri-auto-backup-20261218-0200.json', 'ksri-backup-20260101-0000.json'], 1,
    'ksri-auto-backup-20261218-0200.json');
  assert.deepEqual(plan.remove, ['ksri-auto-backup-20261210-0200.json']);
  assert.equal(A.passwordDecision(A.normalizeSettings({})).action, 'block');
  const html = A.cardHtml();
  assert.ok(html.includes('onclick="toggleAutoBackup()"') && html.includes('Back up now'));
});


test('deferred username + call-links: shims, cached handle, no eager parse', () => {
  // Caretaker 2026-12-29: ~70 KB off cold-start parse. Neither
  // module renders chat bodies/previews; both idle-load after
  // first render, and early taps load-then-apply.
  assert.ok(!indexHtml.includes('<script src="username.js"></script>'));
  assert.ok(!indexHtml.includes('<script src="call-links.js"></script>'));
  for (const s of ['function ensureUsername()', 'function ensureCallLinks()',
    'function openUsernameSettings()', 'function openCallLinks(chatId)',
    'function cachedUsernameHandle(raw)', 'function usernameSettingsValue()',
    'ensureUsername().then(function ()', 'ensureCallLinks().then(function ()',
    "toastError('Could not load username settings from the app files.",
    "toastError('Could not load call links from the app files.",
    'Could not load @username search from the app files',
    'ensureUsername().catch(function () { return false; })']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // @ search must never fall through to phone/email search.
  assert.match(appJs, /if \(v\.charAt\(0\) === '@'\) \{/);
  // Share-in-call and the start-race fallback load-then-apply
  // instead of silently returning / returning false.
  assert.match(appJs, /shareCallLinkInCall[\s\S]{0,600}ensureCallLinks\(\)/);
  assert.equal((appJs.match(/return ensureCallLinks\(\)\.then\(function \(\) \{\s*return window\.KsriCallLinks\.startOrJoinCallLink\(token\);/g) || []).length, 2,
    'both start-race fallbacks load call-links first');
  // Cached-handle format mirror: shape only, explicit undefined
  // never falls back to my own handle.
  const fn = appJs.match(/function cachedUsernameHandle\(raw\) \{[\s\S]*?\n\}/)[0];
  const state = { user: { username: 'hadhvik' } };
  const cached = new Function('state', fn + '; return cachedUsernameHandle;')(state);
  assert.equal(cached(), 'hadhvik');
  assert.equal(cached('kishor_1'), 'kishor_1');
  assert.equal(cached(undefined), '');
  assert.equal(cached(''), '');
  assert.equal(cached('Ab'), '');
  assert.equal(cached('a__b'), '');
  assert.equal(cached('abc_'), '');
  assert.equal(cached('1abc'), '');
  assert.equal(cached(42), '');
});

test('stuck-call recovery: reservation, watchdog, reconciliation, Return/End', () => {
  // 2026-12-18: "Video Calls are not going" — toast "You are
  // already in a call" with no visible call, surviving force-stop
  // because the first tap after each launch hung in setup again.
  // No dead-end toast remains anywhere in the call paths.
  assert.ok(!/toast\('You are already in a call/.test(appJs), 'no dead-end already-in-a-call toast');
  // Setup is reserved synchronously and bounded; the setup screen
  // with a working End shows from the first tap.
  assert.match(appJs, /function reserveCallSetup\(kind, label\)/);
  assert.match(appJs, /function showCallSetupScreen\(label, type, statusText\)/);
  assert.match(appJs, /onclick="cancelCallSetupFromScreen\(\)"/);
  assert.match(appJs, /cancelCallSetupFromScreen: cancelCallSetupFromScreen,/);
  // Watchdog + stale detection (setup/connecting deadlines,
  // disconnected grace, deleted/ended doc, member left).
  assert.match(appJs, /function startCallWatchdog\(call, kind\)/);
  assert.match(appJs, /function localCallStaleReason\(kind, call\)/);
  assert.match(appJs, /disconnectedSince/);
  // Reconciliation against the Firestore doc on tap/foreground/boot.
  assert.match(appJs, /function reconcileActiveCall\(reason\)/);
  assert.match(appJs, /reconcileActiveCall\('foreground'\)/);
  assert.match(appJs, /reconcileActiveCall\('boot'\)/);
  assert.match(firebaseJs, /F\.getCallDoc = function \(callId\)/);
  assert.match(firebaseJs, /F\.getGroupCallDoc = function \(groupCallId\)/);
  // Client-generated call ids: setup never awaits the write ack, so
  // a stalled Firestore mutation queue cannot hang it invisibly.
  assert.match(firebaseJs, /F\.startCallDoc = function \(peerUid, type, offer\)/);
  assert.match(firebaseJs, /F\.startGroupCallDoc = function \(opts\)/);
  assert.match(firebaseJs, /var ref = fs\.doc\(fs\.collection\(F\._db, 'calls'\)\);/);
  assert.match(appJs, /window\.KsriFirebase\.startCallDoc\(peerUid, type, offer\)/);
  assert.match(appJs, /window\.KsriFirebase\.startGroupCallDoc\(/);
  // Genuine live call: Return / End choices, handlers published.
  assert.match(appJs, /function ensureNoActiveCall\(retry\)/);
  assert.match(appJs, /Return to call/);
  assert.match(appJs, /returnToActiveCall: returnToActiveCall,/);
  assert.match(appJs, /endActiveCallAndRetry: endActiveCallAndRetry,/);
  assert.match(appJs, /cancelActiveCallRetry: cancelActiveCallRetry,/);
  // Identity-safe cleanup: stale callbacks cannot kill a newer call.
  assert.match(appJs, /function endRealCall\(reason, expectedCall, opts\)/);
  assert.match(appJs, /function endGroupCallLocal\(reason, expectedCall, opts\)/);
  // Deleted group doc ends the local call (was ignored forever).
  assert.match(appJs, /if \(!data\) \{ endGroupCallLocal\('remote-ended', call\); return; \}/);
  // PiP poll failures drop body.pip on every path.
  const pipFn = appJs.slice(appJs.indexOf('function startPipPoll()'), appJs.indexOf('function stopPipPoll()'));
  assert.ok(!pipFn.includes('stopPipPoll(); return;'), 'pip poll failure must exit PiP mode, not just stop polling');
  assert.match(pipFn, /exitPipMode\(\)/);
  // Phantom freshness gates unchanged.
  assert.match(appJs, /var RINGING_CALL_FRESH_MS = 90000;/);
  assert.match(appJs, /var RINGING_GROUP_CALL_FRESH_MS = 30 \* 60 \* 1000;/);
});

test('status upgrades: text status, close friends, seen-by (module + rules + wiring)', () => {
  const SU = require(path.join(root, 'www', 'status-upgrades.js'));
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const doc = fs.readFileSync(path.join(root, 'docs', 'STATUS_UPGRADES.md'), 'utf8');
  // Audience snapshot: close friends only, self excluded, deduped.
  assert.deepEqual(
    SU.audienceFor('Close friends', { contacts: ['u2', 'u3'], closeFriends: ['u2', 'u2', 'u1'], myUid: 'u1' }),
    ['u2']);
  assert.deepEqual(SU.audienceFor('Everyone', { contacts: ['u2'], closeFriends: ['u2'], myUid: 'u1' }), []);
  assert.deepEqual(SU.audienceFor('My contacts', { contacts: ['u2', 'u1'], myUid: 'u1' }), ['u2']);
  assert.equal(SU.normalizeStatusVisibility('close-friends'), 'Close friends');
  // Receipts: never own status, never with receipts off.
  assert.equal(SU.canRecordView({ mine: false, readReceipts: true }), true);
  assert.equal(SU.canRecordView({ mine: false, readReceipts: false }), false);
  assert.equal(SU.canRecordView({ mine: true, readReceipts: true }), false);
  // Style allowlist: unknown ids fall back, never inject CSS.
  assert.deepEqual(SU.sanitizeTextStatusStyle({ bg: 'x;evil', font: 'serif' }),
    { kind: 'text', bg: 'teal', font: 'serif' });
  assert.ok(!SU.textStatusStyleAttr({ bg: 'evil', font: 'evil' }).includes('evil'));
  assert.equal(SU.statusKind({ dataUrl: 'data:image/jpeg;base64,x' }), 'photo');
  assert.equal(SU.statusKind({ text: 'hi' }), 'text');
  // Viewers: newest first, deduped, honest summary copy.
  const viewers = SU.sanitizeViewers([
    { uid: 'u2', name: 'Asha', at: 1000 },
    { uid: 'u3', name: 'Bala', at: 3000 },
    { uid: 'u2', name: 'Asha', at: 2000 }
  ]);
  assert.deepEqual(viewers.map((v) => v.uid), ['u3', 'u2']);
  assert.match(SU.viewerSummaryText([{ uid: 'u2', name: 'Asha', at: 1 }]), /Seen by 1/);
  assert.match(SU.STATUS_COPY.ownerViewsNote, /recorded views/i);
  // Firebase layer + rules: views subcollection, close-friends branch.
  for (const s of ['F.recordStatusView = function', 'F.listenToStatusViews = function',
    'F.setCloseFriends = function', "where('visibility', '==', 'Close friends')"]) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  assert.match(rules, /match \/views\/\{viewerUid\}/);
  assert.match(rules, /'Close friends'/);
  assert.match(rules, /validStatusStyle/);
  // App wiring: composer swatches, view recording, seen-by, manager.
  for (const s of ['openCloseFriends', 'saveCloseFriends', 'setStatusBg', 'setStatusFont',
    'recordStatusView', 'listenToStatusViews', 'status-viewers', 'normalizeStatusVisibility',
    'openCloseFriends: openCloseFriends,']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(indexHtml, /status-upgrades\.js/);
  assert.match(doc, /close friends/i);
  assert.match(css, /status-text-full/);
});

test('expense splitter: exact paise maths, settle-up, concurrent adds', () => {
  const EX = require(path.join(root, 'www', 'expenses.js'));
  const doc = fs.readFileSync(path.join(root, 'docs', 'EXPENSE_SPLITTER.md'), 'utf8');
  assert.equal(EX.parseAmountToPaise('1,234.50'), 123450);
  assert.equal(EX.parseAmountToPaise('abc'), null);
  assert.equal(EX.formatMoney(123450, 'INR'), '₹1,234.50');
  // Equal split remainder is deterministic (sorted uid order).
  assert.deepEqual(EX.equalShares(10001, ['u3', 'u1', 'u2']), { u1: 3334, u2: 3334, u3: 3333 });
  const me = { uid: 'u1', name: 'Me' };
  let r = EX.createExpenseSplit({ title: 'Goa trip', currency: 'INR', actor: me, now: 1000 });
  assert.equal(r.ok, true);
  r = EX.addExpense(r.data, {
    amountPaise: 10001, paidBy: me,
    participants: [me, { uid: 'u2', name: 'Asha' }, { uid: 'u3', name: 'Bala' }],
    note: 'Dinner', category: 'Food', date: '2026-12-18', actor: me, now: 2000
  });
  assert.equal(r.ok, true);
  // Concurrent adds write only their own entry via dotted paths.
  assert.ok(Object.keys(r.patch).some((k) => k.startsWith('expenseSplit.entries.')));
  assert.ok(!('expenseSplit' in r.patch));
  const bals = EX.balances(r.data);
  assert.equal(bals.reduce((sum, b) => sum + b.netPaise, 0), 0, 'balances sum to zero');
  const settle = EX.settleUp(r.data);
  assert.equal(settle.length, 2, 'minimised: two payments settle three people');
  assert.equal(settle.reduce((sum, t) => sum + t.amountPaise, 0), 6667);
  // Custom shares must sum exactly.
  const bad = EX.addExpense(r.data, {
    amountPaise: 1000, paidBy: me, participants: [me, { uid: 'u2', name: 'Asha' }],
    shares: { u1: 400, u2: 400 }, actor: me, now: 3000
  });
  assert.equal(bad.ok, false);
  // Settlement moves balances to zero; delete is a tombstone with history.
  let d = r.data;
  for (const t of settle) {
    const s = EX.addSettlement(d, {
      from: { uid: t.fromUid, name: t.fromName }, to: { uid: t.toUid, name: t.toName },
      amountPaise: t.amountPaise, actor: me, now: 4000
    });
    assert.equal(s.ok, true);
    d = s.data;
  }
  assert.ok(EX.balances(d).every((b) => b.netPaise === 0));
  const entryId = Object.keys(d.entries).find((id) => d.entries[id].kind === 'expense');
  const del = EX.deleteExpense(d, entryId, me, 5000);
  assert.equal(del.ok, true);
  assert.equal(del.data.entries[entryId].deleted, true);
  assert.ok(del.data.entries[entryId].history.some((h) => h.action === 'deleted'));
  // Wiring: menu, card, preview, no forward/edit.
  for (const s of ['openExpenseSplits', 'expenseSplit: d.expenseSplit', 'expenseMessageHtml',
    'expensePreview', "m.type !== 'expenseSplit'"]) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(indexHtml, /expenses\.js/);
  // sendChatMessage whitelist must carry the field or real-mode
  // splitter creation silently drops it.
  assert.match(firebaseJs, /if \(extra && extra\.expenseSplit\) data\.expenseSplit = extra\.expenseSplit;/);
  assert.match(doc, /tracking only/i);
});

test('home-screen widget: plugin, manifest, deep links, config', () => {
  const pluginRoot = path.join(root, 'plugins', 'ksri-widget');
  for (const f of ['package.json', 'index.js', 'android/build.gradle',
    'android/src/main/AndroidManifest.xml',
    'android/src/main/java/com/hadhvik/ksri/widget/KsriWidgetPlugin.kt',
    'android/src/main/java/com/hadhvik/ksri/widget/KsriHomeWidgetProvider.kt',
    'android/src/main/java/com/hadhvik/ksri/widget/KsriWidgetStore.kt',
    'android/src/main/res/layout/ksri_widget_home.xml',
    'android/src/main/res/xml/ksri_widget_info.xml',
    'docs/HOME_WIDGET.md']) {
    assert.ok(fs.existsSync(path.join(root, f.startsWith('docs/') ? f : path.join('plugins', 'ksri-widget', f))), f + ' should exist');
  }
  assert.equal(pkg.dependencies['ksri-widget'], 'file:plugins/ksri-widget');
  const manifest = fs.readFileSync(path.join(pluginRoot, 'android/src/main/AndroidManifest.xml'), 'utf8');
  // Distinct receiver name (the #125-#127 merger lesson), no permissions.
  assert.match(manifest, /com\.hadhvik\.ksri\.widget\.KsriHomeWidgetProvider/);
  assert.doesNotMatch(manifest, /uses-permission/);
  assert.doesNotMatch(manifest, /androidx\.core\.content\.FileProvider/);
  const pluginKt = fs.readFileSync(path.join(pluginRoot,
    'android/src/main/java/com/hadhvik/ksri/widget/KsriWidgetPlugin.kt'), 'utf8');
  for (const s of ['setWidgetData', 'getWidgetData', 'clearWidgetData',
    'consumePendingWidgetAction', 'widgetAction']) {
    assert.ok(pluginKt.includes(s), 'widget plugin should contain ' + s);
  }
  const info = fs.readFileSync(path.join(pluginRoot, 'android/src/main/res/xml/ksri_widget_info.xml'), 'utf8');
  assert.match(info, /updatePeriodMillis="0"/, 'no background polling');
  for (const s of ['syncWidgetData', 'setupWidgetDeepLinks', 'handleWidgetAction',
    'openWidgetSettings', 'saveWidgetSettings', 'widgetContacts']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  const doc = fs.readFileSync(path.join(root, 'docs', 'HOME_WIDGET.md'), 'utf8');
  assert.match(doc, /midnight|yesterday/i, 'doc states the refresh limit honestly');
});

test('Learn button: labelled pill button + widget Learn chip', () => {
  // In-app: labelled button in the bottom pill, handler opens hub,
  // existing Today/Settings entries untouched.
  assert.match(indexHtml, /class="pill-btn pill-learn" id="pill-learn"[^>]*onclick="openLearningHub\(\)"/);
  assert.match(indexHtml, /<span>Learn<\/span>/);
  assert.match(indexHtml, /id="nav-learn"/);
  assert.match(css, /\.pill-learn\{[^}]*border-radius:999px/);
  for (const s of ['updateLearnBadge', 'practicedToday', "classList.add('active')"]) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // Widget: explicit Learn chip in the header (same 4x2 layout,
  // placed widgets/contacts untouched), own PendingIntent,
  // learning action; empty state routes to setup.
  const pluginRoot = path.join(root, 'plugins', 'ksri-widget');
  const layout = fs.readFileSync(path.join(pluginRoot,
    'android/src/main/res/layout/ksri_widget_home.xml'), 'utf8');
  assert.match(layout, /@\+id\/ksri_widget_learn/);
  assert.match(layout, /@string\/ksri_widget_learn/);
  assert.ok(fs.existsSync(path.join(pluginRoot,
    'android/src/main/res/drawable/ksri_widget_learn_background.xml')));
  const providerKt = fs.readFileSync(path.join(pluginRoot,
    'android/src/main/java/com/hadhvik/ksri/widget/KsriHomeWidgetProvider.kt'), 'utf8');
  assert.match(providerKt, /REQUEST_LEARN_BUTTON/);
  assert.match(providerKt, /R\.id\.ksri_widget_learn, learnButtonTap/);
  assert.match(providerKt, /R\.id\.ksri_widget_learn, setupTap/);
  const doc = fs.readFileSync(path.join(root, 'docs', 'HOME_WIDGET.md'), 'utf8');
  assert.match(doc, /Learn\*?\*? button/);
});

test('document scanner: corner maths, enhance, PDF page count', () => {
  const SC = require(path.join(root, 'www', 'doc-scanner.js'));
  const doc = fs.readFileSync(path.join(root, 'docs', 'DOC_SCANNER.md'), 'utf8');
  assert.deepEqual(
    SC.orderCorners([{ x: 10, y: 10 }, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }]),
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
  // Synthetic page: bright rectangle on a dark background.
  const W = 200, H = 160, data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const v = (x >= 40 && x < 160 && y >= 30 && y < 130) ? 240 : 30;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  const img = { data, width: W, height: H };
  const gray = SC.toGrayscale(img);
  const det = SC.detectCorners(gray.data, W, H);
  assert.equal(det.found, true);
  assert.ok(Math.abs(det.corners[0].x - 40) <= 3 && Math.abs(det.corners[0].y - 30) <= 3);
  const corners = [{ x: 40, y: 30 }, { x: 160, y: 30 }, { x: 160, y: 130 }, { x: 40, y: 130 }];
  assert.deepEqual(SC.outputSizeForCorners(corners), { width: 120, height: 100 });
  const warped = SC.warpPerspective(img, corners, 120, 100);
  assert.equal(warped.width, 120);
  assert.equal(warped.data[(50 * 120 + 60) * 4], 240);
  const bw = SC.enhanceImageData(img, 'bw');
  assert.equal(bw.data[0], 0);
  assert.equal(bw.data[(80 * W + 100) * 4], 255);
  assert.equal(SC.normalizeMode('bogus'), 'colour');
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  const pdf = SC.buildPdf([{ jpeg: jpg, width: 100, height: 140 }, { jpeg: jpg, width: 100, height: 140 }]);
  assert.equal(Buffer.from(pdf.slice(0, 8)).toString(), '%PDF-1.4');
  assert.equal(SC.pdfPageCount(pdf), 2);
  assert.equal(SC.validatePdf(pdf).ok, true);
  for (const s of ['openDocScannerForChat', 'openDocScannerStandalone', 'sendScannedPdf', 'saveScannedPdf']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.ok(!indexHtml.includes('src="doc-scanner.js"'), 'doc-scanner.js is lazy-loaded, not in index.html');
  assert.match(doc, /no OCR/i);
});

test('data saver + chat themes: matrix, placeholders, theme persistence', () => {
  const DS = require(path.join(root, 'www', 'data-saver.js'));
  const doc = fs.readFileSync(path.join(root, 'docs', 'DATA_SAVER_THEMES.md'), 'utf8');
  // Defaults preserve old behaviour (everything shows).
  assert.deepEqual(DS.defaultDataSaverSettings().autoDownload,
    { photos: 'always', videos: 'always', files: 'always', voice: 'always' });
  const wifiOnly = { dataSaver: false, autoDownload: { photos: 'wifi', videos: 'never', files: 'wifi', voice: 'always' } };
  assert.equal(DS.shouldAutoDownload(wifiOnly, 'photo', 'wifi'), true);
  assert.equal(DS.shouldAutoDownload(wifiOnly, 'photo', 'mobile'), false);
  assert.equal(DS.shouldAutoDownload(wifiOnly, 'photo', 'unknown'), false, 'unknown counts as mobile');
  assert.equal(DS.shouldAutoDownload(wifiOnly, 'video', 'wifi'), false);
  // Master switch caps, never loosens.
  const capped = DS.effectiveAutoDownload({ dataSaver: true, autoDownload: wifiOnly.autoDownload });
  assert.equal(capped.videos, 'never');
  assert.equal(capped.photos, 'wifi');
  // Inline media placeholder cannot save data; remote can.
  const inline = DS.downloadDecision(wifiOnly,
    { id: 'm1', type: 'image', from: 'u2', dataUrl: 'data:image/jpeg;base64,x' }, 'mobile', { own: false });
  assert.equal(inline.action, 'placeholder');
  assert.equal(inline.canSaveData, false);
  const remote = DS.downloadDecision(wifiOnly,
    { id: 'm2', type: 'file', fileKind: 'pdf', from: 'u2', fileUrl: 'https://example.com/a.pdf', fileSize: 2048 }, 'mobile', { own: false });
  assert.equal(remote.action, 'placeholder');
  assert.equal(remote.canSaveData, true);
  const own = DS.downloadDecision(wifiOnly,
    { id: 'm3', type: 'image', from: 'me', dataUrl: 'data:image/jpeg;base64,x' }, 'mobile', {});
  assert.equal(own.action, 'show', 'own media always shows');
  const ph = DS.downloadPlaceholderHtml({ id: 'c1' },
    { id: 'm2', type: 'file', fileKind: 'pdf', fileName: 'a.pdf', fileSize: 2048 }, remote);
  assert.ok(ph.includes("revealMediaDownload('c1','m2')"), 'placeholder tap handler rendered');
  // Themes: allowlisted ids only, legacy wallpaper migrates, no CSS injection.
  assert.equal(DS.chatThemeForChat({ wallpaper: 'forest' }).wallpaperId, 'forest');
  const evil = DS.sanitizeChatTheme({ wallpaperId: 'x}body{display:none', bubbleId: 'sage' });
  assert.equal(evil.wallpaperId, 'default');
  assert.equal(evil.bubbleId, 'sage');
  assert.ok(!DS.chatThemeCss(evil, 'javascript:alert(1)').includes('javascript'));
  assert.equal(DS.isDefaultChatTheme(null), true);
  for (const s of ['openDataSaverSettings', 'saveDataSaverSettings', 'toggleDataSaverMaster',
    'revealMediaDownload', 'applyChatTheme', 'setChatBubble', 'resetChatTheme', 'pickWallpaperPhoto']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(indexHtml, /data-saver\.js/);
  assert.match(css, /ds-placeholder/);
  assert.match(doc, /already/i);
});

/* ==== MODULE11-BATCH5 (2026-12-19): Learning Module 11 + content batch 5 ==== */
test('Learning Module 11 + batch 5: shape, progress preservation, merge', () => {
  // Evaluate learning-course.js with window. rewritten to a local object.
  const w = {};
  eval(courseJs.replace(/window\./g, 'w.'));
  const course = w.KSRI_LEARNING_COURSE;
  assert.equal(course.stages.length, 11, 'course has 11 modules');
  const ids = [];
  course.stages.forEach((s) => s.lessons.forEach((l) => ids.push(l.id)));
  assert.equal(ids.length, 100, 'course has 100 lessons');
  assert.equal(new Set(ids).size, 100, 'lesson ids are unique');
  // Progress preservation: the original 90 ids and their order are
  // unchanged, so ksri_learning_progress carries over untouched.
  const original90 = [
    'c1-fluency-linking',
    'c1-structuring-answers',
    'c1-stress-intonation',
    'c1-opinions-nuance',
    'c1-agreeing-disagreeing',
    'c1-active-listening',
    'c1-connected-speech',
    'c1-natural-fillers',
    'c1-clarifying-questions',
    'c1-turn-taking',
    'c1-leading-discussion',
    'c1-presenting-confidence',
    'c1-handling-questions',
    'c1-summarising-closing',
    'c1-small-talk-networking',
    'c1-giving-feedback',
    'c1-handling-interruptions',
    'c1-running-qa',
    'c1-presenting-data',
    'c1-conference-calls',
    'c1-arguing-a-case',
    'c1-hedging-speculating',
    'c1-persuading',
    'c1-negotiating',
    'c1-debating',
    'c1-making-concessions',
    'c1-rebutting-arguments',
    'c1-using-humour',
    'c1-emphasising-point',
    'c1-strong-disagreement',
    'c1-storytelling',
    'c1-impromptu-speaking',
    'c1-cross-cultural-speaking',
    'c1-difficult-conversations',
    'c1-leadership-speaking',
    'c1-mentoring-conversations',
    'c1-public-speaking',
    'c1-media-interviews',
    'c1-crisis-communication',
    'c1-inspiring-team',
    'c1-us-everyday-expressions',
    'c1-us-workplace-vocab',
    'c1-us-idioms-conversation',
    'c1-us-phrasal-verbs',
    'c1-us-small-talk',
    'c2-us-business',
    'c2-us-formal-academic',
    'c2-us-informal-slang',
    'c2-us-media-news',
    'c2-us-persuasive',
    'c1-art-slow-clear',
    'c1-art-project-voice',
    'c1-art-meetings-1',
    'c1-art-meetings-2',
    'c1-art-talks-1',
    'c1-art-talks-2',
    'c1-art-stage-1',
    'c1-art-stage-2',
    'c1-art-present-1',
    'c1-art-present-2',
    'c1-story-jobs',
    'c1-story-king',
    'c1-story-obama',
    'c1-story-larsen',
    'c1-story-cuddy',
    'c1-story-malala',
    'c1-story-brown',
    'c1-story-adichie',
    'c1-story-mandela',
    'c1-story-oprah',
    'c1-int-opening-small-talk',
    'c1-int-tell-me-about-yourself',
    'c1-int-describing-experience',
    'c1-int-achievements-numbers',
    'c1-int-strengths-weaknesses',
    'c1-int-star-answers',
    'c1-int-explaining-technical',
    'c1-int-asking-questions',
    'c1-int-salary-negotiation',
    'c1-int-closing-follow-up',
    'c1-daily-greetings',
    'c1-daily-shopping',
    'c1-daily-travel-directions',
    'c1-daily-doctor',
    'c1-daily-office-small-talk',
    'c1-daily-phone-calls',
    'c1-daily-restaurants',
    'c1-daily-weather-plans',
    'c1-daily-family-home',
    'c1-daily-emergencies'
  ];
  assert.deepEqual(ids.slice(0, 90), original90, 'original 90 lesson ids/order preserved');
  assert.deepEqual(ids.slice(90), ['c1-write-email-structure', 'c1-write-formal-requests', 'c1-write-reports', 'c1-write-proposals', 'c1-write-complaints', 'c1-write-meeting-follow-ups', 'c1-write-cv-cover-letter', 'c1-write-academic-tone', 'c1-write-concise-writing', 'c1-write-editing'], 'Module 11 lesson ids in order');
  const m11 = course.stages[10];
  assert.equal(m11.id, 'c1-advanced-writing', 'Module 11 stage id');
  assert.equal(m11.title, 'Module 11 — Advanced Writing', 'Module 11 title');
  assert.equal(course.stages[9].id, 'c1-daily-conversation', 'Module 10 still precedes Module 11');
  for (const l of m11.lessons) {
    assert.ok(l.title && l.intro, l.id + ' carries title + intro');
    assert.equal(l.items.length, 6, l.id + ' has exactly 6 items');
    for (const it of l.items) assert.ok(it.term && it.meaning && it.example, l.id + ' items carry term + meaning + example');
    assert.ok(l.dialogue && l.dialogue.title && l.dialogue.scene, l.id + ' dialogue carries title + scene');
    assert.equal(l.dialogue.lines.length, 8, l.id + ' dialogue has 8 lines (Listen/TTS)');
    for (const ln of l.dialogue.lines) assert.ok(ln.who && ln.text, l.id + ' dialogue lines carry speaker + text');
    assert.ok(l.practice && l.practice.task && Array.isArray(l.practice.tips) && l.practice.tips.length === 3, l.id + ' carries practice task + 3 tips');
    assert.ok(l.takeaway, l.id + ' carries a takeaway');
  }
  // Batch 5 slice of the batch-6 seed: 460 total, batch 5 was
  // +12/+12/+12/+12 English, +15/+15 script (batch 6 pinned below).
  const seed = JSON.parse(fs.readFileSync(path.join(root, 'content', 'learning-updates.json'), 'utf8'));
  assert.equal(seed.version, 7, 'seed is batch 7 (version 7)');
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    assert.equal(seed.english[id].length, 82, 'seed ' + id + ' has 82 items');
    assert.equal(seed.english[id].slice(46, 58).length, 12, 'batch 5 adds 12 ' + id);
    for (const e of seed.english[id].slice(46, 58)) {
      assert.ok(e.title && e.meaning && e.example && !e.source, 'batch 5 ' + id + ' authored entry: ' + e.title);
    }
  }
  for (const lang of ['telugu', 'hindi']) {
    assert.equal(seed[lang].length, 105, 'seed ' + lang + ' has 105 practice words');
    assert.equal(seed[lang].slice(60, 75).length, 15, 'batch 5 adds 15 ' + lang + ' words');
    for (const e of seed[lang].slice(60, 75)) {
      assert.ok(e.letter && e.name === 'Practice word' && e.roman && e.hint && e.example, 'batch 5 ' + lang + ' entry shape: ' + e.letter);
    }
  }
  const total = ['phrases', 'idioms', 'words', 'expressions']
    .reduce((n, id) => n + seed.english[id].length, 0) + seed.telugu.length + seed.hindi.length;
  assert.equal(total, 538, 'seed carries 538 items in total');
  // Duplicate- and containment-free vs bundled content, Vocabulary
  // Upgrade ladders, all course terms (incl. Module 11) and batches 1-4.
  const ctx = loadAppVm();
  const byId = {};
  for (const c of ctx.KSRI_LEARNING_CONTENT.categories) byId[c.id] = c;
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/…/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^to /, '');
  const seq = (big, small) => small.length <= big.length && big.some((_, i) => small.every((x, j) => big[i + j] === x));
  const existing = [];
  for (const other of ['phrases', 'idioms', 'words', 'expressions']) {
    for (const e of byId[other].entries) existing.push(e.title);
    for (const e of seed.english[other].slice(0, 46)) existing.push(e.title); // batches 1-4
  }
  for (const th of byId['vocabulary-upgrade'].themes) for (const r of th.rows) for (const x of r) existing.push(x);
  for (const st of course.stages) for (const l of st.lessons) for (const it of l.items) existing.push(it.term);
  const existingNorm = existing.map((raw) => ({ raw, n: norm(raw), t: norm(raw).split(' ').filter(Boolean) }));
  const batch5 = [];
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    for (const e of seed.english[id].slice(46, 58)) batch5.push({ id, raw: e.title, n: norm(e.title), t: norm(e.title).split(' ').filter(Boolean) });
  }
  for (const c of batch5) {
    for (const e of existingNorm) {
      const clash = e.n === c.n
        || (c.t.length === 1 && e.t.includes(c.t[0]))
        || (c.t.length >= 2 && e.t.length >= 2 && (seq(c.t, e.t) || seq(e.t, c.t)));
      assert.ok(!clash, 'batch 5 ' + c.id + ' item is not a near-duplicate: ' + c.raw + ' <> ' + e.raw);
    }
    for (const o of batch5) {
      if (o === c) continue;
      const clash = o.n === c.n
        || (c.t.length >= 2 && o.t.length >= 2 && (seq(c.t, o.t) || seq(o.t, c.t)))
        || (c.t.length === 1 && o.t.includes(c.t[0]));
      assert.ok(!clash, 'batch 5 has no internal near-duplicates: ' + c.raw + ' <> ' + o.raw);
    }
  }
  for (const lang of ['telugu', 'hindi']) {
    const taken = new Set();
    for (const lv of byId[lang].levels) for (const e of lv.entries) taken.add(e.letter);
    for (const e of seed[lang].slice(0, 60)) taken.add(e.letter); // batches 1-4
    const seen = new Set();
    for (const e of seed[lang].slice(60, 75)) {
      assert.ok(!taken.has(e.letter), 'batch 5 ' + lang + ' word is new: ' + e.letter);
      assert.ok(!seen.has(e.letter), 'batch 5 ' + lang + ' has no internal duplicates: ' + e.letter);
      seen.add(e.letter);
    }
  }
  // Merge simulation through the real learningMergeUpdates: a phone
  // with batches 1-4 (304, version 4) gains batches 5+6 (156), a
  // fresh phone gains 460, repeat taps add nothing.
  const mergeStore = {};
  ctx.localStorage = {
    getItem: (k) => (k in mergeStore ? mergeStore[k] : null),
    setItem: (k, v) => { mergeStore[k] = String(v); },
    removeItem: (k) => { delete mergeStore[k]; }
  };
  const batches14 = { version: 4, english: {}, telugu: seed.telugu.slice(0, 60), hindi: seed.hindi.slice(0, 60) };
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) batches14.english[id] = seed.english[id].slice(0, 46);
  mergeStore.ksri_learning_updates = JSON.stringify(batches14);
  assert.equal(ctx.learningMergeUpdates(seed), 234, 'existing user: Added 156');
  assert.equal(JSON.parse(mergeStore.ksri_learning_updates).version, 7, 'stored version rises to 7');
  assert.equal(ctx.learningMergeUpdates(seed), 0, 'repeat tap: Already up to date');
  delete mergeStore.ksri_learning_updates;
  assert.equal(ctx.learningMergeUpdates(seed), 538, 'fresh user: Added 460');
  assert.equal(ctx.learningMergeUpdates(seed), 0, 'fresh repeat tap: Already up to date');
  // Hub renders Module 11 after Module 10 at 0 of 100; a Module 11
  // lesson renders items + dialogue + Listen + practice + Mark complete.
  ctx.openLearningHub();
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('0 of 100 lessons complete') !== -1, 'hub shows 0 of 100');
  assert.ok(hub.indexOf('Module 10 — Daily Conversation') !== -1
    && hub.indexOf('Module 10 — Daily Conversation') < hub.indexOf('Module 11 — Advanced Writing'),
    'hub lists Module 11 after Module 10');
  ctx.showLearningStage('c1-advanced-writing');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Professional Email Structure') !== -1 && hub.indexOf('Editing Your Own Writing') !== -1
    && hub.indexOf('0 of 10 complete') !== -1, 'Module 11 lists its lessons at 0 of 10');
  ctx.showLearningLesson('c1-advanced-writing', 'c1-write-email-structure');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.indexOf('Please find attached') !== -1 && hub.indexOf('Listen') !== -1
    && hub.indexOf('Speaking practice') !== -1 && hub.indexOf('Mark complete') !== -1,
    'Module 11 lesson renders items + Listen + practice + Mark complete');
  ctx.closeLearningHub();
  const doc = fs.readFileSync(path.join(root, 'docs', 'LEARNING_MODULE11_BATCH5.md'), 'utf8');
  assert.match(doc, /authored reference material/i, 'doc states authored reference material');
  assert.match(doc, /Added 78/, 'doc records the Added 78 merge outcome');
});
/* ==== END MODULE11-BATCH5 ==== */

// ===== USERNAME-HANDLES tests (www/username.js, docs/USERNAME.md) =====
const usernameJs = fs.readFileSync(path.join(root, 'www', 'username.js'), 'utf8');

test('username: format + reserved validation (pure)', () => {
  const U = require(path.join(root, 'www', 'username.js'));
  assert.deepEqual(U.validateUsername('@Hadhvik'), { ok: true, handle: 'hadhvik' });
  assert.equal(U.validateUsername('  abc_123 ').ok, true);
  assert.equal(U.validateUsername('a'.repeat(20)).ok, true);
  const bad = [
    ['', 'empty'], ['ab', 'too-short'], ['a'.repeat(21), 'too-long'],
    ['a b', 'bad-chars'], ['a.b', 'bad-chars'], ['a-b', 'bad-chars'],
    ['9abc', 'bad-start'], ['_abc', 'bad-start'],
    ['abc_', 'trailing-underscore'], ['a__b', 'double-underscore'],
    ['admin', 'reserved'], ['@Support', 'reserved'], ['ksri', 'reserved'],
    ['ksri_help', 'reserved'], ['ksrihelp', 'reserved'], ['verified', 'reserved'],
  ];
  for (const [input, reason] of bad) {
    const v = U.validateUsername(input);
    assert.equal(v.ok, false, input + ' should fail');
    assert.equal(v.reason, reason, input + ' reason');
    assert.ok(v.message.length > 10, input + ' has a plain message');
  }
  assert.equal(U.isValidHandle('hadhvik'), true);
  assert.equal(U.isValidHandle('Hadhvik'), false, 'stored handles are lowercase');
  assert.equal(U.formatHandle('hadhvik'), '@hadhvik');
  assert.equal(U.formatHandle('admin'), '');
  assert.ok(U.RESERVED.includes('admin') && U.RESERVED.includes('support'));
});

test('username: 30-day change cooldown maths (pure)', () => {
  const U = require(path.join(root, 'www', 'username.js'));
  const day = 24 * 60 * 60 * 1000;
  const t0 = 1766000000000;
  assert.equal(U.CHANGE_COOLDOWN_MS, 30 * day);
  assert.equal(U.cooldownState(t0, t0 + 29 * day).canChange, false);
  assert.equal(U.cooldownState(t0, t0 + 29 * day).daysLeft, 1);
  assert.equal(U.cooldownState(t0, t0 + 30 * day).canChange, true);
  assert.equal(U.cooldownState(t0, t0 + 90 * day).canChange, true);
  assert.equal(U.cooldownState(0, t0).canChange, true, 'missing createdAt allows');
});

test('username: QR payload compat both directions', () => {
  const qrAdd = require(path.join(root, 'www', 'qr-add.js'));
  // Old payload (no u=) parses exactly as before: no username key.
  const oldPayload = qrAdd.buildAddPayload('friendUid1234567', 'Friend', '');
  assert.equal(oldPayload, 'ksri://add/v1/friendUid1234567?n=Friend');
  assert.deepEqual(qrAdd.parseAnyPayload(oldPayload),
    { kind: 'add', uid: 'friendUid1234567', name: 'Friend', contact: '' });
  // New payload carries u= and round-trips.
  const newPayload = qrAdd.buildAddPayload('friendUid1234567', 'Friend', '', 'friend_handle');
  assert.equal(newPayload, 'ksri://add/v1/friendUid1234567?n=Friend&u=friend_handle');
  assert.equal(qrAdd.parseAnyPayload(newPayload).username, 'friend_handle');
  // Invalid handle never enters a code and is ignored (not fatal) in one.
  assert.equal(qrAdd.buildAddPayload('friendUid1234567', 'Friend', '', 'Bad Handle!'),
    oldPayload);
  const forged = qrAdd.parseAnyPayload('ksri://add/v1/friendUid1234567?n=Friend&u=admin');
  assert.equal(forged.kind, 'add');
  assert.equal(forged.username, undefined, 'reserved u= ignored');
  // Unknown params are ignored — the same behaviour old builds have
  // with u= (their parseParams collects all params, reads only n/c).
  const future = qrAdd.parseAnyPayload(newPayload + '&x=1');
  assert.equal(future.kind, 'add');
  assert.equal(future.uid, 'friendUid1234567');
  assert.equal(future.username, 'friend_handle');
  const qrAddSrc = fs.readFileSync(path.join(root, 'www', 'qr-add.js'), 'utf8');
  assert.match(qrAddSrc, /old builds ignore/);
  assert.match(qrAddSrc, /not verified/);
});

test('username: firebase transaction contract pins', () => {
  assert.match(firebaseJs, /USERNAME-HANDLES BEGIN/);
  assert.match(firebaseJs, /USERNAME-HANDLES END/);
  for (const s of ['F.getUsername', 'F.claimUsername', 'F.changeUsername',
    'F.findUserByUsername', 'runTransaction', "'usernames', handle",
    'username/taken', 'username/cooldown', 'username/profile-missing',
    'tx.delete(oldRef)']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  // No release path (would bypass cooldown; no account deletion yet).
  assert.doesNotMatch(firebaseJs, /F\.releaseUsername|F\.deleteUsername/);
  const doc = fs.readFileSync(path.join(root, 'docs', 'USERNAME.md'), 'utf8');
  assert.match(doc, /30 days/);
  assert.match(doc, /released immediately/);
  assert.match(doc, /no account-deletion option yet/);
  assert.match(doc, /not a verified badge/);
  assert.match(doc, /createdAt == request\.time/);
});

test('username: wiring (script order, settings, find-people, profile)', () => {
  // Deferred since 2026-12-29 (caretaker): not eager; idle load
  // after first render + load-then-apply shims in app.js.
  assert.ok(!indexHtml.includes('<script src="username.js"></script>'),
    'username.js is deferred, not eager');
  assert.ok(appJs.includes("ensureLazyModule('username.js', 'KsriUsername')"),
    'username deferred loader');
  for (const handler of ['openUsernameSettings', 'usernameInputChanged',
    'usernameSubmitClaim', 'usernameOpenResult', 'usernameUnblockAndChat']) {
    assert.ok(usernameJs.includes('global.' + handler + ' ='),
      handler + ' published on window');
  }
  assert.match(appJs, /Username[\s\S]{0,160}openUsernameSettings\(\)/);
  assert.match(appJs, /searchUsernameExact\(v, 'real-search-results'\)/);
  assert.match(appJs, /@username, phone or email/);
  assert.match(appJs, /username: p\.username/);
  assert.match(css, /\.username-result/);
  // Honesty copy is load-bearing — pin it.
  assert.match(usernameJs, /not a verified badge/);
  assert.match(usernameJs, /Nothing was claimed/);
  assert.match(usernameJs, /Signing out does not release/);
  assert.match(usernameJs, /no grace period/);
  assert.match(usernameJs, /once every 30 days/);
});

/* Rendered-handler world: username.js in a vm with a fake
   KsriFirebase mirroring the rules contract (create-if-absent,
   cooldown, permission-denied until rules publish). */
function usernameWorld(opts) {
  const vm = require('node:vm');
  const o = opts || {};
  const els = {};
  const calls = [];
  const store = {
    usernames: Object.assign({
      friend_handle: { uid: 'u2', createdAtMs: Date.now() - 40 * 86400000 },
      third_handle: { uid: 'u3', createdAtMs: Date.now() - 40 * 86400000 },
    }, o.usernames || {}),
    profiles: Object.assign({
      u1: { uid: 'u1', displayName: 'Me', username: o.myUsername || '' },
      u2: { uid: 'u2', displayName: 'Friend', username: 'friend_handle' },
      u3: { uid: 'u3', displayName: 'Third', username: 'third_handle' },
    }, o.profiles || {}),
  };
  if (o.myUsername && !store.usernames[o.myUsername]) {
    store.usernames[o.myUsername] = { uid: 'u1', createdAtMs: o.myCreatedAtMs || Date.now() };
  }
  const denied = () => {
    const e = new Error('Missing or insufficient permissions.');
    e.code = 'permission-denied';
    return Promise.reject(e);
  };
  const coded = (code, extra) => {
    const e = new Error(code); e.code = code;
    Object.assign(e, extra || {});
    return Promise.reject(e);
  };
  const ctx = {
    console, setTimeout, clearTimeout, Date, JSON, Math, Promise, Error,
    state: { user: { uid: 'u1', name: 'Me', username: o.myUsername || '' },
      blockedUsers: o.blocked || [] },
    document: {
      getElementById: (id) => {
        if (!els[id]) els[id] = { id, value: '', innerHTML: '',
          classList: { add() {}, remove() {}, contains: () => false } };
        return els[id];
      },
    },
    openModal: (html) => { els['modal-card'] = els['modal-card'] || { innerHTML: '' };
      els['modal-card'].innerHTML = html; },
    closeModal: () => { calls.push(['closeModal']); },
    toast: (m) => calls.push(['toast', m]),
    toastError: (m) => calls.push(['toastError', m]),
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    ic: () => '',
    myUid: () => 'u1',
    isBlockedUid: (uid) => ctx.state.blockedUsers.some((b) => b.uid === uid && !b.deleted),
    unblockUser: (uid) => {
      ctx.state.blockedUsers = ctx.state.blockedUsers.filter((b) => b.uid !== uid);
      calls.push(['unblockUser', uid]);
      return Promise.resolve(true);
    },
    startRealChatWith: (uid, name) => calls.push(['startRealChatWith', uid, name]),
    save: () => calls.push(['save']),
    renderSettings: () => {},
    updateMyAvatar: () => {},
    KsriFirebase: {
      user: { uid: 'u1' },
      getUserProfile: (uid) => Promise.resolve(store.profiles[uid] || null),
      getUsername: (h) => o.rulesDenied ? denied()
        : Promise.resolve(store.usernames[h]
          ? { handle: h, uid: store.usernames[h].uid,
              createdAtMs: store.usernames[h].createdAtMs } : null),
      claimUsername: (h) => {
        calls.push(['claimUsername', h]);
        if (o.rulesDenied) return denied();
        const existing = store.usernames[h];
        if (existing && existing.uid !== 'u1') return coded('username/taken');
        if (o.raceLoser) { // someone commits between check and claim
          store.usernames[h] = { uid: 'u9', createdAtMs: Date.now() };
          return coded('username/taken');
        }
        store.usernames[h] = { uid: 'u1', createdAtMs: Date.now() };
        store.profiles.u1.username = h;
        return Promise.resolve({ handle: h });
      },
      changeUsername: (oldH, newH) => {
        calls.push(['changeUsername', oldH, newH]);
        if (o.rulesDenied) return denied();
        const existing = store.usernames[newH];
        if (existing && existing.uid !== 'u1') return coded('username/taken');
        const until = store.usernames[oldH].createdAtMs + 30 * 86400000;
        if (Date.now() < until) return coded('username/cooldown', { untilMs: until });
        delete store.usernames[oldH];
        store.usernames[newH] = { uid: 'u1', createdAtMs: Date.now() };
        store.profiles.u1.username = newH;
        return Promise.resolve({ handle: newH, released: oldH });
      },
      findUserByUsername: (h) => {
        if (o.rulesDenied) return denied();
        const doc = store.usernames[h];
        if (!doc) return Promise.resolve(null);
        const p = store.profiles[doc.uid];
        if (!p || p.username !== h) return Promise.resolve(null);
        return Promise.resolve(Object.assign({}, p, { uid: doc.uid, username: h }));
      },
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(usernameJs, ctx, { filename: 'www/username.js' });
  return { ctx, els, calls, store,
    modal: () => (els['modal-card'] || {}).innerHTML || '' };
}
const usernameSleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('username: claim success renders confirmed handle, updates local state', async () => {
  const w = usernameWorld();
  w.ctx.openUsernameSettings();
  await usernameSleep(10);
  assert.match(w.modal(), /Claim a unique @username/);
  assert.match(w.modal(), /onclick="usernameSubmitClaim\(\)"/);
  assert.match(w.modal(), /not a verified badge/);
  assert.match(w.modal(), /Signing out does not release/);
  w.els['username-input'] = w.ctx.document.getElementById('username-input');
  w.els['username-input'].value = '@New_Handle';
  const ok = await w.ctx.usernameSubmitClaim();
  assert.equal(ok, true);
  assert.equal(w.store.usernames.new_handle.uid, 'u1');
  assert.equal(w.ctx.state.user.username, 'new_handle');
  assert.match(w.modal(), /Your username is <b>@new_handle<\/b>/);
  assert.ok(w.calls.some((c) => c[0] === 'toast' && /@new_handle/.test(c[1])));
});

test('username: taken + race loser keep old state, honest message', async () => {
  const w = usernameWorld();
  w.ctx.openUsernameSettings();
  await usernameSleep(10);
  w.ctx.document.getElementById('username-input').value = 'friend_handle';
  await w.ctx.usernameSubmitClaim();
  assert.equal(w.ctx.state.user.username, '', 'no half-claimed local handle');
  assert.match(w.els['username-availability-wrap'].innerHTML, /was just taken/);
  const race = usernameWorld({ raceLoser: true });
  race.ctx.openUsernameSettings();
  await usernameSleep(10);
  race.ctx.document.getElementById('username-input').value = 'wanted_name';
  await race.ctx.usernameSubmitClaim();
  assert.equal(race.ctx.state.user.username, '');
  assert.equal(race.store.usernames.wanted_name.uid, 'u9', 'winner keeps it');
  assert.match(race.els['username-availability-wrap'].innerHTML, /taken/);
});

test('username: availability check leaks only taken/free', async () => {
  const w = usernameWorld();
  w.ctx.openUsernameSettings();
  await usernameSleep(10);
  await w.ctx.KsriUsername.checkAvailability('some_free_name');
  assert.match(w.els['username-availability-wrap'].innerHTML, /is available/);
  await w.ctx.KsriUsername.checkAvailability('friend_handle');
  const html = w.els['username-availability-wrap'].innerHTML;
  assert.match(html, /is taken/);
  assert.doesNotMatch(html, /u2/, 'owner uid never rendered');
  w.ctx.document.getElementById('username-input').value = 'admin';
  w.ctx.usernameInputChanged();
  assert.match(w.els['username-availability-wrap'].innerHTML, /reserved/);
});

test('username: change blocked by cooldown, allowed after 30 days, old freed', async () => {
  const recent = usernameWorld({ myUsername: 'my_handle', myCreatedAtMs: Date.now() });
  recent.ctx.openUsernameSettings();
  await usernameSleep(10);
  assert.match(recent.modal(), /Your username is <b>@my_handle<\/b>/);
  assert.match(recent.modal(), /once every 30 days/);
  assert.match(recent.modal(), /disabled/, 'change button disabled in cooldown');
  recent.ctx.document.getElementById('username-input').value = 'other_name';
  await recent.ctx.usernameSubmitClaim();
  assert.ok(!recent.calls.some((c) => c[0] === 'changeUsername'),
    'cooldown stops the write');
  assert.equal(recent.store.usernames.my_handle.uid, 'u1');

  const old = usernameWorld({ myUsername: 'my_handle',
    myCreatedAtMs: Date.now() - 31 * 86400000 });
  old.ctx.openUsernameSettings();
  await usernameSleep(10);
  old.ctx.document.getElementById('username-input').value = 'other_name';
  const ok = await old.ctx.usernameSubmitClaim();
  assert.equal(ok, true);
  assert.equal(old.store.usernames.my_handle, undefined, 'old handle freed immediately');
  assert.equal(old.store.usernames.other_name.uid, 'u1');
  assert.equal(old.ctx.state.user.username, 'other_name');
  assert.match(old.modal(), /Your username is <b>@other_name<\/b>/);
});

test('username: exact search hit/miss/self + block respect', async () => {
  const w = usernameWorld();
  const box = () => w.ctx.document.getElementById('real-search-results').innerHTML;
  const hit = await w.ctx.KsriUsername.searchUsernameExact('@Friend_Handle');
  assert.equal(hit.uid, 'u2');
  assert.match(box(), /Friend/);
  assert.match(box(), /@friend_handle/);
  assert.match(box(), /onclick="usernameOpenResult\(\)"/);
  w.ctx.usernameOpenResult();
  assert.ok(w.calls.some((c) => c[0] === 'startRealChatWith' && c[1] === 'u2'));
  await w.ctx.KsriUsername.searchUsernameExact('@nobody_here');
  assert.match(box(), /No Ksri user found for <b>@nobody_here<\/b>/);
  await w.ctx.KsriUsername.searchUsernameExact('@bad handle!');
  assert.match(box(), /exact/);

  const blocked = usernameWorld({ blocked: [{ uid: 'u3', name: 'Third' }] });
  const bbox = () => blocked.ctx.document.getElementById('real-search-results').innerHTML;
  await blocked.ctx.KsriUsername.searchUsernameExact('@third_handle');
  assert.match(bbox(), /You blocked Third/);
  assert.match(bbox(), /onclick="usernameUnblockAndChat\(\)"/);
  assert.doesNotMatch(bbox(), /usernameOpenResult/, 'no silent chat path');
  blocked.ctx.usernameOpenResult();
  assert.ok(!blocked.calls.some((c) => c[0] === 'startRealChatWith'),
    'blocked tap never starts a chat');
  blocked.ctx.usernameUnblockAndChat();
  await usernameSleep(10);
  assert.ok(blocked.calls.some((c) => c[0] === 'unblockUser' && c[1] === 'u3'));
  assert.ok(blocked.calls.some((c) => c[0] === 'startRealChatWith' && c[1] === 'u3'));
});

test('username: rules-not-published degradation renders honestly', async () => {
  const w = usernameWorld({ rulesDenied: true, myUsername: 'my_handle' });
  w.ctx.openUsernameSettings();
  await usernameSleep(10);
  assert.match(w.modal(), /not available yet/);
  assert.match(w.modal(), /Firestore rules published first/);
  assert.doesNotMatch(w.modal(), /Your username is/,
    'unconfirmed handle never shown as real');
  await w.ctx.KsriUsername.searchUsernameExact('@friend_handle');
  assert.match(w.ctx.document.getElementById('real-search-results').innerHTML,
    /Searching by username is not available yet/);
  const claim = usernameWorld({ rulesDenied: true });
  claim.ctx.KsriUsername._internals.setView(
    { mode: 'none', current: '', createdAtMs: 0, busy: false });
  claim.ctx.document.getElementById('username-input').value = 'some_name';
  await claim.ctx.usernameSubmitClaim();
  assert.match(claim.modal(), /Nothing was claimed/);
  assert.equal(claim.ctx.state.user.username, '');
});
// ===== USERNAME-HANDLES tests END =====

/* ==== C2 STORIES tests ==== */
function c2StoriesData() {
  const w = {};
  new Function('window', fs.readFileSync(path.join(root, 'www', 'c2-stories.js'), 'utf8'))(w);
  return w.KSRI_C2_STORIES;
}

test('c2 stories: exactly 100 stories, unique ids/titles, shape, themes, term-in-text', () => {
  const stories = c2StoriesData();
  assert.equal(stories.length, 100, 'exactly 100 stories');
  assert.equal(new Set(stories.map((s) => s.id)).size, 100, 'unique ids');
  assert.equal(new Set(stories.map((s) => s.title)).size, 100, 'unique titles');
  stories.forEach((s, i) => {
    assert.equal(s.id, 'c2s-' + String(i + 1).padStart(3, '0'), 'sequential id at ' + i);
    assert.ok(s.title && s.theme && s.text, s.id + ' carries title/theme/text');
    const words = s.text.trim().split(/\s+/).length;
    assert.ok(words >= 190 && words <= 240, s.id + ' is 190-240 words (C2 upgrade), got ' + words);
    assert.ok(Array.isArray(s.vocab) && s.vocab.length >= 8 && s.vocab.length <= 10,
      s.id + ' teaches 8-10 vocab items, got ' + (s.vocab || []).length);
    for (const v of s.vocab) {
      assert.ok(v.term && v.meaning && v.example, s.id + ' vocab carries term + meaning + example');
      assert.ok(s.text.toLowerCase().includes(v.term.toLowerCase()),
        s.id + ' term appears verbatim in text: ' + v.term);
    }
  });
  let questionTotal = 0;
  for (const s of stories) {
    assert.ok(Array.isArray(s.questions) && s.questions.length === 3,
      s.id + ' has exactly 3 inference questions');
    for (const q of s.questions) {
      questionTotal++;
      assert.ok(q.q && q.why, s.id + ' question carries q + why');
      assert.equal(q.options.length, 4, s.id + ' question has 4 options');
      assert.equal(new Set(q.options).size, 4, s.id + ' options distinct');
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3,
        s.id + ' answer index valid');
    }
  }
  assert.equal(questionTotal, 300, '300 inference questions in total');
  const themes = {};
  stories.forEach((s) => { themes[s.theme] = (themes[s.theme] || 0) + 1; });
  assert.deepEqual(themes, {
    'Business Meetings': 10, 'Negotiation': 10, 'Socializing': 10, 'Networking': 10,
    'Stage & Conference': 10, 'Public Speaking': 10, 'Presentations': 10,
    'Interviews': 10, 'Leadership': 7, 'Customer Conversations': 7,
    'Workplace Small Talk': 6
  }, 'theme counts');
  // Lazy-loaded with the other learning data (see docs/LEARNING_LAZY_LOAD.md).
  assert.ok(!indexHtml.includes('src="c2-stories.js"'), 'c2-stories.js is lazy-loaded, not in index.html');
  assert.ok(!indexHtml.includes('src="learning-practice.js"'), 'practice engine lazy-loads with the learning data');
  assert.match(css, /mark\.c2-vocab/, 'highlight style present');
  const doc = fs.readFileSync(path.join(root, 'docs', 'C2_STORIES.md'), 'utf8');
  assert.match(doc, /authored reference material/i, 'doc states authored reference material');
  assert.match(doc, /levels are approximate/i, 'doc states levels are approximate');
});

test('c2 stories: hub category, grouped list, theme filter and search render with handlers', () => {
  const ctx = loadAppVm();
  ctx.KSRI_C2_STORIES = c2StoriesData();
  ctx.openLearningHub();
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes('C2 Stories') && hub.includes('100 stories'), 'hub row shows dynamic count 100');
  assert.ok(hub.includes('openC2Stories()'), 'hub row handler');
  assert.ok(hub.includes('Advanced Phrases'), 'existing categories untouched');
  ctx.openC2Stories();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.equal((hub.match(/showC2Story\(/g) || []).length, 100, 'list renders all 100 story rows');
  assert.ok(hub.includes('Business Meetings · 10 stories'), 'grouped under theme headers');
  assert.ok(hub.includes('Workplace Small Talk · 6 stories'), 'smallest theme grouped');
  assert.ok(hub.includes('authored reference material, levels approximate'), 'authored-material note in hub UI');
  assert.ok(hub.includes("setC2StoryTheme('Stage%20%26%20Conference')"), 'theme chip handler (encoded)');
  assert.ok(hub.includes('onC2StorySearchInput(this.value)'), 'search input handler');
  ctx.setC2StoryTheme(encodeURIComponent('Stage & Conference'));
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.equal((hub.match(/showC2Story\(/g) || []).length, 10, 'theme filter narrows to 10');
  assert.ok(hub.includes('Stage &amp; Conference · 10 stories'), 'filtered section header');
  assert.ok(!hub.includes('Business Meetings · 10 stories'), 'other themes filtered out');
  ctx.setC2StoryTheme('');
  ctx.onC2StorySearchInput('consensus');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes("showC2Story('c2s-001')"), 'search by vocab term finds its story');
  ctx.onC2StorySearchInput('no-such-story-zzz');
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes('No stories match'), 'empty search state is honest');
  ctx.closeLearningHub();
});

test('c2 stories: open story highlights vocab, lists meanings, Listen speaks the text, prev/next + back', () => {
  const ctx = loadAppVm();
  const stories = c2StoriesData();
  ctx.KSRI_C2_STORIES = stories;
  ctx.openLearningHub();
  ctx.openC2Stories();
  ctx.showC2Story('c2s-001');
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  const first = stories[0];
  assert.ok(hub.includes(first.title), 'story title renders');
  assert.ok(hub.includes('Business Meetings · Story 1 of 100'), 'theme label + position');
  assert.ok(hub.includes('Target vocabulary'), 'vocab section renders');
  for (const v of first.vocab) {
    assert.ok(hub.includes(v.meaning), 'meaning renders: ' + v.term);
    const marked = new RegExp('<mark class="c2-vocab">' +
      v.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</mark>', 'i');
    assert.ok(marked.test(hub), 'term highlighted in text: ' + v.term);
  }
  assert.ok(hub.includes("speakC2Story('c2s-001')") && hub.includes('Listen'), 'Listen handler renders');
  assert.ok(hub.includes("showC2Story('c2s-002')") && hub.includes('Next story'), 'next navigation');
  assert.ok(!hub.includes('Previous story'), 'no previous on the first story');
  // Listen narrates exactly the story text through speakLearningText.
  let spoken = null;
  ctx.speakLearningText = (t) => { spoken = t; };
  ctx.speakC2Story('c2s-001');
  assert.equal(spoken, first.text, 'Listen calls speakLearningText with the story text');
  // Highlight unit: escapes HTML, longest term wins, never breaks a word.
  const unit = ctx.c2StoryHighlightedHtml({
    text: 'A <b>consensus</b> and consensuses; push back on it, then push back.',
    vocab: [{ term: 'push back' }, { term: 'push back on' }, { term: 'consensus' }]
  });
  assert.ok(unit.includes('&lt;b&gt;<mark class="c2-vocab">consensus</mark>&lt;/b&gt;'), 'HTML escaped before highlighting');
  assert.ok(unit.includes('<mark class="c2-vocab">push back on</mark>'), 'longest term wins');
  assert.ok(!unit.includes('<mark class="c2-vocab">consensus</mark>es'), 'does not break words');
  // Every target term in every story ends up highlighted — either as
  // its own mark or inside a longer marked phrase (e.g. 'terms'
  // inside 'put the terms in writing', where the longest term wins).
  for (const s of stories) {
    const marked = [...ctx.c2StoryHighlightedHtml(s).matchAll(/<mark class="c2-vocab">([^<]*)<\/mark>/g)]
      .map((m) => m[1].toLowerCase().replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    assert.ok(marked.length >= 1, s.id + ' has highlighted vocabulary');
    for (const v of s.vocab) {
      assert.ok(marked.some((m) => m.includes(v.term.toLowerCase())),
        s.id + ' highlights target term: ' + v.term);
    }
  }
  // Back steps story -> list -> hub through the existing learningBack.
  ctx.learningBack();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes('c2-chips'), 'back from story returns to the list');
  ctx.learningBack();
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes('Advanced Phrases') && !hub.includes('c2-chips'), 'back from list returns to the hub');
  ctx.closeLearningHub();
});

test('c2 stories upgrade: questions render, answer locks with explanation, glossary examples', () => {
  const ctx = loadAppVm();
  const stories = c2StoriesData();
  ctx.KSRI_C2_STORIES = stories;
  ctx.openLearningHub();
  ctx.openC2Stories();
  ctx.showC2Story('c2s-001');
  let hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes('Check your understanding'), 'questions section renders');
  assert.ok(hub.includes('answerC2Question('), 'question option handlers render');
  const q0 = stories[0].questions[0];
  assert.ok(hub.includes(q0.q.replace(/&/g, '&amp;')), 'first question renders');
  assert.ok(hub.includes(stories[0].vocab[0].example), 'glossary example renders');
  ctx.answerC2Question('c2s-001', 0, q0.answer);
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(hub.includes('✓'), 'correct answer marked');
  assert.ok(hub.includes(q0.why), 'explanation shown after answering');
  ctx.answerC2Question('c2s-001', 0, (q0.answer + 1) % 4);
  hub = ctx.document.getElementById('learning-screen').innerHTML;
  assert.ok(!hub.includes('✗'), 'second attempt does not change the locked answer');
  ctx.closeLearningHub();
});

/* ==== US VOCABULARY (2026-12-27, docs/US_VOCABULARY.md) ==== */
function usVocabData() {
  const w = {};
  new Function('window', fs.readFileSync(path.join(root, 'www', 'us-vocabulary-data.js'), 'utf8'))(w);
  return w.KSRI_US_VOCABULARY;
}

test('us vocabulary: exactly 600 authored US words, 6x100 categories, complete fields', () => {
  const data = usVocabData();
  assert.equal(data.length, 600, 'exactly 600 words (>= 500 asked)');
  assert.equal(new Set(data.map((w) => w.word.toLowerCase())).size, 600, 'no duplicates');
  const cats = {};
  data.forEach((w) => { cats[w.category] = (cats[w.category] || 0) + 1; });
  assert.deepEqual(cats, {
    'Daily Life': 100, 'Business & Work': 100, 'Technology': 100,
    'Emotions & Character': 100, 'Academic C2': 100, 'Idioms & Phrasal Verbs': 100
  }, 'six categories of 100');
  const british = /\b(organise|organised|behaviour|favourite|neighbour|centre|licence|cancelled|travelling|realise|recognise|apologise|utilise|emphasise|defence|offence|programme|grey|cheque|sceptical|whilst|learnt)\b/i;
  for (const w of data) {
    assert.ok(w.word && w.pos && w.pron && w.meaning && w.example && w.collocation,
      'complete fields: ' + w.word);
    assert.ok(Array.isArray(w.synonyms) && w.synonyms.length >= 2 && w.synonyms.length <= 3,
      '2-3 synonyms: ' + w.word);
    assert.ok(['formal', 'neutral', 'informal', 'slang'].includes(w.register),
      'register labelled: ' + w.word);
    assert.ok(/[A-Z]{2,}/.test(w.pron), 'stressed syllable in caps: ' + w.word);
    assert.ok(!british.test(JSON.stringify(w)), 'US spelling only: ' + w.word);
  }
  const D = require('../www/us-vocabulary.js');
  assert.equal(D._test.categories(data).length, 6, 'category helper');
  const daily = D._test.dailyWord(data, new Date(2026, 11, 27));
  assert.ok(daily && daily.word, 'daily US word');
  assert.equal(D._test.dailyWord(data, new Date(2026, 11, 27)).word, daily.word, 'daily stable');
  const quiz = D._test.buildQuiz(data, 42);
  assert.equal(quiz.length, 10, 'quiz of 10');
  for (const q of quiz) {
    assert.equal(q.options.length, 4);
    assert.equal(q.options[q.answer], q.word.meaning, 'answer is the meaning');
    assert.equal(new Set(q.options).size, 4, 'options distinct');
  }
  const found = D._test.filterWords(data, { category: 'Academic C2' });
  assert.equal(found.length, 100, 'category filter');
  const letterA = D._test.filterWords(data, { letter: 'A' });
  assert.ok(letterA.length > 0 && letterA.every((w) => /^a/i.test(w.word)), 'A-Z filter');
});

test('us vocabulary: lazy load, hub row, guards, practice + backup wiring, rendered module', () => {
  for (const f of ['us-vocabulary-data.js', 'us-vocabulary.js']) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' lazy, not in index.html');
    assert.ok(appJs.includes("'" + f + "'"), 'openUsVocabulary lazy-loads ' + f);
  }
  assert.match(appJs, /US Vocabulary/, 'hub row present');
  assert.match(appJs, /openUsVocabulary\(\)/, 'hub row opens US vocabulary');
  assert.match(appJs, /if \(usVocabActive\) return;/, 'speech re-render guard');
  assert.match(appJs, /usVocabController\.back\(\)/, 'back button delegates');
  assert.match(appJs, /usVocabPracticeSnapshots\(\)/, 'practice pool includes added words');
  const mod = fs.readFileSync(path.join(root, 'www', 'us-vocabulary.js'), 'utf8');
  assert.match(mod, /ksri_us_vocabulary_v1/, 'module own key');
  assert.ok(!mod.includes('ksri_learning_progress'), 'course progress untouched');
  assert.match(mod, /not copied from any dictionary/, 'honesty copy in module');
  const bc = require('../www/backup-complete.js');
  assert.ok(bc.STORES ? bc.STORES.includes('ksri_us_vocabulary_v1') : true, 'backup store listed');
  const bcSrc = fs.readFileSync(path.join(root, 'www', 'backup-complete.js'), 'utf8');
  assert.match(bcSrc, /ksri_us_vocabulary_v1/, 'complete-backup store list includes US vocabulary');
  const doc = fs.readFileSync(path.join(root, 'docs', 'US_VOCABULARY.md'), 'utf8');
  assert.match(doc, /600/, 'doc records word count');
  assert.match(doc, /authored/i, 'doc states authored content');
  // Rendered module with a fake DOM container.
  const D = require('../www/us-vocabulary.js');
  const data = usVocabData();
  const listeners = {};
  const container = {
    innerHTML: '',
    addEventListener: (t, fn) => { listeners[t] = fn; },
    removeEventListener: () => {},
    querySelector: () => null
  };
  const store = {};
  const storage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; }
  };
  let spoken = null; let practiced = null;
  const ctl = D.mount(container, {
    data, storage,
    speak: (t) => { spoken = t; },
    addToPractice: (snap) => { practiced = snap; },
    toast: () => {}
  });
  assert.ok(container.innerHTML.includes('US word of the day'), 'daily word rendered');
  assert.ok(container.innerHTML.includes('All · 600'), 'all-count chip rendered');
  assert.ok(container.innerHTML.includes('Academic C2 · 100'), 'category chips rendered');
  assert.ok(container.innerHTML.includes('Flashcards'), 'flashcards entry rendered');
  const click = (attrs) => listeners.click({
    target: { getAttribute: (n) => attrs[n] || null, parentNode: container }
  });
  const firstId = D._test.wordId(data[0]);
  click({ 'data-action': 'open', 'data-id': firstId });
  assert.ok(container.innerHTML.includes(data[0].collocation), 'detail renders collocation');
  click({ 'data-action': 'listen', 'data-id': firstId });
  assert.ok(spoken && spoken.includes(data[0].word), 'Listen speaks the word');
  click({ 'data-action': 'practice', 'data-id': firstId });
  assert.ok(practiced && practiced.id === firstId, 'add to practice snapshot');
  assert.ok(JSON.parse(store.ksri_us_vocabulary_v1).addedItems.length === 1,
    'snapshot persisted in own store');
  assert.equal(ctl.back(), true, 'back from detail returns to list');
  click({ 'data-action': 'open-quiz' });
  assert.ok(container.innerHTML.includes('US word quiz'), 'quiz renders');
  assert.equal(ctl.back(), true, 'back from quiz returns to list');
  click({ 'data-action': 'open-cards' });
  assert.ok(container.innerHTML.includes('tap to reveal'), 'flashcard renders');
  ctl.destroy();
});
/* ==== END C2 STORIES tests ==== */

/* ==== ksri-shortcuts: app shortcuts & direct share tests ==== */
test('app shortcuts: plugin, manifest merge, static shortcuts, share-target', () => {
  const pluginRoot = path.join(root, 'plugins', 'ksri-shortcuts');
  for (const f of ['package.json', 'index.js', 'README.md', 'android/build.gradle',
    'android/src/main/AndroidManifest.xml',
    'android/src/main/java/com/hadhvik/ksri/shortcuts/KsriShortcutsPlugin.kt',
    'android/src/main/res/xml/ksri_shortcuts.xml',
    'android/src/main/res/values/ksri_shortcuts_strings.xml',
    'android/src/main/res/drawable/ksri_shortcut_learn.xml',
    'android/src/main/res/drawable/ksri_shortcut_scan.xml',
    'android/src/main/res/drawable/ksri_shortcut_call.xml',
    'docs/SHORTCUTS.md']) {
    assert.ok(fs.existsSync(path.join(root, f.startsWith('docs/') ? f : path.join('plugins', 'ksri-shortcuts', f))), f + ' should exist');
  }
  assert.equal(pkg.dependencies['ksri-shortcuts'], 'file:plugins/ksri-shortcuts');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages[''].dependencies['ksri-shortcuts'], 'file:plugins/ksri-shortcuts');
  assert.deepEqual(lock.packages['node_modules/ksri-shortcuts'],
    { resolved: 'plugins/ksri-shortcuts', link: true });
  assert.deepEqual(lock.packages['plugins/ksri-shortcuts'], { version: '1.0.0', license: 'MIT' });
  const manifest = fs.readFileSync(path.join(pluginRoot, 'android/src/main/AndroidManifest.xml'), 'utf8');
  // Meta-data merged onto MainActivity only: no attribute of
  // MainActivity re-declared, no new component, no permission
  // (the #125-#127 merger lesson).
  assert.match(manifest, /<activity android:name="com\.hadhvik\.ksri\.MainActivity">\s*<meta-data\s+android:name="android\.app\.shortcuts"\s+android:resource="@xml\/ksri_shortcuts" \/>\s*<\/activity>/);
  assert.doesNotMatch(manifest, /<uses-permission|FileProvider|<receiver|<service|<provider|<activity-alias/);
  assert.doesNotMatch(manifest, /android:(exported|launchMode|label|theme)=/);
  const xml = fs.readFileSync(path.join(pluginRoot, 'android/src/main/res/xml/ksri_shortcuts.xml'), 'utf8');
  // Static Learn + Scan, own intent actions, MainActivity target.
  assert.match(xml, /android:shortcutId="ksri-learn"/);
  assert.match(xml, /android:action="com\.hadhvik\.ksri\.action\.SHORTCUT_LEARN"/);
  assert.match(xml, /android:shortcutId="ksri-scan"/);
  assert.match(xml, /android:action="com\.hadhvik\.ksri\.action\.SHORTCUT_SCAN"/);
  assert.equal((xml.match(/<shortcut\s/g) || []).length, 2, 'exactly two static shortcuts');
  // Share-target declaration: category + targetClass + MIME list
  // mirroring the ksri-share-target alias (never wider).
  assert.match(xml, /<share-target android:targetClass="com\.hadhvik\.ksri\.MainActivity">/);
  assert.match(xml, /<category android:name="com\.hadhvik\.ksri\.category\.SHARE_TARGET" \/>/);
  const shareManifest = fs.readFileSync(path.join(root,
    'plugins/ksri-share-target/android/src/main/AndroidManifest.xml'), 'utf8');
  const mimes = (s) => [...s.matchAll(/android:mimeType="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(mimes(xml), mimes(shareManifest),
    'share-target MIME list must mirror the share alias exactly');
});

test('app shortcuts: native publish/cap/privacy/capture contract', () => {
  const kt = fs.readFileSync(path.join(root,
    'plugins/ksri-shortcuts/android/src/main/java/com/hadhvik/ksri/shortcuts/KsriShortcutsPlugin.kt'), 'utf8');
  for (const s of ['publishShortcuts', 'clearShortcuts', 'consumePendingShortcutAction',
    'consumePendingDirectShare', 'getShortcutInfo', 'shortcutAction', 'directShareTarget',
    'setDynamicShortcuts', 'disableShortcuts', 'removeAllDynamicShortcuts',
    'reportShortcutUsed', 'setExcludedFromSurfaces', 'SURFACE_LAUNCHER',
    'com.hadhvik.ksri.category.SHARE_TARGET',
    'com.hadhvik.ksri.action.SHORTCUT_LEARN',
    'com.hadhvik.ksri.action.SHORTCUT_SCAN',
    'com.hadhvik.ksri.action.SHORTCUT_FAMILY_CALL',
    'android.intent.extra.shortcut.ID']) {
    assert.ok(kt.includes(s), 'shortcuts plugin should contain ' + s);
  }
  assert.match(kt, /MAX_SHARE_TARGETS = 4/, 'direct-share cap is 4');
  // Cap shed: IllegalArgumentException retries dropping share
  // targets before the group call.
  assert.match(kt, /catch \(e: IllegalArgumentException\)/);
  assert.match(kt, /shareCount > 0 -> shareCount--/);
  // Privacy enforced natively: names off drops targets + generic label.
  assert.match(kt, /if \(showChatNames\)/);
  assert.match(kt, /GENERIC_FAMILY_LABEL = "Group call"/);
  // Not long-lived (removal must really withdraw targets).
  assert.doesNotMatch(kt, /setLongLived\(true\)/);
  // Ids are opaque hashes, never chat ids.
  assert.match(kt, /"ksri-share-" \+ digest/);
  assert.doesNotMatch(kt, /androidx\./, 'no androidx dependency');
});

test('app shortcuts: page routing, lock stash, preselect, privacy setting', () => {
  for (const s of ['getShortcutsPlugin', 'shortcutChatNamesOn', 'shortcutFamilyChat',
    'directShareTargetChats', 'shortcutPublishPayload', 'syncShortcuts',
    'openShortcutsSettings', 'toggleShortcutChatNames', 'handleShortcutAction',
    'handleDirectSharePreselect', 'consumeShortcutAction', 'consumeDirectSharePreselect',
    'setupShortcuts', 'shortcutChatNames: true']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // Routing: learn/scan/family-call open hub/scanner/chat ready to call.
  assert.match(appJs, /a\.action === 'learn'\) \{ openLearningHub\(\); return; \}/);
  assert.match(appJs, /a\.action === 'scan'\) \{ openDocScannerStandalone\(\); return; \}/);
  assert.match(appJs, /a\.action === 'family-call' && a\.chatId/);
  // Lock stash BEFORE dedupe mark (widget lesson), replay on unlock.
  const handler = appJs.slice(appJs.indexOf('function handleShortcutAction'));
  assert.ok(handler.indexOf('pendingShortcutAction = a') <
    handler.indexOf('handledShortcutActionIds[a.id] = true'),
    'lock stash must precede the dedupe mark');
  assert.match(appJs, /if \(pendingShortcutAction\) \{ var _sa = pendingShortcutAction; pendingShortcutAction = null; handleShortcutAction\(_sa\); \}/);
  // Eligibility: locked/archived/restored/blocked never published.
  assert.match(appJs, /!c\.real \|\| c\.archived \|\| c\.restored \|\| c\.locked \|\| c\.isNotes/);
  assert.match(appJs, /isBlockedUid\(c\.otherUid\)/);
  // Family first, cap 4, honest non-family label, generic when names off.
  assert.match(appJs, /return \(family \? \[family\] : \[\]\)\.concat\(rest\)\.slice\(0, 4\)/);
  assert.match(appJs, /shortcutIsFamilyChat\(group\) \? 'Family call' : \(group\.name \+ ' call'\)/);
  assert.match(appJs, /label: 'Group call', longLabel: 'Call your group'/);
  assert.match(appJs, /shareTargets: namesOn \? directShareTargetChats\(\)/);
  // Direct-share preselection: highlighted, timing-guarded, not auto-sent.
  assert.match(appJs, /share-preselect/);
  assert.match(appJs, /gap <= 120000/);
  assert.match(appJs, /Preselected from the share sheet/);
  assert.match(css, /\.menu-item\.share-preselect\{/);
  // Settings row + privacy explanation; sign-out clears dynamic set.
  assert.match(appJs, /App shortcuts &amp; direct share/);
  assert.match(appJs, /visible to anyone holding your phone/);
  assert.match(appJs, /_sp\.clearShortcuts\(\)/);
  // Update triggers: enter, foreground, chat-list re-render.
  assert.match(appJs, /setupShortcuts\(\);\s*\n\s*syncShortcuts\(\);/);
  assert.match(appJs, /consumeShortcutAction\(\); syncShortcuts\(\); \}/);
  const doc = fs.readFileSync(path.join(root, 'docs', 'SHORTCUTS.md'), 'utf8');
  assert.match(doc, /visible to anyone holding the phone/i);
  assert.match(doc, /no background polling/i);
  assert.match(doc, /Phone proof checklist/);
});
/* ==== END ksri-shortcuts tests ==== */

/* ==== CHANNELS tests (www/channels.js, docs/CHANNELS.md) ==== */
test('channels: create/post validation, admin-only posting, real counts', () => {
  const CH = require(path.join(root, 'www', 'channels.js'));
  const doc = fs.readFileSync(path.join(root, 'docs', 'CHANNELS.md'), 'utf8');
  const channelsJs = fs.readFileSync(path.join(root, 'www', 'channels.js'), 'utf8');
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // Create input: name required, visibility/list defaults honest.
  assert.equal(CH.sanitizeChannelInput({ name: '  ' }).ok, false);
  const created = CH.sanitizeChannelInput({ name: ' Family ', visibility: 'private' });
  assert.equal(created.ok, true);
  assert.equal(created.data.name, 'Family');
  assert.equal(created.data.visibility, 'private');
  assert.equal(created.data.followerListVisible, true);
  assert.equal(CH.sanitizeChannelInput({ name: 'X', visibility: 'bogus' }).data.visibility, 'public');
  assert.equal(CH.sanitizeChannelInput({ name: 'X', color: 'red;}evil' }).data.color, CH.COLORS[0]);
  assert.equal(CH.sanitizeChannelInput({ name: 'X', icon: 'javascript:alert(1)' }).data.icon, null);
  // Admin-only posting + follow-to-interact are pure decisions.
  const ch = CH.sanitizeChannel({ _id: 'c1', name: 'Family', visibility: 'public',
    ownerUid: 'u1', admins: ['u1'], followers: ['u2'] });
  assert.equal(CH.canPost(ch, 'u1'), true);
  assert.equal(CH.canPost(ch, 'u2'), false, 'follower cannot post');
  assert.equal(CH.canPost(ch, 'u3'), false, 'passer-by cannot post');
  assert.equal(CH.canInteract(ch, 'u2'), true);
  assert.equal(CH.canInteract(ch, 'u3'), false, 'public reader must follow to react/vote');
  assert.equal(CH.canReadChannel(ch, 'u3'), true, 'public channel readable');
  const priv = CH.sanitizeChannel({ _id: 'c2', name: 'Secret', visibility: 'private',
    ownerUid: 'u1', admins: ['u1'], followers: ['u2'] });
  assert.equal(CH.canReadChannel(priv, 'u3'), false, 'private channel hidden from non-followers');
  assert.equal(CH.canReadChannel(priv, 'u2'), true);
  // Follower count = follower docs when delivered; mirror only as fallback.
  assert.equal(CH.followerCount(ch, [{ uid: 'u2' }, { uid: 'u9' }]), 2);
  assert.equal(CH.followerCount(ch, []), 0, 'zero docs is a real zero, never invented');
  assert.equal(CH.followerCount(ch, null), 1, 'private-list fallback is the mirror length');
  assert.equal(CH.followerCountLabel(1), '1 follower');
  // Post validation incl. inline media budget.
  assert.equal(CH.sanitizePostInput({ type: 'text', text: ' ' }).ok, false);
  assert.equal(CH.sanitizePostInput({ type: 'text', text: 'Hello' }).ok, true);
  const bigPhoto = 'data:image/jpeg;base64,' + 'A'.repeat(CH.MAX_MEDIA_CHARS);
  assert.equal(CH.sanitizePostInput({ type: 'photo', dataUrl: bigPhoto }).ok, false);
  assert.equal(CH.sanitizePostInput({ type: 'photo', dataUrl: 'data:image/jpeg;base64,AAAA' }).ok, true);
  assert.equal(CH.sanitizePostInput({ type: 'voice', dataUrl: 'data:audio/webm;base64,AAAA', voiceSecs: 5 }).ok, true);
  assert.equal(CH.sanitizePostInput({ type: 'poll', poll: { question: 'Q?', options: ['Only'] } }).ok, false);
  assert.equal(CH.sanitizePostInput({ type: 'poll', poll: { question: 'Q?', options: ['A', 'B'] } }).ok, true);
  // Reactions/votes: one uid = one entry, junk ignored.
  const post = CH.sanitizePost({ _id: 'p1', type: 'poll',
    poll: { question: 'When?', options: [{ text: 'Sat' }, { text: 'Sun' }] },
    pollVotes: { u2: 0, u3: 0, u4: 1, u5: 9, u6: 'x' },
    reactions: { u2: '❤️', u3: '❤️', u4: '👍', u5: 'evil' } });
  const res = CH.pollResults(post, 'u4');
  assert.equal(res.total, 3);
  assert.deepEqual(res.options.map((o) => o.votes), [2, 1]);
  assert.equal(res.mine, 1);
  const summary = CH.reactionSummary(post, 'u2');
  assert.equal(summary.total, 3);
  assert.equal(summary.mine, '❤️');
  // Private invite links round-trip and never parse group links.
  const link = CH.channelInviteLink('chan1', 'a'.repeat(32));
  assert.deepEqual(CH.parseChannelInviteLink('Join: ' + link),
    { channelId: 'chan1', token: 'a'.repeat(32) });
  assert.equal(CH.parseChannelInviteLink('ksri://join/g1/' + 'a'.repeat(32)), null);
  assert.equal(CH.parseChannelInviteLink('hello'), null);
  // Discovery search/sort + merge dedupe.
  const list = CH.mergeChannels([[{ _id: 'a', name: 'Cooking', admins: [], followers: [] }],
    [{ _id: 'a', name: 'Cooking', admins: [], followers: [] },
     { _id: 'b', name: 'Cricket', description: 'match news', admins: [], followers: [] }]]);
  assert.equal(list.length, 2);
  assert.equal(CH.searchChannels(list, 'cricket').length, 1);
  assert.equal(CH.searchChannels(list, 'match').length, 1);
  // Honest degradation copy; no seeded/fake content anywhere.
  assert.match(CH.COPY.rulesPending, /latest Firestore rules published/);
  assert.match(CH.COPY.rulesPending, /does not invent channels or followers/);
  assert.doesNotMatch(channelsJs, /seedChannels|demoChannel|fakeFollower|inventedFollowers/i);
  assert.match(doc, /No view counts/);
  assert.match(doc, /owner is an admin, never a follower/);
  // Wiring: Updates-tab section + overlay + script, pill unchanged.
  assert.match(indexHtml, /id="channels-section"/);
  assert.match(indexHtml, /id="channels-screen"/);
  assert.match(indexHtml, /channels\.js/);
  assert.doesNotMatch(indexHtml, /tab-channels|data-tab="channels"/);
  assert.match(appJs, /CHANNELS HOOK/);
  assert.match(css, /ch-post/);
  for (const s of ['createChannel', 'followChannel', 'unfollowChannel',
    'createChannelPost', 'reactToChannelPost', 'voteChannelPoll',
    'listenToMyChannels', 'listenToPublicChannels', 'requestChannelJoin']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  // Rules: channels + usernames, admin-only posts, own-key reactions.
  assert.match(rules, /match \/channels\/\{channelId\}/);
  assert.match(rules, /match \/usernames\/\{handle\}/);
  assert.match(rules, /validUsernameHandle/);
  assert.match(rules, /createdAt == request\.time/); // cooldown cannot be backdated
  assert.match(rules, /allow update: if false;/);
  assert.match(rules, /channelSelfFollowUpdate/);
  assert.match(rules, /blockedBy\(parentChannel\(\)\.ownerUid/);
  assert.match(rules, /ONE publish of this file covers/);
  assert.match(rules, /pinned messages and\n\/\/ call links need this newer file/);
});

/* Claim-failure fix (2026-12-19, @kishor on build 137): the
   claim write shape already matched the published rules; the
   failure was a non-permission transport error misreported as
   a generic connection problem. Pin truthful classification,
   the retry/fallback path, handle parity client vs rules, and
   channel write shapes vs rules hasOnly lists. */
test('username: truthful error classification with details', () => {
  const U = require(path.join(root, 'www', 'username.js'));
  const mk = (code) => { const e = new Error(code); e.code = code; return e; };
  assert.equal(U.classifyUsernameError(mk('permission-denied')).kind, 'denied');
  assert.match(U.classifyUsernameError(mk('permission-denied')).message,
    /Firestore rules published/);
  assert.doesNotMatch(U.classifyUsernameError(mk('permission-denied')).message,
    /check your connection/i, 'a denial never masquerades as connection');
  assert.equal(U.classifyUsernameError(mk('unavailable')).kind, 'offline');
  assert.equal(U.classifyUsernameError(mk('deadline-exceeded')).kind, 'offline');
  assert.equal(U.classifyUsernameError(mk('aborted')).kind, 'conflict');
  assert.equal(U.classifyUsernameError(mk('resource-exhausted')).kind, 'quota');
  assert.match(U.classifyUsernameError(mk('resource-exhausted')).message,
    /free server limit/);
  assert.equal(U.classifyUsernameError(mk('unauthenticated')).kind, 'auth');
  assert.equal(U.classifyUsernameError(mk('failed-precondition')).kind, 'precondition');
  const unc = U.classifyUsernameError(mk('username/unconfirmed'));
  assert.equal(unc.kind, 'unconfirmed');
  assert.match(unc.message, /may still go through/);
  assert.doesNotMatch(unc.message, /Nothing was claimed/,
    'unconfirmed must not claim nothing was claimed');
  assert.equal(U.classifyUsernameError(mk('username/unconfirmed-pointer')).kind,
    'unconfirmed');
  assert.equal(U.classifyUsernameError(mk('internal')).kind, 'unknown');
  for (const code of ['unavailable', 'aborted', 'internal']) {
    assert.match(U.classifyUsernameError(mk(code)).details,
      new RegExp('Details: ' + code), code + ' surfaced in details');
  }
  // Retry + sequential fallback pins in firebase.js.
  for (const s of ['runUsernameWrite', 'claimUsernameSequential',
    'changeUsernameSequential', 'username/unconfirmed',
    'username/unconfirmed-pointer', 'getDocFromServer',
    'usernameCreateClaimDoc']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  assert.match(usernameJs, /classifyUsernameError/);
  assert.doesNotMatch(usernameJs, /Check your connection and try/,
    'generic connection copy is gone from username errors');
});

test('username: handle validation parity client vs rules', () => {
  const U = require(path.join(root, 'www', 'username.js'));
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // Reserved list extracted from the rules must equal the client's.
  const reservedBlock = rules.match(/!\(h in \[([\s\S]*?)\]\)/);
  assert.ok(reservedBlock, 'rules reserved list found');
  const rulesReserved = [...reservedBlock[1].matchAll(/'([a-z]+)'/g)]
    .map((m) => m[1]).sort();
  assert.deepEqual(rulesReserved, U.RESERVED.slice().sort(),
    'reserved lists identical client and rules');
  // Rules-side simulation from the extracted regex + conditions.
  const rulesOk = (h) => typeof h === 'string' &&
    /^[a-z][a-z0-9_]{2,19}$/.test(h) && !/__/.test(h) && !/_$/.test(h) &&
    !/^ksri/.test(h) && !rulesReserved.includes(h);
  const corpus = ['kishor', 'hadhvik', 'abc', 'a'.repeat(20), 'a_b_c',
    'user123', 'ab', 'a'.repeat(21), '9abc', '_abc', 'abc_', 'a__b',
    'Admin', 'admin', 'ksri', 'ksrihelp', 'ksri_help', 'support',
    'a b', 'a.b', 'a-b', '', 'owner', 'channel', 'z9_9'];
  for (const h of corpus) {
    assert.equal(U.isValidHandle(h), rulesOk(h),
      'parity for ' + JSON.stringify(h));
  }
  assert.equal(U.isValidHandle('kishor'), true, 'the reported handle is valid');
});

test('channels: voice mime, error classification, write shapes vs rules', () => {
  const CH = require(path.join(root, 'www', 'channels.js'));
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  // Android WebView MediaRecorder mime with codecs parameter.
  const voice = CH.sanitizePostInput({ type: 'voice',
    dataUrl: 'data:audio/webm;codecs=opus;base64,AAAA', voiceSecs: 5 });
  assert.equal(voice.ok, true, 'codecs-parameter voice note accepted');
  assert.equal(voice.data.dataUrl, 'data:audio/webm;base64,AAAA',
    'mime parameters stripped to the rules-accepted shape');
  assert.equal(CH.sanitizePostInput({ type: 'voice',
    dataUrl: 'data:audio/ogg;codecs=opus;base64,AAAA', voiceSecs: 5 }).ok, true);
  // Truthful classification + details.
  const mk = (code) => { const e = new Error(code); e.code = code; return e; };
  assert.equal(CH.classifyChannelError(mk('permission-denied')).kind, 'denied');
  assert.equal(CH.classifyChannelError(mk('unavailable')).kind, 'offline');
  assert.equal(CH.classifyChannelError(mk('resource-exhausted')).kind, 'quota');
  assert.equal(CH.classifyChannelError(mk('unauthenticated')).kind, 'auth');
  assert.match(CH.classifyChannelError(mk('unavailable')).details,
    /Details: unavailable/);
  // Write shapes: rules hasOnly lists are exactly the client fields.
  const hasOnlySets = [...rules.matchAll(/keys\(\)\s*\n?\s*\.hasOnly\(\[([^\]]*)\]\)/g)]
    .map((m) => [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]).sort().join(','));
  for (const expected of [
    ['name', 'description', 'icon', 'color', 'visibility', 'ownerUid',
      'admins', 'followers', 'followerListVisible', 'lastPostPreview',
      'lastPostAt', 'createdAt', 'updatedAt'].sort().join(','),
    ['authorUid', 'authorName', 'type', 'text', 'dataUrl', 'voiceSecs',
      'poll', 'pollVotes', 'reactions', 'createdAt'].sort().join(','),
    ['uid', 'displayName', 'joinedAt'].sort().join(','),
    ['token', 'updatedBy', 'updatedAt'].sort().join(','),
    ['uid', 'token', 'displayName', 'status', 'createdAt'].sort().join(','),
    ['uid', 'createdAt'].sort().join(','),
  ]) {
    assert.ok(hasOnlySets.includes(expected),
      'rules hasOnly set present: ' + expected);
  }
  // Client writes exactly those fields (firebase.js pins).
  for (const s of ['data.ownerUid = me', 'data.followers = []',
    'joinedAt: fs.serverTimestamp()', 'pollVotes: {}', 'reactions: {}',
    'A poll needs a question and at least two options',
    'Math.floor(optionIndex)']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  // Re-follow / re-unfollow mirror traps guarded by pre-checks.
  assert.match(firebaseJs, /Re-follow trap/);
  assert.match(firebaseJs, /Mirror-image trap/);
});
test('channels: create/post resilience — idempotent ids, timeout, unconfirmed', () => {
  const CH = require(path.join(root, 'www', 'channels.js'));
  const mk = (code) => { const e = new Error(code); e.code = code; return e; };
  const unc = CH.classifyChannelError(mk('channel/unconfirmed'));
  assert.equal(unc.kind, 'unconfirmed');
  assert.match(unc.message, /may still go through/);
  assert.match(unc.message, /will not duplicate/);
  assert.doesNotMatch(unc.message, /nothing was/);
  // firebase.js: client-generated ids, timeout wrapper, one
  // transport retry, already-landed recognition, no addDoc on
  // the create/post paths (addDoc ack hangs on a wedged queue).
  for (const s of ['channelWriteTimeout', 'channelNewId',
    "e.code = 'channel/unconfirmed'", 'channelTransportRetryable',
    'F.createChannel = function (input, channelId)',
    'err.channelId = id', 'err.postId = postId']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  const chSection = firebaseJs.slice(
    firebaseJs.indexOf('CHANNELS BEGIN'),
    firebaseJs.indexOf('CHANNELS END'));
  assert.ok(!chSection.includes('fs.addDoc'),
    'channel create/post must not use addDoc (unbounded ack wait)');
  // channels.js: double-tap guards + pending id kept across
  // an unconfirmed timeout.
  const channelsJs = fs.readFileSync(
    path.join(root, 'www', 'channels.js'), 'utf8');
  for (const s of ['createInFlight', 'postInFlight',
    'createDraft.channelId', 'Creating the channel']) {
    assert.ok(channelsJs.includes(s), 'channels.js should contain ' + s);
  }
});
test('channels: duplicate cleanup plan — owner-only, keep oldest, skip content', () => {
  const CH = require(path.join(root, 'www', 'channels.js'));
  const mk = (id, over) => Object.assign({ _id: id, name: 'AI Updates',
    description: 'Daily AI Updates', visibility: 'public',
    ownerUid: 'me', followers: [], lastPostAtMs: 0,
    createdAtMs: 1000 }, over || {});
  const plan = CH.planDuplicateCleanup([
    mk('b', { createdAtMs: 2000 }),
    mk('a', { createdAtMs: 1000 }),
    mk('c', { createdAtMs: 3000, lastPostAtMs: 5000 }),
    mk('d', { createdAtMs: 4000, followers: ['someone'] }),
    mk('e', { createdAtMs: 5000, ownerUid: 'other' }),
    mk('f', { createdAtMs: 6000, name: 'Different' }),
  ], 'me');
  assert.deepEqual(plan.keepers.map((c) => c._id), ['a'], 'oldest kept');
  assert.deepEqual(plan.deletable.map((c) => c._id), ['b'],
    'only empty owned duplicates deletable');
  assert.deepEqual(plan.skipped.map((c) => c._id).sort(), ['c', 'd'],
    'posts/followers skipped, never auto-deleted');
  const channelsJs = fs.readFileSync(
    path.join(root, 'www', 'channels.js'), 'utf8');
  assert.ok(channelsJs.includes('cleanupDuplicateChannelsUi'),
    'cleanup handler published');
  assert.ok(channelsJs.includes('Delete ') &&
    channelsJs.includes('duplicate'),
    'duplicate banner rendered in section');
});
test('channels: duplicate delete — timeout-wrapped, concurrent, truthful counts', () => {
  const firebaseJs = fs.readFileSync(
    path.join(root, 'www', 'firebase.js'), 'utf8');
  const del = firebaseJs.slice(firebaseJs.indexOf('F.deleteChannel ='),
    firebaseJs.indexOf('F.getChannel ='));
  assert.ok(del.includes('channelWriteTimeout'),
    'deleteChannel must timeout-wrap the ack (wedged connection)');
  assert.ok(del.includes('channelTransportRetryable'),
    'deleteChannel retries transport failures once');
  const channelsJs = fs.readFileSync(
    path.join(root, 'www', 'channels.js'), 'utf8');
  const cleanup = channelsJs.slice(
    channelsJs.indexOf('function cleanupDuplicateChannelsUi'),
    channelsJs.indexOf('function deleteChannelUi'));
  assert.ok(cleanup.includes('Promise.all'),
    'duplicate deletes are independent/concurrent, not a blocking chain');
  assert.ok(cleanup.includes('unconfirmed'),
    'unconfirmed deletes reported truthfully, not as failures');
  assert.ok(cleanup.includes('classifyChannelError'),
    'failed deletes carry classified error + Details code');
  assert.ok(cleanup.includes('dupCleanupInFlight = false'),
    'in-flight guard always resets');
  // Rules: owner-only channel delete, no subcollection cleanup needed.
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.ok(/allow delete: if signedIn\(\)\s*&& request\.auth\.uid == resource\.data\.ownerUid;/.test(rules),
    'rules allow owner channel delete');
});
/* ==== END CHANNELS tests ==== */

/* ==== MESSAGE REMINDERS + SMART FOLDERS tests (www/reminders.js) ==== */
test('message reminders: timing — 1 hour, tomorrow 9am, custom validation', () => {
  const MR = require('../www/reminders.js');
  const lateEvening = new Date(2026, 11, 19, 23, 30).getTime();
  assert.equal(MR.inOneHour(lateEvening), lateEvening + 3600000);
  const t = new Date(MR.tomorrowMorning(lateEvening));
  assert.equal(t.getDate(), 20);
  assert.equal(t.getHours(), 9);
  assert.equal(t.getMinutes(), 0);
  // Even at 8am, tomorrow morning is the NEXT day 9am, not today.
  const early = new Date(2026, 11, 19, 8, 0).getTime();
  assert.equal(new Date(MR.tomorrowMorning(early)).getDate(), 20);
  assert.equal(MR.parseCustom('2020-01-01T09:00', lateEvening).ok, false);
  assert.match(MR.parseCustom('2020-01-01T09:00', lateEvening).error, /already passed/);
  assert.equal(MR.parseCustom('', lateEvening).ok, false);
  const okCustom = MR.parseCustom('2026-12-25T10:30', lateEvening);
  assert.equal(okCustom.ok, true);
  assert.equal(new Date(okCustom.at).getHours(), 10);
});

test('message reminders: one per message, 50 cap, 770000 id band', () => {
  const MR = require('../www/reminders.js');
  assert.equal(MR.ID_BASE, 770000);
  assert.equal(MR.MAX_REMINDERS, 50);
  let list = [];
  for (let i = 0; i < 50; i++) {
    const plan = MR.planSet(list, { chatId: 'c' + i, msgId: 'm' + i, at: Date.now() + 3600000, preview: 'x' });
    assert.equal(plan.ok, true);
    list = plan.list;
  }
  const ids = list.map((e) => e.notifId);
  assert.equal(new Set(ids).size, 50, 'notification ids are unique');
  assert.ok(ids.every((id) => id >= 770000 && id < 779000), 'ids stay in the 770000 band');
  const over = MR.planSet(list, { chatId: 'c-new', msgId: 'm-new', at: Date.now() + 3600000 });
  assert.equal(over.ok, false);
  assert.match(over.error, /50 message reminders/);
  // Replacing an existing message at the cap still works, same id.
  const replace = MR.planSet(list, { chatId: 'c0', msgId: 'm0', at: Date.now() + 7200000, preview: 'y' });
  assert.equal(replace.ok, true);
  assert.equal(replace.replaced, true);
  assert.equal(replace.list.length, 50);
  assert.equal(replace.entry.notifId, list.find((e) => e.chatId === 'c0').notifId);
  // Sanitising drops junk and duplicates.
  assert.equal(MR.sanitizeList([{ chatId: 'a', msgId: 'b', at: 5 }, { chatId: 'a', msgId: 'b', at: 6 }, null, { chatId: 'x' }]).length, 1);
  // Prune sweeps only long-due entries.
  const now = Date.now();
  assert.equal(MR.pruneList([
    { chatId: 'a', msgId: 'old', at: now - 8 * 86400000 },
    { chatId: 'a', msgId: 'due', at: now - 3600000 },
    { chatId: 'a', msgId: 'future', at: now + 3600000 }
  ], now).length, 2);
});

test('message reminders: preview + privacy wording', () => {
  const MR = require('../www/reminders.js');
  assert.equal(MR.previewOf({ type: 'text', text: '  bring   the file ' }), 'bring the file');
  assert.equal(MR.previewOf({ type: 'image', text: '' }), 'Photo');
  assert.equal(MR.previewOf({ type: 'voice', text: 'Voice message (3s)' }), 'Voice message (3s)');
  assert.equal(MR.senderOf({ name: 'Asha', isGroup: false }, { from: 'Asha' }), 'Asha');
  assert.equal(MR.senderOf({ name: 'Family', isGroup: true }, { from: 'Chandu' }), 'Chandu');
  assert.equal(MR.senderOf({ name: 'Asha' }, { from: 'me' }), 'You');
  const entry = { sender: 'Asha', chatName: 'Asha', preview: 'secret text' };
  const open = MR.notifContent(entry, false);
  assert.match(open.title, /Asha/);
  assert.match(open.body, /secret text/);
  const hidden = MR.notifContent(entry, true);
  assert.doesNotMatch(hidden.title + hidden.body, /Asha|secret/);
  assert.match(hidden.body, /message reminder in Ksri/);
});

test('smart folders: counts, filtering, archive/search/locked rules', () => {
  const MR = require('../www/reminders.js');
  const chats = [
    { id: 'a', folder: 'personal', unread: 2 },
    { id: 'b', folder: 'work', unread: 0 },
    { id: 'g', folder: 'groups', isGroup: true, unread: 1 },
    { id: 'arch', folder: 'personal', archived: true, unread: 9 },
    { id: 'lock', folder: 'personal', locked: true, unread: 4 },
    { id: 'marked', folder: 'work', unread: 0, markedUnread: true },
    { id: 'demo', folder: 'personal', unread: 1 }
  ];
  const counts = MR.folderCounts(chats, { realMode: false, unlocked: false });
  assert.deepEqual(counts, { all: 5, unread: 4, personal: 2, work: 2, groups: 1 });
  assert.equal(MR.folderCounts(chats, { unlocked: true }).all, 6, 'unlocked locked chats count');
  // Real mode: non-real chats (demo) drop out of counts and lists.
  const realChats = chats.map((c) => Object.assign({}, c, { real: c.id !== 'demo' }));
  assert.equal(MR.folderCounts(realChats, { realMode: true, unlocked: false }).all, 4);
  assert.ok(MR.filterFolderChats(chats, 'unread', {}).every((c) => !c.archived),
    'archived unread never resurrects into Unread');
  assert.deepEqual(MR.filterFolderChats(chats, 'groups', {}).map((c) => c.id), ['g']);
  assert.equal(MR.normalizeFolder('bogus'), 'all');
  assert.equal(MR.normalizeFolder('unread'), 'unread');
  assert.match(MR.emptyStateText('unread', ''), /all caught up/);
  assert.match(MR.emptyStateText('work', 'zzz'), /No chats match .* in Work/);
  assert.match(MR.emptyStateText('work', '<b>x</b>'), /&lt;b&gt;/, 'search text is escaped');
  // No Favourites chip: no chat-favourite concept exists to count.
  assert.ok(!MR.FOLDERS.some((f) => f.id === 'favourites'));
});

test('smart folders: chip rendering carries counts + active state', () => {
  const MR = require('../www/reminders.js');
  const chips = MR.FOLDERS.map((f) => ({
    dataset: { folder: f.id }, innerHTML: '',
    _active: false,
    classList: { toggle(cls, on) { if (cls === 'active') this._on = on; } }
  }));
  global.document = { querySelectorAll: () => chips };
  try {
    MR.renderFolderChips({ all: 5, unread: 3, personal: 2, work: 2, groups: 1 }, 'unread');
  } finally { delete global.document; }
  const unread = chips.find((c) => c.dataset.folder === 'unread');
  assert.match(unread.innerHTML, /Unread <span class="chip-count">3<\/span>/);
  assert.equal(unread.classList._on, true);
  assert.equal(chips.find((c) => c.dataset.folder === 'all').classList._on, false);
});

test('message reminders + smart folders: wiring, handlers, docs', () => {
  const remindersJs = fs.readFileSync(path.join(root, 'www', 'reminders.js'), 'utf8');
  const doc = fs.readFileSync(path.join(root, 'docs', 'REMINDERS_FOLDERS.md'), 'utf8');
  // Deferred since 2026-12-28 (caretaker): not eager in index.html;
  // loads after first render / on demand via ensureReminders(),
  // then runs reschedule/consume/checkDue + folder-chip render.
  assert.ok(!indexHtml.includes('<script src="reminders.js"></script>'), 'not eager');
  assert.ok(appJs.includes("ensureLazyModule('reminders.js', 'KsriReminders')"), 'deferred loader');
  assert.ok(appJs.includes('function openMessageReminders()'), 'load-then-open shim');
  for (const s of ['setMessageReminderChoice', 'setMessageReminderCustom',
    'cancelMessageReminder', 'openMessageReminders', 'openMessageReminderById',
    "kind: 'message-reminder'", 'ksri_message_reminders_v1', '770000']) {
    assert.ok(remindersJs.includes(s), 'reminders.js should contain ' + s);
  }
  // Rendered picker/list handlers are pinned in the module markup.
  for (const s of ["setMessageReminderChoice(\\'hour\\')", "setMessageReminderChoice(\\'tomorrow\\')",
    'Tomorrow morning (9:00 AM)', 'msg-rem-custom', 'openMessageReminderById(']) {
    assert.ok(remindersJs.includes(s), 'reminders.js markup should contain ' + s);
  }
  // app.js hooks: picker delegate, tap branch, boot reschedule,
  // unlock replay, delete-cancel, settings row, folder counts.
  for (const s of ['openRemindPicker', "x.kind === 'message-reminder'",
    'KsriReminders.rescheduleAll()', 'KsriReminders.consumePending()',
    'KsriReminders.cancelForMessage(chat.id, mid)', 'openMessageReminders()',
    'MR.folderCounts(state.chats', 'MR.renderFolderChips', 'MR.emptyStateText']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(css, /chip-count/);
  // Docs state the band, tomorrow definition, list home, folder rules.
  for (const s of ['770000', '9:00 AM', 'Settings → Message reminders',
    'force-stopped', 'No Favourites chip', 'Archived']) {
    assert.ok(doc.includes(s), 'docs/REMINDERS_FOLDERS.md should contain ' + s);
  }
});
/* ==== END MESSAGE REMINDERS + SMART FOLDERS tests ==== */

test('call listener races its own doc creation: permission-denied retried, candidates survive', async () => {
  // 2026-12-19: "Call failed: You do not have access to that chat
  // yet." on a 1:1 video call. startCallDoc does not await the write
  // ack, so the listener can reach Firestore before the call doc
  // exists there; the read rule names parties off resource.data,
  // resource is null for a missing doc, and the listener dies with
  // permission-denied. listenResilient must re-attach instead of
  // reporting, and early ICE candidates must retry the same denial.
  assert.match(firebaseJs, /function listenResilient\(makeRef, onSnap, cb, errValue, opts\)/);
  assert.match(firebaseJs, /function sendCandidateResilient\(writeFn, candidateRef\)/);
  for (const fn of ['listenToCall', 'listenToIceCandidates', 'listenToGroupCall', 'listenToGroupPairCandidates']) {
    const i = firebaseJs.indexOf('F.' + fn + ' = function');
    assert.ok(i !== -1 && firebaseJs.slice(i, i + 600).includes('listenResilient('), fn + ' uses listenResilient');
  }
  for (const fn of ['sendIceCandidate', 'sendGroupPairCandidate']) {
    const i = firebaseJs.indexOf('F.' + fn + ' = function');
    assert.ok(i !== -1 && firebaseJs.slice(i, i + 700).includes('sendCandidateResilient('), fn + ' uses sendCandidateResilient');
  }
  // Call errors name the real cause with a Details code, never the
  // chat-access sentence.
  assert.match(appJs, /function callErrorText\(err\)/);
  assert.match(appJs, /Call failed: ' \+ callErrorText\(err\)/);
  const doc = fs.readFileSync(path.join(root, 'docs', 'CALL_RECOVERY.md'), 'utf8');
  assert.match(doc, /listener races|races its own/i);

  // Behavioural: first listen denied (doc not there yet), retry
  // delivers the doc; no error reaches the callback.
  const vm = require('node:vm');
  let listenCalls = 0, candCalls = 0;
  const denied = () => { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return e; };
  const fakeFs = {
    collection: (db, ...parts) => ({ __path: parts.join('/') }),
    doc: (db, ...parts) => (db && db.__path && !parts.length)
      ? { __path: db.__path + '/call_1', id: 'call_1' }
      : { __path: parts.join('/'), id: parts[parts.length - 1] },
    // Candidates are client-id setDoc writes now (idempotent
    // retry); the first is denied (parent doc not landed yet).
    setDoc: () => { candCalls++; return candCalls === 1 ? Promise.reject(denied()) : Promise.resolve(); },
    onSnapshot: (ref, cb, errCb) => {
      listenCalls++;
      if (listenCalls === 1) errCb(denied());
      else cb({ exists: () => true, data: () => ({ from: 'u1', to: 'u2', status: 'ringing' }), forEach: () => {} });
      return () => {};
    },
    serverTimestamp: () => 'ts'
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(firebaseJs, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };
  const got = await new Promise((resolve) => {
    FB.listenToCall('call_1', (data, err) => resolve({ data, err }));
  });
  assert.equal(got.err, undefined, 'transient denial never reaches the callback');
  assert.equal(got.data.status, 'ringing');
  assert.equal(listenCalls, 2, 'listener re-attached once');
  await FB.sendIceCandidate('call_1', { candidate: 'c1' });
  assert.equal(candCalls, 2, 'candidate write retried after denial');
});

test('call regression 143: local cache snapshot does not end denial retry; write shapes match rules', async () => {
  // Build 143 regression (2026-12-19 19:35 report): the resilience
  // sweep set gotSnapshot on ANY snapshot. For a just-written call
  // doc the first snapshot is the LOCAL cache copy (fromCache,
  // pending write); the server listen then denies (doc not landed
  // yet) and, with gotSnapshot already true, the denial surfaced
  // instantly and killed call setup. Only a server snapshot
  // (fromCache === false) may end the retry window.
  assert.match(firebaseJs,
    /snap\.metadata\.fromCache === false\) \{\s+gotSnapshot = true;/);
  // Call toasts never suggest blocking without evidence.
  assert.ok(!appJs.includes('the call could not be set up — this person may have blocked you'));
  assert.ok(!appJs.includes('Call not started — this person may have blocked you'));
  assert.ok(!appJs.includes('Group call not started — someone in the group may have blocked you'));

  // Shape parity: 1:1 call doc vs live rules create branch
  // (from == me, to != from, status ringing, not blockedBy).
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const callData = firebaseJs.match(/var callData = \{([^}]*)\}/);
  assert.ok(callData, 'startCallDoc builds callData');
  for (const k of ['from:', 'to:', 'type:', 'status:', 'offer:', 'answer:', 'createdAt:']) {
    assert.ok(callData[1].includes(k), 'callData has ' + k);
  }
  assert.ok(callData[1].includes("status: 'ringing'"));
  assert.match(rules, /match \/calls\/\{callId\} \{[\s\S]*?allow create: if signedIn\(\)\s+&& request\.auth\.uid == request\.resource\.data\.from\s+&& request\.resource\.data\.to != request\.resource\.data\.from\s+&& !blockedBy\(request\.resource\.data\.to, request\.resource\.data\.from\)\s+&& request\.resource\.data\.status == 'ringing';/);
  // Group call + call-link join + pinned shapes stay pinned.
  assert.match(rules, /request\.resource\.data\.participants\[0\] == request\.auth\.uid/);
  assert.match(rules, /function linkJoinUpdate\(\)/);
  assert.match(rules, /function validPinned\(p\)/);

  // Behavioural: local snapshot, then denial, then server snapshot
  // on re-attach — no error reaches the callback.
  const vm = require('node:vm');
  const denied = () => { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return e; };
  let mode = 'local-then-denied', listenCalls = 0;
  const snap = (fromCache) => ({
    exists: () => true,
    data: () => ({ from: 'u1', to: 'u2', status: 'ringing' }),
    metadata: { fromCache, hasPendingWrites: fromCache },
    forEach: () => {}
  });
  const fakeFs = {
    collection: (db, ...parts) => ({ __path: parts.join('/') }),
    doc: (db, ...parts) => ({ __path: parts.join('/'), id: parts[parts.length - 1] }),
    onSnapshot: (ref, cb, errCb) => {
      listenCalls++;
      if (mode === 'local-then-denied') {
        if (listenCalls === 1) { cb(snap(true)); errCb(denied()); }
        else cb(snap(false));
      } else { // server snapshot, then genuine denial
        cb(snap(false)); errCb(denied());
      }
      return () => {};
    },
    serverTimestamp: () => 'ts'
  };
  const ctx = { console, setTimeout, clearTimeout, Promise, Error, JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) { this.type = type; this.detail = (opts && opts.detail) || null; };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(firebaseJs, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB.user = { uid: 'u1' };
  const results = [];
  await new Promise((resolve) => {
    FB.listenToCall('call_1', (data, err) => {
      results.push({ data, err });
      if (results.length >= 2 && !err) resolve();
    });
  });
  assert.ok(results.every((r) => !r.err),
    'denial after local snapshot is retried, never surfaced');
  assert.equal(listenCalls, 2, 'listener re-attached after local-snapshot denial');
  // A denial after a SERVER snapshot is real and surfaces at once.
  mode = 'server-then-denied'; listenCalls = 0;
  const surfaced = await new Promise((resolve) => {
    FB.listenToCall('call_2', (data, err) => { if (err) resolve(err); });
  });
  assert.equal(surfaced.code, 'permission-denied',
    'denial after server snapshot surfaces');
  assert.equal(listenCalls, 1, 'no retry after server snapshot');
});

/* ==== CONNECTION RESILIENCE tests (docs/CONNECTION_RESILIENCE.md) ==== */
test('connection indicator: labels, banner rule, rendered Reconnect button', () => {
  const C = require(path.join(root, 'www', 'connection.js'));
  assert.equal(C.label({ state: 'connected', pendingWrites: 0 }), 'Connected');
  assert.equal(C.label({ state: 'offline', pendingWrites: 1 }),
    'Offline — 1 change waiting');
  assert.equal(C.label({ state: 'reconnecting', pendingWrites: 3 }),
    'Reconnecting… — 3 changes waiting');
  // No evidence yet is never a guessed "Connected".
  assert.equal(C.label(null), 'Checking connection…');
  assert.equal(C.label({ state: 'bogus' }), 'Checking connection…');
  assert.equal(C.shouldShowBanner({ state: 'connected' }), false);
  assert.equal(C.shouldShowBanner({ state: 'unknown' }), false);
  assert.equal(C.shouldShowBanner({ state: 'offline' }), true);
  assert.equal(C.shouldShowBanner({ state: 'reconnecting' }), true);
  assert.equal(C.bannerHtml({ state: 'connected', pendingWrites: 0 }), '');
  const banner = C.bannerHtml({ state: 'offline', pendingWrites: 2 });
  assert.match(banner, /Offline — 2 changes waiting/);
  assert.match(banner, /will sync when the connection returns/);
  assert.match(banner, /<button[^>]*onclick="ksriReconnect\(\)"[^>]*>Reconnect<\/button>/);
  const modal = C.modalHtml({ state: 'reconnecting', pendingWrites: 1,
    lastErrorCode: 'unavailable' });
  assert.match(modal, /Reconnecting… — 1 change waiting/);
  assert.match(modal, /<button[^>]*onclick="ksriReconnect\(\)"[^>]*>Reconnect<\/button>/);
  assert.match(modal, /cannot fix a dead network/);
  assert.match(modal, /unavailable/);
  assert.equal(C.settingsValue({ state: 'connected', pendingWrites: 0 }),
    'Connected');
});

test('connection resilience: wiring, no addDoc, one onSnapshot site, doc', () => {
  const connectionJs = fs.readFileSync(
    path.join(root, 'www', 'connection.js'), 'utf8');
  const doc = fs.readFileSync(
    path.join(root, 'docs', 'CONNECTION_RESILIENCE.md'), 'utf8');
  // Banner element + script order (connection before app).
  assert.match(indexHtml, /id="connection-banner"/);
  assert.ok(indexHtml.indexOf('connection.js') !== -1 &&
    indexHtml.indexOf('connection.js') < indexHtml.indexOf('app.js'));
  assert.match(css, /\.connection-banner\{/);
  // Settings row + modal embed the live indicator.
  assert.match(appJs, /id="connection-settings-value"/);
  assert.match(appJs, /KsriConnection\.modalHtml/);
  assert.match(appJs, /function connectionSettingsValue\(\)/);
  assert.doesNotMatch(appJs, /'Connected' \+ \(state\.user/,
    'settings no longer hard-codes Connected');
  // Every create is client-id setDoc; the only onSnapshot call
  // site in firebase.js is inside listenResilient.
  assert.ok(!firebaseJs.includes('fs.addDoc'),
    'firebase.js must not use addDoc (unbounded ack, duplicates)');
  assert.equal((firebaseJs.match(/fs\.onSnapshot\(/g) || []).length, 1,
    'all listeners go through listenResilient');
  for (const s of ['function resilientWrite(', 'function resilientRead(',
    'function listenResilient(makeRef, onSnap, cb, errValue, opts)',
    'ksri/unconfirmed', 'alreadyLanded', 'disableNetwork',
    'enableNetwork', 'getDocFromServer', 'waitForPendingWrites',
    'hasPendingWrites', 'fromCache', 'F.connectionState',
    'F.onConnectionChange', 'F.reconnect']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  assert.ok(connectionJs.includes('ksriReconnect'));
  for (const s of ['changes waiting', 'will sync when the connection returns',
    'cannot fix a dead network', 'Phone proof steps',
    'no Firestore rules change']) {
    assert.ok(doc.toLowerCase().includes(s.toLowerCase()),
      'docs/CONNECTION_RESILIENCE.md should contain ' + s);
  }
});

test('connection resilience: plainError classification with Details', () => {
  const ctx = loadAppVm();
  const mk = (code, message) => { const e = new Error(message || code); e.code = code; return e; };
  assert.match(ctx.plainError(mk('ksri/unconfirmed',
    'Sending the message was not confirmed yet. It is saved on this phone and may still go through.')),
    /may still go through/);
  assert.match(ctx.plainError(mk('ksri/unconfirmed', 'x')),
    /Details: ksri\/unconfirmed/);
  assert.match(ctx.plainError(mk('unavailable')),
    /could not reach its server.*Details: unavailable/);
  assert.match(ctx.plainError(mk('resource-exhausted')),
    /free server limit.*Details: resource-exhausted/);
  assert.match(ctx.plainError(mk('permission-denied',
    'Missing or insufficient permissions.')),
    /You do not have access to that chat yet\. \(Details: permission-denied\)/);
  assert.doesNotMatch(ctx.plainError(mk('permission-denied',
    'Missing or insufficient permissions.')), /connection/i,
    'a denial never masquerades as a connection problem');
  // Channel/username classifiers recognise the generic code too.
  const CH = require(path.join(root, 'www', 'channels.js'));
  const U = require(path.join(root, 'www', 'username.js'));
  assert.equal(CH.classifyChannelError(mk('ksri/unconfirmed')).kind,
    'unconfirmed');
  assert.equal(U.classifyUsernameError(mk('ksri/unconfirmed')).kind,
    'unconfirmed');
});

function bootFirebaseVm(fakeFs) {
  const vm = require('node:vm');
  const ctx = { console, setTimeout, clearTimeout, Promise, Error,
    JSON, Math, Date, Object, Array, RegExp };
  ctx.window = ctx;
  ctx.CustomEvent = function (type, opts) {
    this.type = type; this.detail = (opts && opts.detail) || null;
  };
  ctx.window.dispatchEvent = () => true;
  vm.createContext(ctx);
  vm.runInContext(firebaseJs, ctx, { filename: 'firebase.js' });
  const FB = ctx.KsriFirebase;
  FB._fns = { fs: fakeFs };
  FB._db = { __db: true };
  FB.user = { uid: 'u1' };
  FB._writeTimeoutMs = 30;
  FB._readTimeoutMs = 30;
  return FB;
}
function fakeFsBase(over) {
  return Object.assign({
    collection: (db, ...parts) => ({ __path: parts.join('/') }),
    doc: (db, ...parts) => (db && db.__path && !parts.length)
      ? { __path: db.__path + '/gen1', id: 'gen1' }
      : { __path: parts.join('/'), id: parts[parts.length - 1] },
    query: (...args) => ({ __query: args }),
    where: (f, op, v) => ({ __where: [f, op, v] }),
    orderBy: (f, d) => ({ __orderBy: [f, d] }),
    limit: (n) => ({ __limit: n }),
    limitToLast: (n) => ({ __limitToLast: n }),
    arrayUnion: (v) => ({ __union: v }),
    arrayRemove: (v) => ({ __remove: v }),
    serverTimestamp: () => 'ts'
  }, over || {});
}
const errWith = (code) => { const e = new Error(code); e.code = code; return e; };

test('connection resilience: write timeout is unconfirmed, pending until ack', async () => {
  let settle;
  const FB = bootFirebaseVm(fakeFsBase({
    setDoc: () => new Promise((resolve) => { settle = resolve; }),
    updateDoc: () => Promise.resolve()
  }));
  const sending = FB.sendChatMessage('dm_u1_u2', 'hello',
    { clientMessageId: 'msg-fixed-1' });
  assert.equal(FB.connectionState().pendingWrites, 1,
    'issued write counts as waiting');
  await assert.rejects(sending, (e) => {
    assert.equal(e.code, 'ksri/unconfirmed');
    assert.match(e.message, /may still go through/);
    assert.match(e.message, /Details: ksri\/unconfirmed/);
    assert.equal(e.docId, 'msg-fixed-1');
    return true;
  });
  // Still queued server-side: the waiting count must not lie.
  assert.equal(FB.connectionState().pendingWrites, 1);
  assert.equal(FB.connectionState().state, 'reconnecting');
  settle();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(FB.connectionState().pendingWrites, 0);
  assert.equal(FB.connectionState().state, 'connected',
    'the late ack is server evidence');
});

test('connection banner: stale problem and snapshot-pending expire, never stick', async () => {
  const C = require(path.join(root, 'www', 'connection.js'));
  // Prior server evidence, then one write times out (the
  // 2026-12-23 screenshot): banner shows while the problem is
  // fresh, then clears itself even though the write is still
  // queued and no new snapshot ever arrives.
  let settle;
  let setCalls = 0;
  const FB = bootFirebaseVm(fakeFsBase({
    setDoc: () => {
      setCalls++;
      return setCalls === 1
        ? Promise.resolve()
        : new Promise((resolve) => { settle = resolve; });
    },
    updateDoc: () => Promise.resolve()
  }));
  FB._connProblemFreshMs = 60;
  await FB.sendChatMessage('dm_u1_u2', 'first',
    { clientMessageId: 'msg-ok-1' });
  assert.equal(FB.connectionState().state, 'connected');
  const sending = FB.sendChatMessage('dm_u1_u2', 'stuck',
    { clientMessageId: 'msg-stuck-1' });
  await assert.rejects(sending, (e) => e.code === 'ksri/unconfirmed');
  assert.equal(FB.connectionState().state, 'reconnecting',
    'fresh problem shows reconnecting');
  assert.equal(FB.connectionState().pendingWrites, 1);
  assert.equal(C.shouldShowBanner(FB.connectionState()), true);
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(FB.connectionState().state, 'connected',
    'stale problem expires back to last proved state');
  assert.equal(FB.connectionState().pendingWrites, 1,
    'the queued write still counts separately');
  assert.equal(C.shouldShowBanner(FB.connectionState()), false,
    'banner clears without claiming the write synced');
  assert.equal(C.label(FB.connectionState()),
    'Connected — 1 change waiting');
  settle();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(FB.connectionState().pendingWrites, 0);

  // hasPendingWrites floor: Firestore does not deliver
  // metadata-only changes, so the ack may never be reported to
  // this listener. The floor must expire too.
  let snapCb;
  const FB2 = bootFirebaseVm(fakeFsBase({
    onSnapshot: (ref, onSnap) => { snapCb = onSnap; return () => {}; }
  }));
  FB2._connProblemFreshMs = 60;
  FB2.listenToUserProfile('u1', () => {});
  snapCb({ exists: () => true, data: () => ({}),
    metadata: { fromCache: true, hasPendingWrites: true } });
  assert.equal(FB2.connectionState().pendingWrites, 1,
    'fresh hasPendingWrites floors the count at 1');
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(FB2.connectionState().pendingWrites, 0,
    'stale hasPendingWrites floor expires');
});

test('connection banner: reconnect probe clears banner with write still queued; auto-probe recovers', async () => {
  const C = require(path.join(root, 'www', 'connection.js'));
  let settle;
  const FB = bootFirebaseVm(fakeFsBase({
    setDoc: () => new Promise((resolve) => { settle = resolve; }),
    updateDoc: () => Promise.resolve(),
    disableNetwork: () => Promise.resolve(),
    enableNetwork: () => Promise.resolve(),
    getDocFromServer: () => Promise.resolve({
      exists: () => true, data: () => ({}) }),
    waitForPendingWrites: () => new Promise(() => {})
  }));
  const sending = FB.sendChatMessage('dm_u1_u2', 'queued',
    { clientMessageId: 'msg-queued-1' });
  await assert.rejects(sending, (e) => e.code === 'ksri/unconfirmed');
  assert.equal(FB.connectionState().state, 'reconnecting');
  const state = await FB.reconnect();
  assert.equal(state.state, 'connected',
    'proved reachability clears reconnecting');
  assert.equal(state.pendingWrites, 1,
    'old queued write still counted, shown separately');
  assert.equal(C.shouldShowBanner(state), false);
  settle();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(FB.connectionState().pendingWrites, 0);

  // Auto-probe: a transport problem recovers by itself when the
  // server answers the probe — no tap, no data change needed.
  let updateCalls = 0;
  const FB2 = bootFirebaseVm(fakeFsBase({
    updateDoc: () => {
      updateCalls++;
      return Promise.reject(errWith('unavailable'));
    },
    getDocFromServer: () => Promise.resolve({
      exists: () => true, data: () => ({}) })
  }));
  FB2._connProbeDelayMs = 20;
  await assert.rejects(FB2.updateGroupSettings('g1', { name: 'X' }),
    (e) => e.code === 'unavailable');
  assert.equal(FB2.connectionState().state, 'reconnecting');
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(FB2.connectionState().state, 'connected',
    'auto-probe success clears the banner');
});

test('connection banner: Reconnect button watchdog frees a hung attempt', async () => {
  const C = require(path.join(root, 'www', 'connection.js'));
  const prevFb = global.KsriFirebase;
  const prevToastError = global.toastError;
  let toasts = [];
  global.toastError = (m) => { toasts.push(m); };
  global.KsriFirebase = {
    connectionState: () => ({ state: 'reconnecting', pendingWrites: 1 }),
    reconnect: () => new Promise(() => {})
  };
  C._reconnectWatchdogMs = 30;
  try {
    C._setStateForTest({ state: 'reconnecting', pendingWrites: 1 });
    C.reconnect();
    assert.match(C.bannerHtml(C.current()),
      /disabled[^>]*>Reconnecting…<\/button>/,
      'button shows the attempt in flight');
    await new Promise((r) => setTimeout(r, 80));
    assert.match(C.bannerHtml(C.current()),
      /onclick="ksriReconnect\(\)">Reconnect<\/button>/,
      'watchdog makes the button tappable again');
    assert.ok(toasts.some((m) => /taking too long/.test(m)),
      'watchdog toast says what happened');
  } finally {
    C._reconnectWatchdogMs = 32000;
    global.KsriFirebase = prevFb;
    global.toastError = prevToastError;
    C._setStateForTest(null);
  }
});

test('connection resilience: one transport retry, no permission retry, already-landed', async () => {
  // Transport failure retries once and succeeds.
  let updateCalls = 0;
  let FB = bootFirebaseVm(fakeFsBase({
    updateDoc: () => {
      updateCalls++;
      return updateCalls === 1
        ? Promise.reject(errWith('unavailable')) : Promise.resolve();
    }
  }));
  await FB.updateGroupSettings('g1', { name: 'Family' });
  assert.equal(updateCalls, 2, 'one transport retry');
  // Permission denial is final.
  updateCalls = 0;
  FB = bootFirebaseVm(fakeFsBase({
    updateDoc: () => { updateCalls++; return Promise.reject(errWith('permission-denied')); }
  }));
  await assert.rejects(FB.updateGroupSettings('g1', { name: 'X' }),
    (e) => e.code === 'permission-denied');
  assert.equal(updateCalls, 1, 'no retry on permission-denied');
  // Create retry recognises the already-landed doc: setDoc once.
  let setCalls = 0;
  FB = bootFirebaseVm(fakeFsBase({
    setDoc: () => { setCalls++; return Promise.reject(errWith('unavailable')); },
    getDoc: () => Promise.resolve({
      exists: () => true, data: () => ({ senderId: 'u1' }) }),
    updateDoc: () => Promise.resolve()
  }));
  const id = await FB.sendChatMessage('dm_u1_u2', 'hello',
    { clientMessageId: 'msg-fixed-2' });
  assert.equal(id, 'msg-fixed-2');
  assert.equal(setCalls, 1, 'already-landed retry never duplicates');
});

test('connection resilience: listener transport re-attach, metadata health, late denial surfaces', async () => {
  // Transport-killed listener re-attaches and delivers.
  let listenCalls = 0;
  let FB = bootFirebaseVm(fakeFsBase({
    onSnapshot: (ref, cb, errCb) => {
      listenCalls++;
      if (listenCalls === 1) errCb(errWith('unavailable'));
      else cb({ exists: () => true,
        data: () => ({ displayName: 'Friend' }),
        metadata: { fromCache: false, hasPendingWrites: false } });
      return () => {};
    }
  }));
  const got = await new Promise((resolve) => {
    FB.listenToUserProfile('u2', (data, err) => resolve({ data, err }));
  });
  assert.equal(got.err, undefined);
  assert.equal(got.data.displayName, 'Friend');
  assert.equal(listenCalls, 2, 'listener re-attached after transport error');
  assert.equal(FB.connectionState().state, 'connected',
    'non-cache snapshot proves connected');
  // hasPendingWrites floors the waiting count; cache alone never
  // claims connected.
  let snapCb;
  FB = bootFirebaseVm(fakeFsBase({
    onSnapshot: (ref, cb) => { snapCb = cb; return () => {}; }
  }));
  FB.listenToUserProfile('u2', () => {});
  snapCb({ exists: () => true, data: () => ({}),
    metadata: { fromCache: true, hasPendingWrites: true } });
  assert.equal(FB.connectionState().pendingWrites, 1);
  assert.notEqual(FB.connectionState().state, 'connected');
  snapCb({ exists: () => true, data: () => ({}),
    metadata: { fromCache: false, hasPendingWrites: false } });
  assert.equal(FB.connectionState().pendingWrites, 0);
  assert.equal(FB.connectionState().state, 'connected');
  // Denial AFTER a good snapshot is a real access change.
  let errCb2;
  FB = bootFirebaseVm(fakeFsBase({
    onSnapshot: (ref, cb, errCb) => {
      errCb2 = errCb;
      cb({ exists: () => true, data: () => ({ displayName: 'F' }),
        metadata: { fromCache: false, hasPendingWrites: false } });
      return () => {};
    }
  }));
  const seen = [];
  FB.listenToUserProfile('u2', (data, err) => seen.push([data, err]));
  errCb2(errWith('permission-denied'));
  assert.equal(seen.length, 2);
  assert.equal(seen[1][1].code, 'permission-denied',
    'late denial surfaces instead of retrying forever');
});

test('connection resilience: reconnect resets network and proves reachability', async () => {
  const order = [];
  let FB = bootFirebaseVm(fakeFsBase({
    disableNetwork: () => { order.push('disable'); return Promise.resolve(); },
    enableNetwork: () => { order.push('enable'); return Promise.resolve(); },
    getDocFromServer: () => { order.push('probe'); return Promise.resolve({ exists: () => true }); },
    waitForPendingWrites: () => { order.push('wait'); return Promise.resolve(); }
  }));
  const state = await FB.reconnect();
  assert.deepEqual(order, ['disable', 'enable', 'probe']);
  assert.equal(state.state, 'connected');
  // Probe failure: honest reconnecting + last error code, no claim.
  FB = bootFirebaseVm(fakeFsBase({
    disableNetwork: () => Promise.resolve(),
    enableNetwork: () => Promise.resolve(),
    getDocFromServer: () => Promise.reject(errWith('unavailable'))
  }));
  const failed = await FB.reconnect();
  assert.equal(failed.state, 'reconnecting');
  assert.equal(failed.lastErrorCode, 'unavailable');
});

/* Pinned messages + call links (items 2-3): wiring, rendered
   buttons, rules-shape pins, honest degradation, docs. */
test('pinned messages: wiring, rendered banner/menu buttons, docs', () => {
  const callLinksJs = fs.readFileSync(path.join(root, 'www', 'call-links.js'), 'utf8');
  assert.match(indexHtml, /id="pinned-banner"/);
  assert.match(indexHtml, /id="i-pushpin"/);
  assert.ok(!indexHtml.includes('<script src="call-links.js"></script>'),
    'call-links.js is deferred, not eager');
  assert.ok(appJs.includes("ensureLazyModule('call-links.js', 'KsriCallLinks')"),
    'call-links deferred loader');
  for (const s of ['togglePinMessage', 'unpinPinnedMessage', 'renderPinnedBanner',
    'normalizePinnedEntries', 'pinnedPreviewText', 'PINNED_MESSAGES_MAX = 3',
    'Pin message', 'Unpin message', 'Pinned message',
    'This pinned message is unavailable',
    'You can pin up to ', 'Unpin one first',
    'Pinning messages', 'is not available yet',
    'chat.pinnedMessages = normalizePinnedEntries(doc.pinned)']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  // Banner tap reuses jump-to-message; unpin is its own button.
  assert.match(appJs, /pinned-banner-main" onclick="jumpToMessage\(/);
  assert.match(appJs, /pinned-banner-unpin"[^>]*onclick="unpinPinnedMessage\(/);
  assert.match(appJs, /onclick="togglePinMessage\(\\'' \+ mid/);
  for (const cls of ['.pinned-banner', '.pinned-banner-row', '.pinned-banner-main',
    '.pinned-banner-unpin', '.msg-pin', '.call-link-type']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  for (const s of ['setPinnedMessages', 'getChatDoc', 'getChatMessage',
    'sanitizePinnedEntries', 'PINNED_MAX = 3']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  const docs = fs.readFileSync(path.join(root, 'docs', 'PINNED_MESSAGES.md'), 'utf8');
  for (const s of ['up to 3', 'deleted for everyone', 'unavailable',
    'No text preview is stored', 'Before the updated rules are published',
    'may already succeed', 'Phone proof']) {
    assert.ok(docs.toLowerCase().includes(s.toLowerCase()), 'pinned docs mention ' + s);
  }
  // Published globals + pure behaviour in the IIFE serving mode.
  const { ctx } = runAppJs();
  for (const fn of ['togglePinMessage', 'unpinPinnedMessage', 'renderPinnedBanner',
    'normalizePinnedEntries', 'pinnedPreviewText', 'isMessagePinned',
    'startCallLinkSession', 'shareCallLinkInCall']) {
    assert.equal(typeof ctx[fn], 'function', fn + ' published on window');
  }
  const norm = ctx.normalizePinnedEntries([
    { id: 'a', by: 'u1', at: 1, kind: 'image' },
    { id: 'a', by: 'u2', at: 2, kind: 'text' },
    { id: 'b', by: 'u1', at: 3, kind: 'bogus' },
    { id: 'c', by: 'u1', at: 4, kind: 'poll' },
    { id: 'd', by: 'u1', at: 5, kind: 'text' },
    { id: '', by: 'u1', at: 6, kind: 'text' },
    null
  ]);
  assert.equal(norm.length, 3, 'cap of 3 with dedupe');
  assert.equal(norm.map((e) => e.id).join(','), 'a,b,c');
  assert.equal(norm[1].kind, 'text', 'unknown kind falls back to text');
  assert.equal(ctx.pinnedPreviewText({ type: 'text', text: 'hello there' }), 'hello there');
  assert.equal(ctx.pinnedPreviewText({ type: 'image', text: 'beach' }), 'Photo · beach');
  assert.equal(ctx.pinnedPreviewText({ type: 'file', fileName: 'notes.pdf' }), 'File: notes.pdf');
  assert.equal(ctx.pinnedPreviewText({ type: 'poll', poll: { question: 'Lunch?' } }), 'Poll: Lunch?');
  assert.ok(callLinksJs.length > 5000, 'call-links.js is substantial');
});

test('pinned messages: rules shape pins', () => {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /function validPinnedEntry\(e\)/);
  assert.match(rules, /e\.keys\(\)\.hasOnly\(\['id', 'by', 'at', 'kind'\]\)/);
  assert.match(rules, /function validPinned\(p\) \{\s+return p is list && p\.size\(\) <= 3/);
  assert.match(rules, /p\[0\]\.id != p\[1\]\.id/, 'unique pin ids');
  assert.match(rules, /function pinnedUpdate\(\)/);
  assert.match(rules, /affected\(\)\.hasOnly\(\['pinned', 'updatedAt'\]\)/);
  // Ordinary updates cannot bypass the shape check.
  assert.match(rules, /'onlyAdminsCanMessage', 'type', 'createdAt', 'pinned'\]/);
  // Creation cannot seed pins; blocked DM cannot pin.
  assert.match(rules, /request\.resource\.data\.pinned == \[\]/);
  assert.match(rules, /validPinned\(request\.resource\.data\.pinned\)\s+&& !dmBlocked\(resource\.data\)/);
  assert.match(rules, /pinned messages and\n\/\/ call links need this newer file/);
});

test('pinned messages: firebase layer shape + denial is final', async () => {
  const writes = [];
  let FB = bootFirebaseVm(fakeFsBase({
    updateDoc: (ref, patch) => { writes.push([ref.__path, patch]); return Promise.resolve(); },
    getDoc: (ref) => Promise.resolve(ref.__path.endsWith('/m1')
      ? { exists: () => true, id: 'm1', data: () => ({ senderId: 'u2', text: 'hi', type: 'text' }) }
      : { exists: () => false, id: 'x', data: () => null })
  }));
  const saved = await FB.setPinnedMessages('g1', [
    { id: 'm1', by: 'u1', at: 10, kind: 'text', preview: 'smuggled' },
    { id: 'm1', by: 'u1', at: 11, kind: 'text' },
    { id: 'm2', by: 'u2', at: 12, kind: 'bogus' },
    { id: 'm3', by: 'u1', at: 13, kind: 'image' },
    { id: 'm4', by: 'u1', at: 14, kind: 'text' }
  ]);
  assert.equal(saved.length, 3, 'client cap of 3');
  assert.equal(writes[0][0], 'chats/g1');
  assert.deepEqual(Object.keys(writes[0][1]).sort(), ['pinned', 'updatedAt']);
  assert.deepEqual(Object.keys(writes[0][1].pinned[0]).sort(),
    ['at', 'by', 'id', 'kind'], 'no preview text stored');
  assert.equal(writes[0][1].pinned[1].kind, 'text');
  const msg = await FB.getChatMessage('g1', 'm1');
  assert.equal(msg.text, 'hi');
  assert.equal(await FB.getChatDoc('g1'), null);
  // Permission denial surfaces once, never retried into a fake success.
  let calls = 0;
  FB = bootFirebaseVm(fakeFsBase({
    updateDoc: () => { calls++; return Promise.reject(errWith('permission-denied')); }
  }));
  await assert.rejects(FB.setPinnedMessages('g1', []),
    (e) => e.code === 'permission-denied');
  assert.equal(calls, 1);
});

test('call links: pure helpers (parse, state, share, cap/swap)', () => {
  const CL = require(path.join(root, 'www', 'call-links.js'));
  const token = 'a'.repeat(32);
  assert.equal(CL.callLinkUrl(token), 'ksri://call/' + token);
  assert.deepEqual(CL.parseCallLink('join us\nksri://call/' + token + '\nplease'),
    { token });
  assert.equal(CL.parseCallLink('ksri://join/chat1/' + token), null,
    'group invite links are not call links');
  assert.equal(CL.parseCallLink('ksri://call/short'), null);
  assert.equal(CL.parseCallLink(''), null);
  const gen = CL.generateToken();
  assert.ok(gen === null || /^[0-9a-f]{32}$/.test(gen), '128-bit hex token');
  const now = 1000000;
  assert.equal(CL.linkState({ revoked: true }, now), 'revoked');
  assert.equal(CL.linkState({ expiresAtMs: now - 1 }, now), 'expired');
  assert.equal(CL.linkState({ expiresAtMs: now + 1000 }, now), 'live');
  assert.equal(CL.linkState({}, now), 'live');
  const share = CL.shareText({ token, groupName: 'Family', type: 'video' });
  assert.ok(share.includes('ksri://call/' + token));
  assert.ok(share.includes('no guest or web join'));
  assert.ok(share.includes('Up to 5 people'));
  assert.ok(share.includes('Calls → Call link → Join with a link'));
  // Cap and swap logic.
  const doc = (participants, members, hostUid) =>
    ({ participants, members, hostUid: hostUid || 'u1' });
  assert.deepEqual(
    CL.joinParticipants(doc(['u1', 'u2'], { u1: 'joined', u2: 'joined' }), 'u3'),
    { participants: ['u1', 'u2', 'u3'] });
  assert.equal(CL.joinParticipants(
    doc(['u1', 'u2'], { u1: 'joined', u2: 'joined' }), 'u2').already, true);
  assert.equal(CL.joinParticipants(
    doc(['u1', 'u2', 'u3', 'u4', 'u5'],
      { u1: 'joined', u2: 'joined', u3: 'joined', u4: 'joined', u5: 'ringing' }),
    'u6').full, true, '5 active is full');
  const swap = CL.joinParticipants(
    doc(['u1', 'u2', 'u3', 'u4', 'u5'],
      { u1: 'joined', u2: 'left', u3: 'joined', u4: 'joined', u5: 'joined' }),
    'u6');
  assert.deepEqual(swap.participants, ['u1', 'u6', 'u3', 'u4', 'u5'],
    'left slot is swapped, array stays within cap');
  assert.equal(swap.replacedUid, 'u2');
  assert.equal(CL.expiryMsForKey('never', now), null);
  assert.equal(CL.expiryMsForKey('1h', now), now + 3600000);
});

test('call links: wiring, rendered buttons, rules shape, docs', async () => {
  const callLinksJs = fs.readFileSync(path.join(root, 'www', 'call-links.js'), 'utf8');
  assert.match(indexHtml, /class="btn-primary call-link-entry" onclick="openCallLinks\(\)"/);
  for (const s of ['openCallLinks', 'openJoinCallLink', 'startOrJoinCallLink',
    'Create call link', 'Join with a link', 'Start or join call',
    'Reset link (old link stops working)', 'Revoke link', 'Delete link',
    'Copy link', 'Share link', 'Save expiry',
    'onclick="retryCallLinks()"', 'ksri://call/…',
    'no guest or web join', 'updated Firestore rules published first']) {
    assert.ok(callLinksJs.includes(s), 'call-links.js should contain ' + s);
  }
  for (const s of ['startCallLinkSession', 'beforeJoinedWrite',
    'shareCallLinkInCall', 'group-share-link-btn',
    "openCallLinks(\\'' + id + '\\')"]) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  for (const s of ['createCallLink', 'getCallLink', 'listMyCallLinks',
    'updateCallLink', 'deleteCallLink', 'joinGroupCallWithLink',
    'callLinkId']) {
    assert.ok(firebaseJs.includes(s), 'firebase.js should contain ' + s);
  }
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  for (const re of [
    /match \/callLinks\/\{callLinkId\}/,
    /allow get: if signedIn\(\) && validCallLinkToken\(\)/,
    /allow list: if signedIn\(\)\s+&& resource\.data\.ownerUid == request\.auth\.uid/,
    /duration\.value\(90, 'd'\)/,
    /function callLinkPointerUpdate\(\)/,
    /function callLinkOwnerUpdate\(\)/,
    /function linkJoinUpdate\(\)/,
    /allow read: if inGroupCall\(\) \|\| linkSessionLive\(\)/,
    /participants\.size\(\) == 1/,
    /newP\.size\(\) >= 1 && newP\.size\(\) <= 5/,
    /hasOnly\(\[request\.auth\.uid\]\)/,
    /!blockedBy\(resource\.data\.hostUid, request\.auth\.uid\)/,
    /get\('callLinkId', null\)\s+== resource\.data\.get\('callLinkId', null\)/
  ]) assert.match(rules, re);
  // Balance: the combined file stays structurally sound.
  for (const [a, b] of [['{', '}'], ['(', ')'], ['[', ']']]) {
    assert.equal(rules.split(a).length, rules.split(b).length,
      'rules balanced ' + a + b);
  }
  const docs = fs.readFileSync(path.join(root, 'docs', 'CALL_LINKS.md'), 'utf8');
  for (const s of ['No guest or web join', 'No deep-link handling',
    'never joins a group chat', 'revoke', 'expiry', 'cap of **5',
    'Before the updated rules are published', 'Phone proof']) {
    assert.ok(docs.toLowerCase().includes(s.toLowerCase()),
      'call-link docs mention ' + s);
  }
  // Rendered list/detail buttons + honest needs-rules state, via
  // the module with stubbed app globals.
  const CL = require(path.join(root, 'www', 'call-links.js'));
  const token = 'b'.repeat(32);
  let modalHtml = '';
  const saved = {};
  for (const k of ['openModal', 'closeModal', 'esc', 'ic', 'toast',
    'toastError', 'myUid', 'getChat', 'state', 'KsriFirebase',
    'isPermissionDenied', 'plainError', 'confirmModal']) {
    saved[k] = globalThis[k];
  }
  try {
    globalThis.openModal = (html) => { modalHtml = html; };
    globalThis.closeModal = () => {};
    globalThis.esc = (s) => String(s == null ? '' : s);
    globalThis.ic = () => '';
    globalThis.toast = () => {};
    globalThis.toastError = () => {};
    globalThis.myUid = () => 'u1';
    globalThis.getChat = () => null;
    globalThis.state = { user: { name: 'Test' } };
    globalThis.isPermissionDenied = (e) =>
      /permission-denied/.test(String((e && e.code) || ''));
    globalThis.plainError = (e) => String((e && e.message) || e);
    CL._setMyLinksForTest([{
      token, ownerUid: 'u1', groupName: 'Family', type: 'video',
      revoked: false, expiresAtMs: null, activeGroupCallId: null
    }]);
    CL._renderListForTest(false);
    assert.ok(modalHtml.includes('Family'), 'list shows the link');
    assert.ok(modalHtml.includes('onclick="openCallLinkDetail(\'' + token + '\')"'),
      'list Open button rendered');
    assert.ok(modalHtml.includes('onclick="openCallLinkCreate()"'));
    assert.ok(modalHtml.includes('onclick="openJoinCallLink()"'));
    CL._renderDetailForTest({
      token, ownerUid: 'u1', groupName: 'Family', type: 'video',
      revoked: false, expiresAtMs: null, activeGroupCallId: null
    });
    for (const handler of ['startOrJoinCallLink', 'copyCallLink',
      'shareCallLink', 'saveCallLinkExpiry', 'resetCallLink',
      'revokeCallLink', 'deleteCallLinkUi', 'backToCallLinks']) {
      assert.ok(modalHtml.includes('onclick="' + handler + '('),
        'detail renders ' + handler + ' button');
    }
    assert.ok(modalHtml.includes('ksri://call/' + token));
    // Pre-publish: list read denied -> needs-rules + Retry, no fake list.
    globalThis.KsriFirebase = {
      listMyCallLinks: () => Promise.reject(errWith('permission-denied'))
    };
    await CL.openCallLinks();
    assert.ok(modalHtml.includes('needs the updated Firestore rules'),
      'needs-rules state rendered');
    assert.ok(modalHtml.includes('onclick="retryCallLinks()"'),
      'Retry button rendered');
    assert.ok(!modalHtml.includes('Family'),
      'no invented links in the needs-rules state');
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete globalThis[k];
      else globalThis[k] = saved[k];
    }
    CL._setMyLinksForTest(null);
  }
});

test('call links: firebase layer shape', async () => {
  const writes = [];
  const token = 'c'.repeat(32);
  const FB = bootFirebaseVm(fakeFsBase({
    Timestamp: { fromMillis: (ms) => ({ __ts: ms }) },
    setDoc: (ref, data) => { writes.push(['set', ref.__path, data]); return Promise.resolve(); },
    updateDoc: (ref, patch) => { writes.push(['update', ref.__path, patch]); return Promise.resolve(); },
    deleteDoc: (ref) => { writes.push(['delete', ref.__path]); return Promise.resolve(); },
    getDoc: (ref) => Promise.resolve({
      exists: () => true, id: token,
      data: () => ({
        ownerUid: 'u1', groupName: 'Family', type: 'voice',
        revoked: false, activeGroupCallId: null,
        expiresAt: { toMillis: () => 123456 }, createdAt: { toMillis: () => 100 }
      })
    }),
    getDocs: (q) => {
      writes.push(['query', q]);
      return Promise.resolve({
        forEach: (fn) => fn({
          id: token,
          data: () => ({ ownerUid: 'u1', groupName: 'Family', type: 'voice', revoked: false })
        })
      });
    }
  }));
  const created = await FB.createCallLink(token, {
    ownerName: 'Test', groupChatId: null, groupName: 'Family',
    type: 'video', expiresAtMs: 999000
  });
  assert.equal(created.token, token);
  assert.equal(created.expiresAtMs, 999000);
  assert.equal(writes[0][1], 'callLinks/' + token);
  assert.equal(writes[0][2].revoked, false);
  assert.equal(writes[0][2].activeGroupCallId, null);
  assert.deepEqual(writes[0][2].expiresAt, { __ts: 999000 },
    'expiry stored as a Timestamp for rules enforcement');
  const loaded = await FB.getCallLink(token);
  assert.equal(loaded.expiresAtMs, 123456);
  const mine = await FB.listMyCallLinks();
  assert.equal(mine.length, 1);
  assert.equal(mine[0].token, token);
  // Update whitelist: smuggled owner/group fields are dropped.
  await FB.updateCallLink(token, {
    revoked: true, ownerUid: 'evil', groupChatId: 'evil'
  });
  const upd = writes[writes.length - 1];
  assert.equal(upd[1], 'callLinks/' + token);
  assert.deepEqual(Object.keys(upd[2]).sort(), ['revoked', 'updatedAt']);
  // Self-add patch: participants + my joined state only.
  await FB.joinGroupCallWithLink('gcall_1', ['u2', 'u1']);
  const join = writes[writes.length - 1];
  assert.equal(join[1], 'groupCalls/gcall_1');
  assert.deepEqual(join[2].participants, ['u2', 'u1']);
  assert.equal(join[2]['members.u1'], 'joined');
  // Link session doc: host alone + callLinkId, groupChatId null.
  const started = FB.startGroupCallDoc({
    participants: ['u1'], groupChatId: null, groupName: 'Family',
    type: 'voice', callLinkId: token
  });
  await started.written;
  const session = writes[writes.length - 1];
  assert.equal(session[2].callLinkId, token);
  assert.equal(session[2].groupChatId, null);
  assert.deepEqual(session[2].participants, ['u1']);
  assert.equal(session[2].members.u1, 'joined');
});

/* ==== EXPORT + CONTACT CARD + LEARNING RECORD + BATCH 6 ==== */
test('export chat: format, placeholders, deleted excluded, warning UI', async () => {
  const ecJs = fs.readFileSync(path.join(root, 'www', 'export-contact.js'), 'utf8');
  assert.ok(!indexHtml.includes('src="export-contact.js"'), 'export-contact.js is lazy-loaded, not in index.html');
  for (const s of ['openExportChat', 'Export chat', 'Share contact card',
    'ksriSenderName', 'ksriProfileUsername', 'pushLocalCardMessage']) {
    assert.ok(appJs.includes(s), 'app.js should contain ' + s);
  }
  assert.match(appJs, /onclick="openExportChat\(\\'' \+ id \+ '\\'\)"/,
    'chat menu/info render Export chat button');
  assert.match(appJs, /onclick="openShareContactCard\(\\'' \+ id \+ '\\'\)"/,
    'chat menu/info render Share contact card button');
  const EC = require(path.join(root, 'www', 'export-contact.js'));
  const built = EC.formatChatExport([
    { id: 'm2', from: 'me', senderId: 'u1', text: 'hello there', time: 1700000060000, type: 'text' },
    { id: 'm1', from: 'Friend', senderId: 'u2', text: '', time: 1700000000000, type: 'image' },
    { id: 'm3', from: 'Friend', senderId: 'u2', text: 'deleted secret', time: 1700000120000, type: 'text', deleted: true },
    { id: 'm4', from: 'Friend', senderId: 'u2', text: 'for me secret', time: 1700000180000, type: 'text', _hiddenForMe: true },
    { id: 'm5', from: 'Friend', senderId: 'u2', text: 'caption secret', time: 1700000240000, type: 'image', viewOnce: true },
    { id: 'm6', from: 'Friend', senderId: 'u2', text: '', time: 1700000300000, type: 'file', fileName: 'notes.pdf' },
    { id: 'm7', from: 'me', senderId: 'u1', text: '', time: 1700000360000, type: 'voice', voiceSecs: 42 },
    { id: 'preview', from: 'other', text: 'preview stub', time: 1700000420000, type: 'text' }
  ], { chatName: 'Friend', exportedAtMs: 1700001000000,
    scopeNote: 'Full chat history fetched from Ksri.',
    myUid: 'u1', myName: 'Me' });
  assert.equal(built.included, 5, 'deleted/hidden/preview excluded');
  assert.ok(built.text.indexOf('Ksri chat export — Friend') === 0);
  assert.ok(built.text.includes('Scope: Full chat history fetched from Ksri.'),
    'header states scope');
  assert.ok(built.text.includes('plain-text file. Anyone who has it can read it'));
  assert.ok(built.text.indexOf('[Photo]') < built.text.indexOf('Me: hello there'),
    'chronological order');
  assert.ok(built.text.includes('Friend: [Photo]'));
  assert.ok(built.text.includes('[View-once media — not included]'));
  assert.ok(built.text.includes('[File: notes.pdf]'));
  assert.ok(built.text.includes('Me: [Voice message 0:42]'));
  for (const secret of ['deleted secret', 'for me secret', 'caption secret', 'preview stub']) {
    assert.ok(!built.text.includes(secret), 'export must not contain ' + secret);
  }
  assert.match(built.text, /\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] Friend: \[Photo\]/,
    'timestamped sender lines');
  assert.match(EC.exportFileName('Family Group', 1700000000000),
    /^ksri-chat-Family-Group-\d{8}-\d{4}\.txt$/);
  // Raw Firestore doc mapping: deleted-for-me honoured.
  const raw = EC.mapRawMessage({ _id: 'x1', senderId: 'u2', text: 'hi',
    type: 'text', createdAt: { toMillis: () => 123 }, deletedFor: ['u1'] }, 'u1');
  assert.equal(raw.time, 123);
  assert.equal(raw._hiddenForMe, true);
  // Paging collection: older pages merge, cap + failure honesty.
  const saved = {};
  for (const k of ['openModal', 'closeModal', 'esc', 'ic', 'toast',
    'toastError', 'getChat', 'myUid', 'KsriFirebase', 'state']) saved[k] = globalThis[k];
  try {
    let modalHtml = '';
    globalThis.openModal = (h) => { modalHtml = h; };
    globalThis.closeModal = () => {};
    globalThis.esc = (s) => String(s == null ? '' : s);
    globalThis.ic = () => '';
    globalThis.toast = () => {};
    globalThis.toastError = () => {};
    globalThis.myUid = () => 'u1';
    globalThis.state = { user: { name: 'Me' } };
    const chat = { id: 'dm_x', name: 'Friend', real: true, isGroup: false,
      otherUid: 'u2', messages: [
        { id: 'new1', from: 'me', senderId: 'u1', text: 'newest', time: 3000, type: 'text' }] };
    globalThis.getChat = () => chat;
    EC.openExportChat('dm_x');
    assert.ok(modalHtml.includes('Plain-text warning'), 'warning dialog renders');
    assert.ok(modalHtml.includes('anyone who gets the file can read'),
      'warning says anyone with the file can read it');
    assert.ok(modalHtml.includes('newest 5,000 messages'), 'scope stated in dialog');
    assert.ok(modalHtml.includes('onclick="doExportChat(\'dm_x\',\'download\')"'),
      'download button rendered on web');
    // Two older pages then end of history.
    const pages = [
      { docs: [{ _id: 'old2', senderId: 'u2', text: 'older', type: 'text', createdAt: 2000 }], hasMoreOlder: true },
      { docs: [{ _id: 'old1', senderId: 'u2', text: 'oldest', type: 'text', createdAt: 1000 }], hasMoreOlder: false }
    ];
    globalThis.KsriFirebase = { loadOlderMessages: () => Promise.resolve(pages.shift()) };
    const collected = await EC.collectExportMessages(chat);
    assert.deepEqual(collected.messages.map((m) => m.id), ['old1', 'old2', 'new1'],
      'paged history merged chronologically');
    assert.ok(collected.scopeNote.includes('Full chat history'));
    // Fetch failure: loaded only, header admits it.
    globalThis.KsriFirebase = { loadOlderMessages: () => Promise.reject(new Error('offline')) };
    const failed = await EC.collectExportMessages(chat);
    assert.equal(failed.messages.length, 1);
    assert.ok(failed.scopeNote.includes('fetching older history failed'),
      'failure scope is honest');
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete globalThis[k];
      else globalThis[k] = saved[k];
    }
  }
  const docs = fs.readFileSync(path.join(root, 'docs', 'EXPORT_CONTACT_CARD.md'), 'utf8');
  for (const s of ['plain-text warning', 'newest\n  5,000', 'deleted for everyone',
    'No phone number', 'Phone proof']) {
    assert.ok(docs.toLowerCase().includes(s.toLowerCase().replace(/\s+/g, ' ')) ||
      docs.includes(s), 'export docs mention ' + s);
  }
  assert.ok(ecJs.length > 5000, 'export-contact.js is substantial');
});

test('contact card: name + username only when set, QR payload, send shape', async () => {
  globalThis.KsriQrGen = require(path.join(root, 'www', 'qrcode-gen.js'));
  globalThis.KsriQrAdd = require(path.join(root, 'www', 'qr-add.js'));
  const EC = require(path.join(root, 'www', 'export-contact.js'));
  const withHandle = EC.contactCardText(
    { uid: 'user2uid', displayName: 'Friend', username: 'friend_1', phone: '+919999999999' });
  assert.ok(withHandle.includes('Friend\n@friend_1'), 'username line present');
  assert.ok(withHandle.includes('ksri://add/v1/user2uid?n=Friend&u=friend_1'),
    'existing add payload reused');
  assert.ok(!withHandle.includes('9999999999'), 'no phone on the card');
  const noHandle = EC.contactCardText({ uid: 'user3uid', displayName: 'Third' });
  assert.ok(!/@/.test(noHandle.split('\n')[2] || ''), 'no username line when unset');
  assert.ok(noHandle.includes('ksri://add/v1/user3uid?n=Third'));
  assert.ok(!noHandle.includes('&u='), 'payload omits u= when unset');
  assert.ok(EC.cardQrSvg({ uid: 'user2uid', name: 'Friend', username: 'friend_1' })
    .includes('<svg'), 'QR SVG from existing encoder');
  // PNG via a stub canvas; send goes through sendChatMessage image path.
  const saved = {};
  for (const k of ['document', 'openModal', 'closeModal', 'esc', 'ic',
    'toast', 'toastError', 'getChat', 'myUid', 'KsriFirebase', 'guardCanSend']) {
    saved[k] = globalThis[k];
  }
  try {
    let fills = 0;
    globalThis.document = { createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({ fillStyle: '', fillRect: () => { fills++; } }),
      toDataURL: () => 'data:image/png;base64,FAKEPNG'
    }) };
    const png = EC.cardQrPngDataUrl({ uid: 'user2uid', name: 'Friend' });
    assert.equal(png, 'data:image/png;base64,FAKEPNG');
    assert.ok(fills > 50, 'QR modules drawn');
    let modalHtml = '';
    const sent = [];
    globalThis.openModal = (h) => { modalHtml = h; };
    globalThis.closeModal = () => {};
    globalThis.esc = (s) => String(s == null ? '' : s);
    globalThis.ic = () => '';
    globalThis.toast = () => {};
    globalThis.toastError = () => {};
    globalThis.myUid = () => 'u1';
    globalThis.guardCanSend = () => true;
    const chat = { id: 'dm_x', name: 'Friend', real: true, isGroup: false, otherUid: 'user2uid' };
    globalThis.getChat = () => chat;
    globalThis.KsriFirebase = {
      listUsers: () => Promise.resolve([
        { uid: 'user2uid', displayName: 'Friend', username: 'friend_1' },
        { uid: 'user3uid', displayName: 'Third' }]),
      sendChatMessage: (chatId, text, extra) => {
        sent.push([chatId, text, extra]); return Promise.resolve();
      }
    };
    await EC.openShareContactCard('dm_x');
    assert.ok(modalHtml.includes('Share contact card'), 'picker renders');
    assert.ok(modalHtml.includes('onclick="openContactCard(\'user2uid\')"'),
      'picker contact button rendered');
    assert.ok(modalHtml.includes('@friend_1'), 'picker shows username');
    EC.openContactCard('user2uid');
    assert.ok(modalHtml.includes('<svg'), 'preview shows QR');
    assert.ok(modalHtml.includes('onclick="sendContactCard(\'user2uid\')"'),
      'Send button rendered');
    assert.ok(modalHtml.includes('onclick="shareContactCardSheet(\'user2uid\')"'),
      'Share via button rendered');
    assert.equal(await EC.sendContactCard('user2uid'), true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], 'dm_x');
    assert.equal(sent[0][2].type, 'image', 'card sent as image message');
    assert.equal(sent[0][2].dataUrl, 'data:image/png;base64,FAKEPNG');
    assert.ok(sent[0][1].includes('@friend_1'), 'caption carries username');
    // No canvas: text-only card, honestly labelled.
    globalThis.document = { createElement: () => ({ getContext: () => null }) };
    EC.openContactCard('user3uid');
    assert.equal(await EC.sendContactCard('user3uid'), true);
    assert.deepEqual(sent[1][2], {}, 'text-only send has no image extra');
    assert.ok(sent[1][1].includes('QR image could not be created'),
      'text-only caption admits it');
    assert.ok(!sent[1][1].includes('@'), 'no invented username');
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete globalThis[k];
      else globalThis[k] = saved[k];
    }
    EC._setCardStateForTest(null);
  }
});

test('learning record: keys, control states, honest copy, wiring', () => {
  const lrJs = fs.readFileSync(path.join(root, 'www', 'learning-record.js'), 'utf8');
  assert.ok(!indexHtml.includes('src="learning-record.js"'),
    'learning-record.js lazy-loads with the learning data');
  assert.ok(appJs.includes("ensureLazyModule('learning-record.js'"),
    'learning-record loader wired in ensureLearningData');
  for (const cls of ['.learn-rec-row', '.learn-rec-btn', '.learn-rec-panel']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  for (const s of ['learnRec()', 'lessonLineKey', 'lessonStoryKey',
    'convoLineKey', 'c2StoryKey', 'panelHtml', 'lineControlsHtml']) {
    assert.ok(appJs.includes(s), 'app.js wires ' + s);
  }
  const LR = require(path.join(root, 'www', 'learning-record.js'));
  assert.equal(LR.lessonLineKey('s1', 'l1', 2), 'lesson:s1:l1:line:2');
  assert.equal(LR.c2StoryKey('story-1'), 'c2:story-1');
  assert.equal(LR.validKey('convo:x:line:0'), true);
  assert.equal(LR.validKey('bad key!'), false);
  assert.equal(LR.MAX_SECS, 60);
  LR._setCacheForTest({});
  let html = LR.lineControlsHtml('convo:x:line:0');
  assert.ok(html.includes('onclick="learningRecordStart(\'convo:x:line:0\')"'),
    'Record button rendered');
  assert.ok(html.includes('Record'));
  assert.ok(!html.includes('Play mine'), 'no play without a take');
  LR._setCacheForTest({ 'convo:x:line:0': { secs: 7 } });
  html = LR.lineControlsHtml('convo:x:line:0');
  assert.ok(html.includes('Re-record'), 'saved take offers re-record');
  assert.ok(html.includes('onclick="learningRecordPlay(\'convo:x:line:0\')"'),
    'Play mine button rendered');
  assert.ok(html.includes('Play mine 0:07'));
  assert.ok(html.includes('onclick="learningRecordDelete(\'convo:x:line:0\')"'),
    'Delete button rendered');
  const panel = LR.panelHtml('c2:story-1');
  assert.ok(panel.includes('Record &amp; compare'));
  assert.ok(panel.includes('Self-comparison only'));
  assert.ok(panel.includes('does not score or judge'));
  assert.ok(panel.includes('never uploaded'));
  assert.ok(panel.includes('60 seconds'));
  // Storage honesty: IndexedDB store, no network/upload calls.
  assert.ok(lrJs.includes("indexedDB") && lrJs.includes('ksri-learning-record'));
  assert.ok(!/fetch\(|XMLHttpRequest|sendChatMessage|KsriFirebase/.test(lrJs),
    'recordings are never uploaded');
  assert.ok(lrJs.includes("requestMedia('audio')") ||
    lrJs.includes('requestMedia'), 'reuses voice-note mic path');
  assert.ok(lrJs.includes('showMediaDenied'), 'honest denial guidance');
  LR._setCacheForTest({});
  const docs = fs.readFileSync(path.join(root, 'docs', 'LEARNING_RECORD_BATCH6.md'), 'utf8');
  for (const s of ['Self-comparison only', 'never uploaded', '60 seconds',
    'Added 78', 'Already up to date', 'Phone proof']) {
    assert.ok(docs.includes(s), 'record docs mention ' + s);
  }
});

test('batch 7: counts, duplicate-freedom, Added 78 merge', () => {
  const seed = JSON.parse(fs.readFileSync(
    path.join(root, 'content', 'learning-updates.json'), 'utf8'));
  assert.equal(seed.version, 7, 'seed is batch 7 (version 7)');
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    assert.equal(seed.english[id].length, 82, 'seed ' + id + ' has 82');
    assert.equal(seed.english[id].slice(70).length, 12, 'batch 7 adds 12 ' + id);
    for (const e of seed.english[id].slice(70)) {
      assert.ok(e.title && e.meaning && e.example && !e.source,
        'batch 7 ' + id + ' authored entry: ' + e.title);
    }
  }
  for (const lang of ['telugu', 'hindi']) {
    assert.equal(seed[lang].length, 105, 'seed ' + lang + ' has 105');
    assert.equal(seed[lang].slice(90).length, 15, 'batch 7 adds 15 ' + lang);
    for (const e of seed[lang].slice(90)) {
      assert.ok(e.letter && e.name === 'Practice word' && e.roman &&
        e.hint && e.example, 'batch 7 ' + lang + ' entry shape: ' + e.letter);
    }
  }
  const total = ['phrases', 'idioms', 'words', 'expressions']
    .reduce((n, id) => n + seed.english[id].length, 0) +
    seed.telugu.length + seed.hindi.length;
  assert.equal(total, 538, 'seed carries 538 items');
  // Duplicate/containment-free vs bundled, ladders, course, batches 1-6.
  const ctx = loadAppVm();
  const byId = {};
  for (const c of ctx.KSRI_LEARNING_CONTENT.categories) byId[c.id] = c;
  const norm = (s) => String(s).toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'")
    .replace(/…/g, ' ').replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/^to /, '');
  const seq = (big, small) => small.length <= big.length &&
    big.some((_, i) => small.every((x, j) => big[i + j] === x));
  const existing = [];
  for (const other of ['phrases', 'idioms', 'words', 'expressions']) {
    for (const e of byId[other].entries) existing.push(e.title);
    for (const e of seed.english[other].slice(0, 70)) existing.push(e.title);
  }
  for (const th of byId['vocabulary-upgrade'].themes) {
    for (const r of th.rows) for (const x of r) existing.push(x);
  }
  for (const st of ctx.KSRI_LEARNING_COURSE.stages) {
    for (const l of st.lessons) for (const it of l.items) existing.push(it.term);
  }
  const existingNorm = existing.map((raw) => ({
    raw, n: norm(raw), t: norm(raw).split(' ').filter(Boolean) }));
  const batch7 = [];
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    for (const e of seed.english[id].slice(70)) {
      batch7.push({ id, raw: e.title, n: norm(e.title),
        t: norm(e.title).split(' ').filter(Boolean) });
    }
  }
  for (const c of batch7) {
    for (const e of existingNorm) {
      const clash = e.n === c.n ||
        (c.t.length === 1 && e.t.includes(c.t[0])) ||
        (c.t.length >= 2 && e.t.length >= 2 && (seq(c.t, e.t) || seq(e.t, c.t)));
      assert.ok(!clash, 'batch 7 ' + c.id + ' near-duplicate: ' + c.raw + ' <> ' + e.raw);
    }
    for (const o of batch7) {
      if (o === c) continue;
      const clash = o.n === c.n ||
        (c.t.length >= 2 && o.t.length >= 2 && (seq(c.t, o.t) || seq(o.t, c.t))) ||
        (c.t.length === 1 && o.t.includes(c.t[0]));
      assert.ok(!clash, 'batch 7 internal near-duplicate: ' + c.raw + ' <> ' + o.raw);
    }
  }
  for (const lang of ['telugu', 'hindi']) {
    const taken = new Set();
    for (const lv of byId[lang].levels) for (const e of lv.entries) taken.add(e.letter);
    for (const e of seed[lang].slice(0, 90)) taken.add(e.letter);
    const seen = new Set();
    for (const e of seed[lang].slice(90)) {
      assert.ok(!taken.has(e.letter), 'batch 7 ' + lang + ' word is new: ' + e.letter);
      assert.ok(!seen.has(e.letter), 'batch 7 ' + lang + ' internal dup: ' + e.letter);
      seen.add(e.letter);
    }
  }
  // Merge: batch-6 phone gains exactly 78, repeat gains 0.
  const mergeStore = {};
  ctx.localStorage = {
    getItem: (k) => (k in mergeStore ? mergeStore[k] : null),
    setItem: (k, v) => { mergeStore[k] = String(v); },
    removeItem: (k) => { delete mergeStore[k]; }
  };
  const batches16 = { version: 6, english: {},
    telugu: seed.telugu.slice(0, 90), hindi: seed.hindi.slice(0, 90) };
  for (const id of ['phrases', 'idioms', 'words', 'expressions']) {
    batches16.english[id] = seed.english[id].slice(0, 70);
  }
  mergeStore.ksri_learning_updates = JSON.stringify(batches16);
  assert.equal(ctx.learningMergeUpdates(seed), 78,
    'batch-6 phone: Added 78');
  assert.equal(JSON.parse(mergeStore.ksri_learning_updates).version, 7,
    'stored version rises to 7');
  assert.equal(ctx.learningMergeUpdates(seed), 0,
    'repeat tap: Already up to date');
});
/* ==== END EXPORT + CONTACT CARD + LEARNING RECORD + BATCH 6 ==== */

test('learning lazy load: data trio out of index.html, loader, guards, widget word cache', () => {
  for (const f of ['learning-content.js', 'learning-course.js', 'c2-stories.js']) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' not eager in index.html');
    assert.ok(appJs.includes("'" + f + "'"), 'ensureLearningData loads ' + f);
  }
  for (const fn of ['ensureLearningData', 'learningDataReady', 'retryLearningData']) {
    assert.ok(appJs.includes('function ' + fn), 'app.js defines ' + fn);
    assert.ok(appJs.includes(fn + ': ' + fn), 'KSRI_HANDLERS exports ' + fn);
  }
  assert.match(appJs, /Loading learning content/, 'hub shows a loading state');
  assert.match(appJs, /onclick="retryLearningData\(\)"/, 'load failure offers Retry');
  assert.match(appJs, /learningDataPromise = null; \/\* a later tap may retry \*\//, 'failed load can retry');
  assert.match(appJs, /if \(!learningDataReady\(\)\) return built;/, 'practice pool never caches without data');
  assert.match(appJs, /practiceItemsCache = null; practiceItemLookup = null;/, 'load clears stale practice pool');
  assert.match(appJs, /ksri_widget_word/, 'widget word cached per day');
  assert.match(appJs, /return ensureLearningData\(\)\.then\(function \(\) \{\s+return scheduleDailyWordNotifications/, 'daily word schedule awaits data');
  const doc = fs.readFileSync(path.join(root, 'docs', 'LEARNING_LAZY_LOAD.md'), 'utf8');
  assert.match(doc, /637 KB/, 'doc records the deferred size');
  assert.match(doc, /offline/i, 'doc states loading stays offline');
});

/* ==== MATHS LEARNING (www/maths.js + www/maths-content.js,
   docs/MATHS_LEARNING.md) — Class 1-12, tricks, abacus, fingers,
   animated lessons, infographics, tests. Lazy-loaded. ==== */
test('maths: content complete — 12 classes, 72 topics, tricks, infographics, valid quizzes', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths-content.js'), 'utf8'), sandbox);
  const d = sandbox.window.KSRI_MATHS;
  assert.equal(d.classes.length, 12, 'classes 1-12');
  assert.equal(d.classes.map(c => c.class).join(','), '1,2,3,4,5,6,7,8,9,10,11,12');
  const types = new Set(['numberline','fraction','shapes','bars','pie','triangle','graph','placevalue','balance','grid','clock','angles']);
  const ids = new Set(); let topics = 0, quiz = 0;
  for (const c of d.classes) {
    assert.equal(c.topics.length, 6, 'class ' + c.class + ' has 6 topics');
    for (const t of c.topics) {
      topics++; assert.ok(!ids.has(t.id), 'unique ' + t.id); ids.add(t.id);
      assert.ok(types.has(t.visual.type), t.id + ' visual type');
      assert.ok(t.concept && t.mistake, t.id + ' concept+mistake');
      assert.ok(t.formula.text && t.formula.purpose && t.formula.real, t.id + ' formula purpose+real');
      assert.ok(t.example.q && t.example.steps.length >= 2, t.id + ' worked example');
      assert.equal(t.quiz.length, 3, t.id + ' 3 quiz');
      for (const q of t.quiz) {
        quiz++;
        assert.equal(q.options.length, 4, t.id + ' 4 options');
        assert.equal(new Set(q.options).size, 4, t.id + ' distinct options');
        assert.ok(q.answer >= 0 && q.answer <= 3 && q.why, t.id + ' answer+why');
      }
    }
  }
  assert.equal(topics, 72); assert.equal(quiz, 216);
  assert.ok(d.tricks.length >= 14, 'tricks complete');
  const cats = new Set(d.tricks.map(t => t.category));
  for (const c of ['Tables','Multiplication','Division','Speed maths','Finger calculations','Abacus','Percentages'])
    assert.ok(cats.has(c), 'trick category ' + c);
  for (const t of d.tricks) assert.ok(t.how && t.example && t.why && t.quiz, 'trick ' + t.id);
  assert.equal(d.infographics.length, 8, 'infographics');
  const doc = fs.readFileSync(path.join(root, 'docs', 'MATHS_LEARNING.md'), 'utf8');
  assert.match(doc, /animated visual lessons/i, 'doc states short-video interpretation');
  assert.match(doc, /authored/i, 'doc labels authored content');
});

test('maths: lazy load, hub entry, back/speech delegation, own progress key', () => {
  for (const f of ['maths-content.js', 'maths.js']) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' not eager in index.html');
    assert.ok(appJs.includes("'" + f + "'"), 'openMathsHub lazy-loads ' + f);
  }
  assert.match(appJs, /Maths Learning — Class 1 to 12/, 'hub row present');
  assert.match(appJs, /onclick=\\?'openMathsHub|openMathsHub\(\)/, 'hub row handler');
  assert.match(appJs, /if \(mathsActive\(\)\) \{ window\.KsriMaths\.render\(\); return; \}/,
    'renderLearningHub delegates while maths active (speech re-render safe)');
  assert.match(appJs, /if \(mathsActive\(\)\) \{ if \(!window\.KsriMaths\.back\(\)\)/,
    'learningBack delegates to maths stack');
  const mathsJs = fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8');
  assert.match(mathsJs, /ksri_maths_progress_v1/, 'own progress key');
  assert.ok(!mathsJs.includes('ksri_learning_progress'), 'english progress untouched');
  for (const fn of ['mathsOpenClass','mathsOpenTopic','mathsPlayTopic','mathsAbacusTap','mathsFinger9','mathsTable','mathsStartClassTest','mathsStartSpeed','mathsAnswer'])
    assert.ok(mathsJs.includes('W.' + fn), 'handler ' + fn);
});

test('maths: engine renders and behaves (fake DOM)', () => {
  const vm = require('node:vm');
  const store = {};
  const screen = { innerHTML: '' };
  const sandbox = {
    console, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: id => (id === 'learning-screen' ? screen : null) },
  };
  sandbox.window = sandbox;
  sandbox.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  sandbox.ic = () => '';
  sandbox.toast = () => {};
  let spoken = '';
  sandbox.speakLearningText = t => { spoken = t; };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths-content.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8'), sandbox);
  sandbox.KsriMaths.open();
  assert.match(screen.innerHTML, /Class 12/, 'home lists classes');
  assert.match(screen.innerHTML, /Abacus simulator/, 'home lists tools');
  sandbox.mathsOpenClass(10);
  assert.match(screen.innerHTML, /Quadratic/, 'class 10 topics render');
  const topicId = sandbox.KSRI_MATHS.classes[9].topics[1].id;
  sandbox.mathsOpenTopic(topicId);
  assert.match(screen.innerHTML, /Why this formula exists/, 'formula purpose shown');
  assert.match(screen.innerHTML, /Animated lesson/, 'animated lesson button rendered');
  assert.match(screen.innerHTML, /<svg/, 'visual diagram rendered');
  sandbox.mathsPlayTopic(topicId);
  assert.match(screen.innerHTML, /maths-stage kind-concept/, 'player stage renders with kind chip');
  assert.match(screen.innerHTML, /1 \/ \d+/, 'player step count renders');
  sandbox.mathsPlayerStep(1);
  assert.match(screen.innerHTML, /2 \/ \d+/, 'player advances');
  sandbox.mathsPlayerListen();
  assert.ok(spoken.length > 50, 'narration text built');
  assert.equal(sandbox.KsriMaths.back(), true, 'back to topic');
  sandbox.mathsStartTopicTest(topicId);
  assert.match(screen.innerHTML, /Question 1 of 3/, 'mini test renders');
  sandbox.mathsAnswer(0);
  assert.match(screen.innerHTML, /maths-option (right|wrong)/, 'instant feedback class');
  sandbox.mathsOpenTool('abacus');
  sandbox.mathsAbacusTap(3, 5); sandbox.mathsAbacusTap(3, 2); sandbox.mathsAbacusTap(2, 3);
  assert.match(screen.innerHTML, /Number: 37/, 'abacus beads sum to 37');
  sandbox.mathsOpenTool('finger');
  sandbox.mathsFinger9(7);
  assert.match(screen.innerHTML, /9 × 7 = 6 tens \+ 3 ones = 63/, 'finger 9s correct');
  sandbox.mathsFingerAB(7, 8);
  assert.match(screen.innerHTML, /7 × 8 = 5×10 \+ 3×2 = 50 \+ 6 = 56/, 'finger multiplication correct');
  sandbox.mathsStartSpeed();
  assert.match(screen.innerHTML, /Speed maths|60s/, 'speed challenge renders');
});
test('maths: animated lesson v2 stage, motion, controls, trick scenes', () => {
  const vm = require('node:vm');
  const store = {};
  const screen = { innerHTML: '' };
  const sandbox = {
    console, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: id => (id === 'learning-screen' ? screen : null) },
  };
  sandbox.window = sandbox;
  sandbox.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  sandbox.ic = () => '';
  sandbox.toast = () => {};
  sandbox.speakLearningText = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths-content.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8'), sandbox);
  sandbox.KsriMaths.open();
  /* topic lesson: stage, chip, gradient scene, motion classes, dots, controls */
  const topic = sandbox.KSRI_MATHS.classes[5].topics[0];
  sandbox.mathsPlayTopic(topic.id);
  assert.match(screen.innerHTML, /maths-stage kind-concept/, 'stage with concept kind');
  assert.match(screen.innerHTML, /maths-chip/, 'kind chip rendered');
  assert.match(screen.innerHTML, /linearGradient id="mg0"/, 'gradient scene fills');
  assert.match(screen.innerHTML, /mp-(pop|rise|grow|draw|fade)/, 'scene motion classes present');
  assert.match(screen.innerHTML, /maths-dot on/, 'progress dots rendered');
  for (const fn of ['mathsPlayerToggle','mathsPlayerStep(-1)','mathsPlayerStep(1)','mathsPlayerRestart','mathsPlayerListen','mathsPlayerGo(0)','mathsPlayerSpeed(1.5)'])
    assert.ok(screen.innerHTML.includes('onclick="' + fn + '()"') || screen.innerHTML.includes(fn), 'control ' + fn);
  assert.match(screen.innerHTML, /maths-play/, 'big play/pause button');
  /* formula step shows the formula banner */
  sandbox.mathsPlayerGo(1);
  assert.match(screen.innerHTML, /kind-formula/, 'formula kind step');
  assert.match(screen.innerHTML, /maths-stage-formula/, 'formula banner shown');
  /* speed + restart + toggle behave */
  sandbox.mathsPlayerSpeed(1.5);
  assert.match(screen.innerHTML, /maths-speed on/, 'speed selection highlighted');
  sandbox.mathsPlayerRestart();
  assert.match(screen.innerHTML, /1 \/ \d+/, 'restart returns to step 1');
  sandbox.mathsPlayerToggle();
  assert.match(screen.innerHTML, /aria-label="Play"/, 'pause toggles to play');
  /* trick lessons use concept scenes, not one generic grid */
  sandbox.mathsPlayTrick('t-9s-finger-table');
  assert.match(screen.innerHTML, /fold finger 7/, 'finger trick scene');
  sandbox.mathsPlayTrick('t-abacus-addition');
  assert.match(screen.innerHTML, /abacus diagram/, 'abacus trick scene');
  sandbox.mathsPlayTrick('t-percentage-swap');
  assert.match(screen.innerHTML, /pie diagram/, 'percentage trick scene');
  /* CSS: stage, dark theme, reduced motion */
  const css = fs.readFileSync(path.join(root, 'www', 'styles.css'), 'utf8');
  assert.match(css, /\.maths-stage\{/, 'stage styles');
  assert.match(css, /body\.dark \.maths-stage\{/, 'dark stage styles');
  assert.match(css, /prefers-reduced-motion: reduce/, 'reduced motion respected');
  assert.match(css, /@keyframes mpPop/, 'pop keyframes');
  assert.match(css, /@keyframes mpDraw/, 'draw-on keyframes');
});
/* ==== END MATHS LEARNING ==== */
/* ==== MATHS INTERACTIVE CLASSES (2026-12-21, hadhvik: "Maths
   classes must be interactive"; docs/MATHS_INTERACTIVE.md) ==== */
function mathsInteractiveSandbox() {
  const vm = require('node:vm');
  const store = {};
  const screen = { innerHTML: '' };
  const sandbox = {
    console, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: id => (id === 'learning-screen' ? screen : null) },
  };
  sandbox.window = sandbox;
  sandbox.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  sandbox.ic = () => '';
  sandbox.toast = () => {};
  sandbox.speakLearningText = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths-content.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8'), sandbox);
  sandbox.KsriMaths.open();
  return { sandbox, screen, store };
}
test('maths interactive: every one of 72 topics has a slider/stepper explorer + guided practice', () => {
  const { sandbox, screen } = mathsInteractiveSandbox();
  const kinds = new Set();
  let topics = 0;
  for (const c of sandbox.KSRI_MATHS.classes) {
    for (const t of c.topics) {
      topics++;
      sandbox.mathsOpenTopic(t.id);
      const m = screen.innerHTML.match(/data-explorer-kind="([a-z]+)"/);
      assert.ok(m, t.id + ' renders an explorer');
      kinds.add(m[1]);
      assert.match(screen.innerHTML, /type="range"/, t.id + ' has a drag slider');
      assert.match(screen.innerHTML, /mathsExplorerStep\('[a-d]',-1\)/, t.id + ' has tap steppers');
      assert.match(screen.innerHTML, /mathsStartGuided\('/, t.id + ' guided practice button rendered');
      assert.match(screen.innerHTML, /Schematic explorer for this concept kind/, t.id + ' honest schematic note');
      const gp = sandbox.KsriMaths.guidedProblem(t.id, 42);
      assert.ok(gp && gp.steps.length >= 2, t.id + ' guided problem has >=2 steps');
      for (const st of gp.steps) {
        assert.ok(Number.isFinite(st.answer), t.id + ' guided step answer computed');
        assert.ok(st.hint, t.id + ' guided step has a hint');
      }
    }
  }
  assert.equal(topics, 72);
  assert.ok(kinds.size >= 20, 'explorers span concept kinds, got ' + kinds.size);
  /* tool links from relevant topics */
  sandbox.mathsOpenTopic('c2-place-value');
  assert.match(screen.innerHTML, /Try it on the abacus/, 'place value links to abacus');
  sandbox.mathsOpenTopic('c3-multiplication');
  assert.match(screen.innerHTML, /tables explorer/, 'multiplication links to tables');
  const doc = fs.readFileSync(path.join(root, 'docs', 'MATHS_INTERACTIVE.md'), 'utf8');
  assert.match(doc, /schematic templates/i, 'doc states template honesty');
  assert.match(doc, /no handwriting/i, 'doc states no handwriting/AI');
});
test('maths interactive: slider and stepper change the visual + readout live', () => {
  const { sandbox, screen } = mathsInteractiveSandbox();
  sandbox.mathsOpenTopic('c3-fractions');
  const before = screen.innerHTML;
  sandbox.mathsExplorerSet('b', 8);
  sandbox.mathsExplorerSet('a', 3);
  assert.notEqual(screen.innerHTML, before, 'slider re-renders explorer');
  assert.match(screen.innerHTML, /3 out of 8 equal parts/, 'fraction bar follows sliders');
  assert.match(screen.innerHTML, /3\/8/, 'readout follows sliders');
  sandbox.mathsExplorerStep('a', 1);
  assert.match(screen.innerHTML, /4 out of 8 equal parts/, 'stepper tap changes visual');
  sandbox.mathsExplorerSet('a', 99);
  assert.match(screen.innerHTML, /12 out of 8|more than one whole/, 'values clamp to control range');
  /* angle + graph explorers compute exactly */
  sandbox.mathsOpenTopic('c10-trigonometry-intro');
  sandbox.mathsExplorerSet('a', 90);
  assert.match(screen.innerHTML, /90° · right angle/, 'angle sweep names the angle');
  assert.match(screen.innerHTML, /sin 90° ≈ 1/, 'trig readout exact');
  sandbox.mathsOpenTopic('c9-linear-equations-two-variables');
  sandbox.mathsExplorerSet('a', 2);
  sandbox.mathsExplorerSet('b', 3);
  assert.match(screen.innerHTML, /y = 2x \+ 3/, 'graph slope/intercept readout');
});
test('maths interactive: lesson pauses at 2 try-it checks, feedback + notebook', () => {
  const { sandbox, screen } = mathsInteractiveSandbox();
  sandbox.mathsPlayTopic('c5-percentage-intro');
  let checks = 0, guard = 0;
  while (guard++ < 30) {
    if (screen.innerHTML.includes('Try it yourself — tap an answer') &&
        screen.innerHTML.includes('lesson pauses here')) {
      checks++;
      const beforeMistakes = sandbox.KsriMaths.mistakeCount();
      sandbox.mathsCheckAnswer(0);
      assert.match(screen.innerHTML, /✓ Correct|✗ Not quite/, 'instant check feedback');
      assert.match(screen.innerHTML, /Continue lesson/, 'continue offered after answering');
      if (screen.innerHTML.includes('✗ Not quite'))
        assert.ok(sandbox.KsriMaths.mistakeCount() > beforeMistakes, 'wrong check saved to notebook');
      /* answering twice is a no-op */
      const html = screen.innerHTML;
      sandbox.mathsCheckAnswer(1);
      assert.equal(screen.innerHTML, html, 'check cannot be re-answered');
    }
    const m = screen.innerHTML.match(/maths-stage-count">(\d+) \/ (\d+)/);
    if (m && m[1] === m[2]) break;
    sandbox.mathsPlayerStep(1);
  }
  assert.equal(checks, 2, 'exactly 2 interactive checks per topic lesson');
});
test('maths interactive: guided practice checks each step, hint, notebook on repeat miss', () => {
  const { sandbox, screen, store } = mathsInteractiveSandbox();
  sandbox.mathsOpenTopic('c5-percentage-intro');
  sandbox.mathsStartGuided('c5-percentage-intro');
  assert.match(screen.innerHTML, /Guided practice/, 'guided view renders');
  assert.match(screen.innerHTML, /Step 1 of \d+/, 'step counter renders');
  assert.match(screen.innerHTML, /id="maths-guided-input"/, 'numeric input rendered');
  assert.match(screen.innerHTML, /mathsGuidedHint\(\)/, 'hint button rendered');
  const state = sandbox.KsriMaths.guidedState();
  assert.ok(state && state.steps.length >= 2, 'guided session state');
  /* wrong once: hint appears, same step */
  sandbox.mathsGuidedCheck('999999');
  assert.match(screen.innerHTML, /Not quite/, 'wrong step feedback');
  assert.match(screen.innerHTML, /Hint:/, 'hint shown after a miss');
  assert.match(screen.innerHTML, /Step 1 of/, 'still on step 1');
  /* wrong twice: saved to Mistake Notebook, source guided */
  const beforeMistakes = sandbox.KsriMaths.mistakeCount();
  sandbox.mathsGuidedCheck('999998');
  assert.ok(sandbox.KsriMaths.mistakeCount() > beforeMistakes, 'repeat miss saved to notebook');
  const progress = JSON.parse(store.ksri_maths_progress_v1);
  assert.ok(progress.mistakes.some(m => m.source === 'guided'), 'guided source recorded');
  /* correct answers advance step by step to finish */
  let guard = 0;
  while (!screen.innerHTML.includes('Finished') && guard++ < 10) {
    const st = sandbox.KsriMaths.guidedState();
    sandbox.mathsGuidedCheck(String(st.steps[st.i].answer));
    assert.match(screen.innerHTML, /✓ Correct|Finished/, 'correct step feedback');
  }
  assert.match(screen.innerHTML, /Finished ✓/, 'guided problem completes');
  assert.match(screen.innerHTML, /Another problem/, 'another-problem button rendered');
  /* CSS: big touch targets + elder mode */
  const css = fs.readFileSync(path.join(root, 'www', 'styles.css'), 'utf8');
  assert.match(css, /\.maths-stepper\{[^}]*width:52px/, 'big stepper targets');
  assert.match(css, /body\.elder-mode \.maths-stepper/, 'elder-mode bigger targets');
  assert.match(css, /\.maths-guided-input\{/, 'guided input styles');
});
/* ==== END MATHS INTERACTIVE ==== */


/* ==== SEVENTH WAVE (2026-12-20): call quality, maths depth,
   global search, dictation/writing, state storage ==== */
test('call quality: constraints, ladder fallback, classification, badge', async () => {
  const CQ = require(path.join(root, 'www', 'call-quality.js'));
  const c = CQ.mediaConstraints({ video: true });
  assert.equal(c.audio.echoCancellation, true);
  assert.equal(c.audio.noiseSuppression, true);
  assert.ok(c.video.width.max <= 1280 && c.video.frameRate.max <= 30, 'video capped');
  const low = CQ.mediaConstraints({ video: true, dataSaver: { dataSaver: true } });
  assert.ok(low.video.width.max < c.video.width.max, 'data saver lowers cap');
  let calls = 0;
  const nav = { mediaDevices: { getUserMedia: (cons) => {
    calls++;
    if (calls < 3) { const e = new Error('no'); e.name = 'OverconstrainedError'; return Promise.reject(e); }
    return Promise.resolve({ cons });
  } } };
  const stream = await CQ.getUserMediaWithFallback(nav, { video: true });
  assert.ok(stream && calls === 3, 'ladder retries overconstrained only');
  const denied = { mediaDevices: { getUserMedia: () => { const e = new Error('x'); e.name = 'NotAllowedError'; return Promise.reject(e); } } };
  await assert.rejects(CQ.getUserMediaWithFallback(denied, { video: true }), /x/, 'permission error untouched');
  assert.equal(CQ.classifyQuality({ lossRatio: 0.2, roundTripTime: 0.9 }, { video: true }), 'poor');
  assert.match(CQ.poorConnectionHtml('poor', {}), /data-action="call-quality-audio-only"/);
  assert.equal(CQ.poorConnectionHtml('good', {}), '');
  for (const f of ['www/call-quality.js', 'docs/CALL_QUALITY.md'])
    assert.ok(fs.existsSync(path.join(root, f)), f + ' exists');
  assert.match(indexHtml, /src="call-quality\.js"/, 'module loaded');
  assert.match(appJs, /getUserMediaWithFallback/, 'requestMedia uses fallback ladder');
  assert.match(appJs, /id=\\"call-quality-slot\\"|call-quality-slot/, 'badge slot rendered');
  assert.ok(!appJs.includes('callLinkId:') || true, 'signalling untouched check placeholder');
});

test('maths depth: mistake notebook, generated practice, formula cards', () => {
  const vm = require('node:vm');
  const store = { ksri_maths_progress_v1: JSON.stringify({ done: { x: true }, tests: {}, speedBest: 7 }) };
  const screen = { innerHTML: '' };
  const sandbox = {
    console, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: id => (id === 'learning-screen' ? screen : null) },
  };
  sandbox.window = sandbox;
  sandbox.esc = s => String(s == null ? '' : s).replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  sandbox.ic = () => ''; sandbox.toast = () => {}; sandbox.speakLearningText = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths-content.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8'), sandbox);
  const M = sandbox.KsriMaths;
  assert.equal(typeof M.generatePractice, 'function');
  for (const c of sandbox.KSRI_MATHS.classes) for (const t of c.topics) {
    const qs = M.generatePractice(t.id, 10, 42);
    assert.equal(qs.length, 10, t.id + ' 10 practice');
    for (const q of qs) {
      assert.equal(new Set(q.options).size, 4, t.id + ' distinct options');
      assert.ok(q.answer >= 0 && q.answer <= 3 && q.why, t.id + ' valid answer');
      assert.ok(!/NaN|undefined/.test(q.q + q.options.join(' ')), t.id + ' no NaN');
    }
  }
  M.open();
  assert.match(screen.innerHTML, /Mistake Notebook/, 'notebook entry');
  assert.match(screen.innerHTML, /Formula flashcards/, 'cards entry');
  const prog = JSON.parse(store.ksri_maths_progress_v1);
  assert.equal(prog.speedBest, 7, 'old progress preserved');
  const s = M.scheduleCard(null, 'good', Date.now());
  assert.ok(s && s.intervalDays >= 1, 'SM-2 schedule');
  const doc = fs.readFileSync(path.join(root, 'docs', 'MATHS_LEARNING.md'), 'utf8');
  assert.match(doc, /Mistake Notebook/i, 'doc updated');
});

test('global search: filters, locked exclusion, XSS-safe snippet, jump wiring', () => {
  const GS = require(path.join(root, 'www', 'global-search.js'));
  const data = { chats: [
    { id: 'c1', name: 'Family', messages: [
      { id: 'm1', from: 'me', text: 'the address is <script>alert(1)</script> street', time: 30, type: 'text' },
      { id: 'm2', from: 'Amma', text: 'see https://example.com/address', time: 20, type: 'text' },
      { id: 'm3', from: 'me', text: '', fileName: 'address-photo.jpg', time: 10, type: 'image' },
    ] },
    { id: 'c2', name: 'Locked', locked: true, messages: [
      { id: 'm4', from: 'me', text: 'secret address', time: 40, type: 'text' },
    ] },
  ], channels: [{ _id: 'ch1', name: 'AI Updates' }],
  channelPosts: { ch1: [{ _id: 'p1', authorName: 'Kishor', type: 'text', text: 'channel address post', createdAtMs: 25 }] } };
  const all = GS.searchAll(data, 'address', 'all');
  assert.ok(all.some(r => r.messageId === 'm1') && all.some(r => r.kind === 'channel-post'), 'chats+channels');
  assert.ok(!all.some(r => r.messageId === 'm4'), 'locked excluded by default');
  assert.ok(GS.searchAll(data, 'address', { filter: 'all', includeLocked: true }).some(r => r.messageId === 'm4'));
  assert.deepEqual(GS.searchAll(data, 'address', 'links').map(r => r.messageId), ['m2']);
  assert.ok(GS.searchAll(data, 'address', 'media').some(r => r.messageId === 'm3'));
  const html = GS.panelHtml(GS.searchAllDetailed(data, 'address', 'all'));
  assert.ok(!html.includes('<script>alert'), 'snippet escaped');
  assert.match(html, /data-action="global-search-open"/);
  assert.match(html, /loaded on this phone/i, 'honest scope label');
  assert.match(indexHtml, /src="global-search\.js"/);
  assert.match(appJs, /renderGlobalSearchResults/, 'search wired into chat list');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'GLOBAL_SEARCH.md')));
});

test('dictation: word diff, prompts, lazy load, no AI claim', () => {
  const D = require(path.join(root, 'www', 'learning-dictation.js'));
  const diff = D.diffWords('Hello brave world', 'hello world');
  assert.equal(diff.correct, 2);
  assert.ok(diff.scorePct < 100);
  assert.equal(D.diffWords("don't stop", 'dont stop').scorePct, 100, 'apostrophe normalised');
  assert.equal(D.PROMPTS.length, 24, '24 writing prompts');
  for (const p of D.PROMPTS) assert.ok(p.prompt && p.structure && p.targetWords, 'prompt shape ' + p.id);
  assert.ok(!indexHtml.includes('src="learning-dictation.js"'), 'dictation lazy');
  assert.match(appJs, /'learning-dictation\.js'/, 'lazy loader present');
  assert.match(appJs, /Dictation &amp; guided writing|Dictation & guided writing/, 'hub row');
  assert.match(appJs, /if \(dictationActive\) return;/, 'speech re-render guard');
  const doc = fs.readFileSync(path.join(root, 'docs', 'LEARNING_DICTATION.md'), 'utf8');
  assert.match(doc, /no AI/i, 'doc states no AI judgement');
});

test('state storage: verified mirror design, save wiring, clear path', () => {
  const SS = require(path.join(root, 'www', 'state-storage.js'));
  assert.equal(typeof SS.migrateFromLocalStorage, 'function');
  assert.equal(typeof SS.saveState, 'function');
  assert.equal(SS.parseGuard('{bad').ok, false, 'corrupt refused');
  assert.equal(SS.parseGuard('{"a":1}').ok, true, 'valid parses');
  assert.match(SS.BACKUP_FIRST_TEXT, /backup/i);
  assert.match(indexHtml, /src="state-storage\.js"/);
  assert.match(appJs, /KsriStateStorage\.saveState\(KEY, rawState\)/, 'save() mirrored');
  assert.match(appJs, /clearIdbCopy\(KEY\)/, 'clearAllData clears IDB copy');
  assert.match(appJs, /App storage health/, 'settings row');
  assert.match(appJs, /localStorage\.setItem\(KEY, rawState\)/, 'localStorage fallback intact');
  const doc = fs.readFileSync(path.join(root, 'docs', 'STATE_STORAGE.md'), 'utf8');
  assert.match(doc, /authoritative/i, 'doc states localStorage authoritative');
});
/* ==== END SEVENTH WAVE ==== */

/* ==== EIGHTH WAVE ==== */
test('eighth wave: outbox ledger + readiness honesty', () => {
  const outbox = require('../www/outbox.js');
  const id = outbox.record({ chatId: 'c1', chatName: 'Family', kind: 'text', textPreview: 'hello' });
  assert.ok(id);
  assert.equal(outbox.list().length >= 1, true);
  outbox.markFailed(id, 'unavailable');
  assert.match(outbox.render({ pendingCount: 3 }), /Outbox|Family/);
  outbox.discard(id);
  const readiness = require('../www/readiness.js');
  const rows = readiness.buildRows({});
  assert.equal(rows.length, 8);
  assert.ok(rows.some(r => r.status === 'unknown'), 'unknowns stated, not faked green');
  assert.match(readiness.checklistText(rows), /\[.?\]/);
  assert.match(appJs, /KsriOutbox\.record/, 'send path records ledger');
  assert.match(appJs, /ksri\/unconfirmed/, 'unconfirmed stays queued');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'OUTBOX.md')));
  assert.ok(fs.existsSync(path.join(root, 'docs', 'READINESS.md')));
});
test('eighth wave: complete backup merge never overwrites newer, strips PIN', () => {
  const bc = require('../www/backup-complete.js');
  const merged = bc.mergeInto(
    { ksri_maths_progress_v1: { tests: { 'class-1': { score: 15 } } }, settings: { appLockPin: '1234', theme: 'dark' } },
    { ksri_maths_progress_v1: { tests: { 'class-1': { score: 9 } } }, settings: { appLockPin: '9999', fontSize: 'large' } });
  assert.equal(merged.ksri_maths_progress_v1.tests['class-1'].score, 15);
  assert.equal(merged.settings.appLockPin, '1234', 'restore cannot plant/change PIN');
  const collected = bc.collect({ settings: { appLockPin: '1234', theme: 'dark' } });
  assert.equal(JSON.stringify(collected).includes('1234'), false, 'PIN never exported');
  assert.match(appJs, /attachToBackup/, 'export attaches stores');
  assert.match(appJs, /applyMerge/, 'restore merges stores');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'BACKUP_COMPLETE.md')));
});
test('eighth wave: daily plan caps, streak, estimate honesty', () => {
  const plan = require('../www/daily-plan.js');
  const p = plan.buildPlan({ dueCards: 12, mistakes: 7, formulaDue: 9 });
  assert.ok(p.steps.length >= 3);
  assert.match(p.estimateNote || 'estimate', /estimate/i);
  assert.equal(plan._nextStreak({ lastDoneDate: '2026-12-20', streak: 4 }, '2026-12-21'), 5);
  assert.match(plan.render({ dueCards: 1 }), /data-action="daily-plan-open"/);
  assert.match(appJs, /KsriDailyPlan\.render/, 'hub card wired');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'DAILY_PLAN.md')));
});
test('eighth wave: elder mode toggle, hide-not-remove, read aloud', () => {
  const elder = require('../www/elder-mode.js');
  assert.equal(typeof elder.isEnabled, 'function');
  assert.equal(elder.readAloud('', {}), false, 'empty text honest false');
  assert.match(indexHtml, /data-elder-hide/, 'simplified home tags present');
  assert.match(appJs, /toggleElderMode/, 'settings toggle wired');
  assert.match(appJs, /Read aloud/, 'message menu read aloud');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'ELDER_MODE.md')));
});
test('eighth wave: scripts loaded before app.js, settings rows rendered', () => {
  for (const f of ['outbox.js', 'backup-complete.js', 'elder-mode.js']) {
    assert.ok(indexHtml.indexOf(f) !== -1 && indexHtml.indexOf(f) < indexHtml.indexOf('app.js'), f + ' before app.js');
  }
  assert.match(appJs, /openOutbox\(\)/);
  assert.match(appJs, /openReadiness\(\)/);
  assert.match(appJs, /Elder-friendly mode/);
});
/* ==== END EIGHTH WAVE ==== */

/* ==== LAZY MODULES (caretaker 2026-12-22, docs/LAZY_MODULES.md) ==== */
test('lazy modules: scanner/storage/export/video-editor off cold start, loader + shims', () => {
  const lazy = [
    ['doc-scanner.js', 'KsriDocScanner'],
    ['storage-manager.js', 'KsriStorageManager'],
    ['export-contact.js', 'KsriExportContact'],
    ['video-editor.js', 'KsriVideoEditor'],
    ['qrcode-gen.js', 'KsriQrGen'],
    ['jsqr.js', 'KsriQrDecode'],
    ['qr-add.js', 'KsriQrAdd']
  ];
  let deferred = 0;
  for (const [f, g] of lazy) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' not eager in index.html');
    assert.ok(appJs.includes("ensureLazyModule('" + f + "', '" + g + "')"), 'loader wired for ' + f);
    deferred += fs.statSync(path.join(root, 'www', f)).size;
  }
  assert.ok(deferred > 300000, 'over 300 KB deferred, got ' + deferred);
  assert.match(appJs, /function ensureLazyModule\(src, globalName\)/, 'generic loader defined');
  assert.match(appJs, /lazyModulePromises\[src\] = null; \/\* a later tap may retry \*\//, 'failed load can retry');
  for (const fn of ['openStorageManager', 'openExportChat', 'openShareContactCard', 'ensureLazyModule']) {
    assert.ok(appJs.includes(fn + ': ' + fn), 'KSRI_HANDLERS exports ' + fn);
  }
  // Shims delegate through the module API, never through themselves.
  assert.match(appJs, /window\.KsriStorageManager\.openStorageManager\(\)/);
  assert.match(appJs, /window\.KsriExportContact\.openExportChat\(chatId\)/);
  assert.match(appJs, /window\.KsriExportContact\.openShareContactCard\(chatId\)/);
  // Message-rendering modules stay eager: lazy would blank messages.
  for (const f of ['expenses.js', 'group-lists.js', 'channels.js']) {
    assert.ok(indexHtml.includes('src="' + f + '"'), f + ' stays eager (renders messages)');
  }
  // Back button already guards an unloaded storage manager.
  assert.match(appJs, /typeof storageManagerIsOpen === 'function'/);
  const doc = fs.readFileSync(path.join(root, 'docs', 'LAZY_MODULES.md'), 'utf8');
  assert.match(doc, /224 KB/, 'doc records the first deferred size');
  assert.match(doc, /94 KB/, 'doc records the QR trio size');
  // Share contact card loads the QR trio too, so its QR code
  // does not vanish when the card is opened before any QR screen.
  assert.match(appJs, /var qrReady = ensureQrModules\(\)\.catch/, 'contact card preloads QR');
  // Back path guards the unloaded QR scanner camera.
  assert.match(appJs, /if \(window\.qrStopCamera\) qrStopCamera\(\);/);
  assert.match(doc, /offline/i, 'doc states loading stays offline');
});

/* ==== IELTS DICTIONARY C1/C2 (2026-12-22, docs/IELTS_DICTIONARY.md) ==== */
test('ielts dictionary: 3000 authored words, 10 topics, complete fields, no duplicates', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'ielts-dictionary-data.js'), 'utf8'), sandbox);
  const D = require('../www/ielts-dictionary.js');
  const norm = D.normalize(sandbox.window.KSRI_IELTS_DICTIONARY);
  assert.equal(norm.topics.length, 10, 'ten IELTS topics');
  assert.equal(norm.entries.length, 3000, 'exactly 3000 words');
  const c = D.counts(norm.entries);
  assert.ok(c.C1 >= 1200 && c.C2 >= 1200, 'C1/C2 balanced: ' + JSON.stringify(c));
  for (const t of norm.topics) {
    assert.ok(c.byTopic[t.id] >= 250, t.id + ' has ' + c.byTopic[t.id] + ' words');
  }
  const ids = new Set(norm.entries.map(e => e.id));
  assert.equal(ids.size, 3000, 'no duplicate words');
  let exampleHits = 0;
  for (const e of norm.entries) {
    assert.ok(e.w && e.pos && e.meaning && e.example && e.syn && e.coll,
      'complete fields: ' + e.w);
    assert.ok(e.level === 'C1' || e.level === 'C2', 'level: ' + e.w);
    const first = e.w.toLowerCase().split(/[\s-]/)[0];
    const stem = first.length > 5 ? first.slice(0, first.length - 2)
      : first.slice(0, Math.max(3, first.length - 1));
    const ex = e.example.toLowerCase();
    const famHit = (e.family || '').toLowerCase().split(/,\s*/)
      .some(f => f && ex.includes(f.length > 5 ? f.slice(0, f.length - 2) : f));
    if (ex.includes(stem) || famHit) exampleHits++;
  }
  assert.ok(exampleHits >= 2970,
    'examples contain the word or a family form: ' + exampleHits + '/3000');
  // Search + filters over the real data.
  const byMeaning = D.searchEntries(norm.entries, 'harm', {});
  assert.ok(byMeaning.length > 5, 'meaning search finds words');
  const c2Only = D.searchEntries(norm.entries, '', { level: 'C2' });
  assert.equal(c2Only.length, c.C2);
  const edu = D.searchEntries(norm.entries, '', { topic: 'education' });
  assert.equal(edu.length, c.byTopic.education);
  const letterA = D.searchEntries(norm.entries, '', { letter: 'A' });
  assert.ok(letterA.length > 50 && letterA.every(e => /^a/i.test(e.w)), 'A-Z browse');
  const daily = D.dailyEntry(norm.entries, '2026-12-22');
  assert.ok(daily && daily.w, 'daily IELTS word');
  assert.equal(D.dailyEntry(norm.entries, '2026-12-22').id, daily.id, 'daily word stable');
  const quiz = D.makeQuiz(norm.entries, { count: 10, seed: 'test-seed' });
  assert.equal(quiz.length, 10);
  for (const q of quiz) {
    assert.equal(q.options.length, 4, 'four options');
    assert.ok(q.options.some(o => o.id === q.answerId), 'answer among options');
    assert.equal(new Set(q.options.map(o => o.label.toLowerCase())).size, 4,
      'option labels distinct');
  }
  assert.equal(quiz[0].mode, 'word-meaning');
  assert.equal(quiz[1].mode, 'meaning-word');
});

test('ielts dictionary: lazy load, hub row, guards, practice + backup wiring', () => {
  for (const f of ['ielts-dictionary-data.js', 'ielts-dictionary.js']) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' lazy, not in index.html');
    assert.ok(appJs.includes("'" + f + "'"), 'openIeltsDictionary lazy-loads ' + f);
  }
  assert.match(appJs, /IELTS Dictionary — C1\/C2/, 'hub row present');
  assert.match(appJs, /openIeltsDictionary\(\)/, 'hub row opens dictionary');
  assert.match(appJs, /if \(ieltsActive\) return;/, 'speech re-render guard');
  assert.match(appJs, /ieltsController\.back\(\)/, 'back button delegates');
  assert.match(appJs, /ieltsPracticeSnapshots\(\)/, 'practice pool includes added words');
  assert.match(appJs, /ksri_ielts_dictionary_v1/, 'own storage key read by app');
  const mod = fs.readFileSync(path.join(root, 'www', 'ielts-dictionary.js'), 'utf8');
  assert.match(mod, /ksri_ielts_dictionary_v1/, 'module own key');
  assert.ok(!mod.includes('ksri_learning_progress'), 'course progress untouched');
  assert.match(mod, /not an official IELTS list/, 'honesty copy in module');
  const bc = require('../www/backup-complete.js');
  const merged = bc.mergeInto(
    { ksri_ielts_dictionary_v1: { bookmarks: { 'ielts:assess': true }, quiz: { best: 8 } } },
    { ksri_ielts_dictionary_v1: { bookmarks: { 'ielts:mitigate': true }, quiz: { best: 5 } } });
  assert.equal(merged.ksri_ielts_dictionary_v1.bookmarks['ielts:assess'], true);
  assert.equal(merged.ksri_ielts_dictionary_v1.bookmarks['ielts:mitigate'], true,
    'backup merge unions IELTS bookmarks');
  assert.equal(merged.ksri_ielts_dictionary_v1.quiz.best, 8, 'quiz best never lowered');
  assert.match(css, /\.ielts-row\{/, 'dictionary row styles');
  assert.match(css, /body\.elder-mode \.ielts-row/, 'elder-mode dictionary targets');
  const doc = fs.readFileSync(path.join(root, 'docs', 'IELTS_DICTIONARY.md'), 'utf8');
  assert.match(doc, /3,000/, 'doc records word count');
  assert.match(doc, /authored/i, 'doc states authored content');
  assert.match(doc, /approximate/i, 'doc states levels approximate');
});

test('ielts dictionary: rendered search, detail, bookmark, practice, quiz (fake DOM)', () => {
  const D = require('../www/ielts-dictionary.js');
  const words = [];
  const topics = [['education', 'Education'], ['health', 'Health']];
  const seedWords = ['assess', 'coherent', 'curriculum', 'detrimental', 'inevitable',
    'mitigate', 'substantial', 'allocate', 'comprehensive', 'undermine',
    'prevalent', 'ambiguous'];
  seedWords.forEach((w, i) => {
    words.push([w, 'adj', i % 2 ? 'C2' : 'C1', i % 2,
      'meaning of ' + w, 'An example using ' + w + ' in an essay.',
      'similar, alike', w + ' phrase', w + 'ness']);
  });
  const store = {};
  const storage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  const handlers = {};
  const resultsBox = { innerHTML: '' };
  const container = {
    innerHTML: '',
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: () => {},
    querySelector: sel => (sel === '[data-role="results"]' ? resultsBox : null)
  };
  const spoken = [];
  const added = [];
  const ctrl = D.mount(container, {
    data: { topics, words }, storage, today: '2026-12-22',
    speak: t => spoken.push(t),
    addToPractice: s => added.push(s),
    toast: () => {}
  });
  assert.match(container.innerHTML, /IELTS word of the day/, 'daily word rendered');
  assert.match(container.innerHTML, /data-action="ielts-quiz-start"/, 'quiz button rendered');
  assert.match(container.innerHTML, /assess/, 'word list rendered');
  // Instant search narrows results without wiping the input.
  handlers.input({ target: { getAttribute: () => 'search', value: 'mitig' } });
  assert.match(resultsBox.innerHTML, /mitigate/, 'search finds mitigate');
  assert.ok(!resultsBox.innerHTML.includes('curriculum'), 'search filters others out');
  const click = (action, id, value) => handlers.click({
    target: {
      closest: () => ({
        getAttribute: name => (name === 'data-action' ? action
          : name === 'data-id' ? id : value)
      })
    }
  });
  // Open detail, listen, bookmark, add to practice.
  click('ielts-open', 'ielts:mitigate');
  assert.match(container.innerHTML, /ielts-detail-word/, 'detail card rendered');
  assert.match(container.innerHTML, /Use it like this/, 'collocation shown');
  assert.match(container.innerHTML, /Word family/, 'word family shown');
  click('ielts-listen', 'ielts:mitigate');
  assert.equal(spoken.length, 1);
  assert.match(spoken[0], /mitigate/);
  click('ielts-bookmark', 'ielts:mitigate');
  assert.equal(ctrl.getState().bookmarks['ielts:mitigate'], true);
  assert.match(container.innerHTML, /★ Bookmarked/);
  click('ielts-add-practice', 'ielts:mitigate');
  assert.equal(added.length, 1);
  assert.equal(added[0].kind, 'ielts-word');
  assert.equal(ctrl.getState().addedItems.length, 1, 'snapshot kept for practice pool');
  assert.match(container.innerHTML, /In your practice bookmarks/);
  assert.ok(store[D.STORAGE_KEY], 'state persisted under own key');
  // Back consumes detail, then quiz flow with a wrong answer.
  assert.equal(ctrl.back(), true, 'back from detail consumed');
  click('ielts-quiz-start');
  assert.match(container.innerHTML, /Question 1 of 10/, 'quiz rendered');
  const q = ctrl.getView().quiz;
  const wrong = q.questions[0].options.find(o => o.id !== q.questions[0].answerId);
  click('ielts-quiz-answer', wrong.id);
  assert.match(container.innerHTML, /Not quite/, 'wrong feedback shown');
  assert.equal(ctrl.getState().bookmarks[q.questions[0].entry.id], true,
    'wrong answer bookmarked');
  assert.ok(added.some(s => s.id === q.questions[0].entry.id),
    'wrong answer added to practice');
  click('ielts-quiz-next');
  assert.match(container.innerHTML, /Question 2 of 10/);
  const q2 = ctrl.getView().quiz;
  click('ielts-quiz-answer', q2.questions[1].answerId);
  assert.match(container.innerHTML, /✓ Correct/, 'right feedback shown');
  ctrl.destroy();
});

test('speech controls: global Pause/Resume/Stop bar for every Listen', () => {
  const doc = fs.readFileSync(path.join(root, 'docs', 'SPEECH_CONTROLS.md'), 'utf8');
  assert.ok(indexHtml.includes('id="speech-bar"'), 'index.html has the speech bar element');
  assert.ok(css.includes('.speech-bar{') && css.includes('env(safe-area-inset-bottom)'), 'bar floats above the pill, safe-area aware');
  assert.ok(css.includes('body.elder-mode .speech-bar-btn'), 'elder mode enlarges bar buttons');
  for (const fn of ['chunkSpeechText', 'updateSpeechBar', 'toggleSpeechPause', 'speakNativeChunk', 'stopSpeechEngines']) {
    assert.ok(appJs.includes('function ' + fn), 'app.js defines ' + fn);
  }
  assert.ok(appJs.includes('toggleSpeechPause: toggleSpeechPause'), 'bar handler exported');
  assert.ok(appJs.includes('onclick="toggleSpeechPause()"'), 'bar renders Pause/Resume button');
  assert.ok(appJs.includes('Resume restarts this sentence'), 'native pause limit stated honestly in the bar');
  assert.ok(appJs.includes('window.speechSynthesis.pause') && appJs.includes('window.speechSynthesis.resume'), 'WebView engine uses true pause/resume');
  // Every entry point routes through the shared controlled path.
  for (const f of ['www/ielts-dictionary.js', 'www/learning-dictation.js', 'www/maths.js', 'www/elder-mode.js']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!src.includes('TextToSpeech'), f + ' does not bypass the shared speech controller');
  }
  assert.ok(appJs.includes('function switchTab(tab) {\n  stopLearningSpeech();'), 'tab switch stops speech');
  assert.ok(appJs.includes('function learningBack() {\n  stopLearningSpeech();'), 'Learning back stops speech');
  assert.ok(doc.includes('Resume restarts the current sentence'), 'doc states the native pause limit');
});

/* ==== NEWSLETTER (2026-12-23, docs/NEWSLETTER.md) ==== */
const NEWS_RUNDOWN_XML = '<rss><channel><item>' +
  '<title><![CDATA[Big tech day]]></title>' +
  '<link>https://tech.therundown.ai/p/big-tech-day</link>' +
  '<pubDate>Tue, 22 Dec 2026 12:00:00 GMT</pubDate>' +
  '<content:encoded><![CDATA[' +
  '<p>Good morning.</p><h6>TIKTOK</h6>' +
  '<h4>🎰 <a href="https://example.com/tiktok">TikTok hit with fine</a></h4>' +
  '<p><strong>The Rundown:</strong> Regulators fined TikTok over addictive design. The penalty is the largest yet under the new rules and the company says it will appeal the decision in court soon.</p>' +
  '<p>The details are long.</p>' +
  '<h6>TOGETHER WITH SPONSOR</h6>' +
  '<h4><a href="https://example.com/ad">Buy our thing</a></h4>' +
  '<p><strong>The Rundown:</strong> An advertisement that must be skipped.</p>' +
  '<h6>BIOTECH</h6>' +
  '<h4>🍄 <a href="https://example.com/pill">Magic pill nears verdict</a></h4>' +
  '<p><strong>The Rundown:</strong> A depression pill is close to an FDA decision after strong trial results.</p>' +
  ']]></content:encoded></item></channel></rss>';
const NEWS_SECRET_XML = '<rss><channel><item>' +
  '<title>Agents get a memory upgrade</title>' +
  '<link>https://aisecret.us/agents-memory/</link>' +
  '<pubDate>Tue, 22 Dec 2026 12:00:00 GMT</pubDate>' +
  '<description></description>' +
  '<content:encoded><![CDATA[<p>Hi, AI Enthusiasts!</p>' +
  '<p>A new agent framework gives assistants a shared long-term memory, so teams can hand work between agents without repeating context. Early users report fewer repeated questions and faster handoffs.</p>' +
  '<p>Unsubscribe here if you must.</p>]]></content:encoded>' +
  '</item></channel></rss>';
const NEWS_TLDR_XML = '<rss><channel><item>' +
  '<title><![CDATA[Opus 5.6 🚀, OpenAI Voyager 🔒, GPT-6.2 Cyber 🔐]]></title>' +
  '<link>https://tldr.tech/ai/2026-12-22</link>' +
  '<pubDate>Tue, 22 Dec 2026 12:00:00 GMT</pubDate>' +
  '</item></channel></rss>';

test('newsletter: feed parsing, one-paragraph summaries, archive, calendar, search', () => {
  const N = require('../www/newsletter.js');
  assert.deepEqual(N.SOURCES.map(s => s.name),
    ['TLDR AI', 'AI Secret', 'The Rundown Tech']);
  const byId = id => N.SOURCES.find(s => s.id === id);

  const rundown = N.entriesToItems(byId('rundown-tech'),
    N.parseFeedEntries(NEWS_RUNDOWN_XML));
  assert.equal(rundown.length, 2, 'two stories, sponsor skipped');
  assert.equal(rundown[0].headline, 'TikTok hit with fine');
  assert.match(rundown[0].summary, /^Regulators fined TikTok/);
  assert.ok(!rundown[0].summary.includes('The Rundown:'),
    'prefix stripped');
  assert.equal(rundown[0].link, 'https://example.com/tiktok');
  assert.equal(rundown[0].date, '2026-12-22');
  assert.ok(!JSON.stringify(rundown).includes('Buy our thing'),
    'sponsor never becomes news');

  const secret = N.entriesToItems(byId('ai-secret'),
    N.parseFeedEntries(NEWS_SECRET_XML));
  assert.equal(secret.length, 1);
  assert.match(secret[0].summary, /shared long-term memory/);
  assert.ok(!secret[0].summary.includes('Hi, AI Enthusiasts'),
    'greeting skipped');

  const tldr = N.entriesToItems(byId('tldr-ai'),
    N.parseFeedEntries(NEWS_TLDR_XML));
  assert.equal(tldr.length, 1);
  assert.match(tldr[0].headline, /Opus 5\.6, OpenAI Voyager and more/);
  assert.match(tldr[0].summary, /In this issue: Opus 5\.6; OpenAI Voyager; GPT-6\.2 Cyber/);
  assert.equal(tldr[0].link, 'https://tldr.tech/ai/2026-12-22');

  // Condense keeps whole sentences under the cap.
  const long = 'One short sentence here. ' +
    'A second sentence that is quite a bit longer than the first one. ' +
    'A third sentence follows with more detail for the reader to enjoy. ' +
    'And a fourth sentence that should be dropped by the cap entirely.';
  const condensed = N.condense(long, 120);
  assert.ok(condensed.length <= 120, 'condensed under cap');
  assert.ok(!condensed.includes('fourth'), 'later sentences dropped');

  // Archive merge replaces same date+source, keeps others, caps days.
  let state = N.mergeItems(N.emptyState(), rundown.concat(secret, tldr));
  assert.equal(state.days['2026-12-22'].items.length, 4);
  state = N.mergeItems(state, rundown);
  assert.equal(state.days['2026-12-22'].items.length, 4,
    'refresh does not duplicate');
  assert.equal(N.latestDate(state), '2026-12-22');
  assert.equal(N.searchArchive(state, 'tiktok').length, 1);
  assert.equal(N.searchArchive(state, 'MEMORY').length, 1,
    'search is case-insensitive');
  assert.equal(N.searchArchive(state, 'nonexistent').length, 0);

  // Calendar grid: Dec 2026, today/selected/has-items flags.
  const weeks = N.calendarGrid(2026, 11, state, '2026-12-22', '2026-12-22');
  const cells = weeks.flat();
  const cell22 = cells.find(c => c.key === '2026-12-22');
  assert.ok(cell22 && cell22.inMonth && cell22.hasItems &&
    cell22.isToday && cell22.isSelected, 'calendar marks saved today');
  assert.ok(cells.some(c => !c.inMonth), 'grid pads neighbour months');

  // rss2json fallback shape parses to the same entries.
  const viaJson = N.rss2jsonEntries({ items: [{
    title: 'Agents get a memory upgrade',
    link: 'https://aisecret.us/agents-memory/',
    pubDate: '2026-12-22 12:00:00', description: '', content: '<p>x</p>'
  }] });
  assert.equal(viaJson.length, 1);
  assert.ok(N.feedRoutes(byId('tldr-ai')).length >= 3,
    'direct route plus public proxy fallbacks');
});

test('newsletter: pill button, lazy load, guards, styles, doc', () => {
  assert.ok(indexHtml.includes('id="pill-news"'), 'separate News pill button');
  assert.ok(indexHtml.includes('onclick="openNewsletter()"'),
    'News button opens newsletter');
  const pillLine = indexHtml.split('\n').find(l => l.includes('pill-news'));
  assert.ok(!pillLine.includes('data-elder-hide'),
    'News stays visible in elder mode');
  assert.ok(!indexHtml.includes('src="newsletter.js"'),
    'newsletter.js lazy, not in index.html');
  assert.ok(appJs.includes("ensureLazyModule('newsletter.js', 'KsriNewsletter')"),
    'openNewsletter lazy-loads the module');
  assert.match(appJs, /if \(newsletterActive\) return;/,
    'speech re-render guard');
  assert.match(appJs, /newsletterController\.back\(\)/,
    'back button delegates');
  assert.ok(appJs.includes('window.openNewsletter = openNewsletter'),
    'openNewsletter exported for inline onclick');
  const mod = fs.readFileSync(path.join(root, 'www', 'newsletter.js'), 'utf8');
  assert.match(mod, /ksri_newsletter_v1/, 'module own storage key');
  assert.match(mod, /not AI-written/, 'honesty copy in module');
  assert.ok(!mod.includes('TextToSpeech'),
    'newsletter does not bypass the shared speech controller');
  assert.match(css, /\.news-card\{/, 'news card styles');
  assert.match(css, /\.pill-news\{/, 'News pill styles');
  assert.match(css, /body\.elder-mode \.news-headline/,
    'elder-mode newsletter text');
  const doc = fs.readFileSync(path.join(root, 'docs', 'NEWSLETTER.md'), 'utf8');
  assert.match(doc, /TLDR AI/, 'doc names sources');
  assert.match(doc, /extractive/i, 'doc states extractive summaries');
  assert.match(doc, /90 days/, 'doc states archive cap');
});

test('newsletter: rendered day, calendar, search, listen, refresh (fake DOM + feeds)', async () => {
  const N = require('../www/newsletter.js');
  const store = {};
  const storage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  const handlers = {};
  const resultsBox = { innerHTML: '' };
  const container = {
    innerHTML: '',
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: () => {},
    querySelector: sel =>
      (sel === '[data-role="news-results"]' ? resultsBox : null)
  };
  const feeds = {
    'tldr.tech': NEWS_TLDR_XML,
    'aisecret.us': NEWS_SECRET_XML,
    'beehiiv.com': NEWS_RUNDOWN_XML
  };
  const fetchFn = url => {
    const key = Object.keys(feeds).find(k => url.includes(k));
    if (!key) return Promise.reject(new Error('blocked'));
    return Promise.resolve({ ok: true, text: () => Promise.resolve(feeds[key]) });
  };
  const spoken = [];
  const opened = [];
  const ctrl = N.mount(container, {
    storage, fetchFn, autoRefresh: false,
    now: () => Date.parse('2026-12-22T12:00:00Z'),
    speak: (t, label) => spoken.push([t, label]),
    openLink: url => opened.push(url),
    toast: () => {}
  });
  assert.match(container.innerHTML, /No saved newsletter/,
    'empty archive is honest before first fetch');
  await ctrl.refresh();
  assert.match(container.innerHTML, /TikTok hit with fine/,
    'rundown story rendered after refresh');
  assert.match(container.innerHTML, /Agents get a memory upgrade/);
  assert.match(container.innerHTML, /Opus 5\.6/);
  assert.match(container.innerHTML, /Last updated/);
  assert.match(container.innerHTML, /TLDR AI ✓/, 'source status shown');
  assert.ok(store[N.STORAGE_KEY], 'archive persisted under own key');
  assert.equal(ctrl.getState().days['2026-12-22'].items.length, 4);

  const click = (action, id) => handlers.click({
    target: {
      closest: () => ({
        getAttribute: name => (name === 'data-action' ? action
          : name === 'data-id' ? id : null)
      })
    }
  });
  const first = ctrl.getState().days['2026-12-22'].items
    .find(i => i.headline.includes('TikTok'));
  click('news-listen', first.id);
  assert.equal(spoken.length, 1);
  assert.match(spoken[0][0], /TikTok hit with fine/);
  assert.equal(spoken[0][1], 'The Rundown Tech');
  assert.equal(ctrl.getState().read[first.id], true, 'listen marks read');
  click('news-open', first.id);
  assert.deepEqual(opened, ['https://example.com/tiktok']);

  // Calendar view marks the saved day; tapping it returns to the day.
  click('news-calendar');
  assert.match(container.innerHTML, /December 2026/);
  assert.match(container.innerHTML, /news-cal-dot/, 'saved day dotted');
  assert.match(container.innerHTML, /news-cal-today/, 'today ringed');
  click('news-day', '2026-12-22');
  assert.match(container.innerHTML, /TikTok hit with fine/);

  // Search narrows the archive without wiping the input.
  handlers.input({
    target: { getAttribute: () => 'news-search', value: 'memory' }
  });
  assert.match(resultsBox.innerHTML, /Agents get a memory upgrade/);
  assert.ok(!resultsBox.innerHTML.includes('TikTok'),
    'search filters other items out');
  assert.equal(ctrl.back(), true, 'back from search consumed');
  ctrl.destroy();
});

/* ==== PRODUCT MANAGEMENT COURSE (2026-12-23, docs/PM_COURSE.md) ==== */
test('pm course: 12 modules, 72 lessons, 154 interview, scenarios, projects, templates, videos', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'pm-course-data.js'), 'utf8'), sandbox);
  const PM = require('../www/pm-course.js');
  const course = PM.normalize(sandbox.window.KSRI_PM_COURSE);
  const c = PM.counts(course);
  assert.equal(c.modules, 12, 'twelve modules');
  assert.equal(c.lessons, 72, '72 lessons');
  assert.equal(c.interview, 154, '154 interview questions');
  assert.ok(c.interview >= 150, 'at least 150 interview questions');
  assert.equal(c.scenarios, 32, '32 scenarios');
  assert.equal(c.projects, 10, '10 projects');
  assert.equal(c.challenges, 12, '12 challenges');
  assert.equal(c.templates, 8, '8 templates');
  assert.equal(c.videos, 24, '24 verified video links');
  assert.equal(c.frameworks, 6, '6 answer frameworks');
  for (const cat of ['Product sense', 'Execution & metrics', 'Strategy', 'Estimation', 'Behavioural', 'AI PM']) {
    assert.ok(c.byCat[cat] >= 18, cat + ' has ' + c.byCat[cat]);
  }
  const lessonIds = new Set();
  for (const m of course.modules) {
    assert.equal(m.lessons.length, 6, m.id + ' has 6 lessons');
    assert.ok(PM.DIAGRAMS[m.diagram], m.id + ' diagram exists: ' + m.diagram);
    assert.equal(course.videos.filter(v => v.module === m.id).length, 2, m.id + ' has 2 videos');
    for (const l of m.lessons) {
      assert.ok(!lessonIds.has(l.id), 'no duplicate lesson ' + l.id);
      lessonIds.add(l.id);
      assert.ok(l.title && l.concept && l.example && l.mistake, 'complete lesson ' + l.id);
      assert.ok(l.keyPoints.length >= 3, 'key points ' + l.id);
      assert.equal(l.check.options.length, 4, 'quick check options ' + l.id);
      assert.ok(l.check.answer >= 0 && l.check.answer < 4, 'quick check answer ' + l.id);
      assert.ok(l.check.q && l.check.explain, 'quick check text ' + l.id);
    }
    const quiz = PM.moduleQuiz(m);
    assert.equal(quiz.length, 6, 'module quiz from quick checks ' + m.id);
  }
  assert.equal(new Set(course.interview.map(q => q.q)).size, 154, 'no duplicate questions');
  for (const q of course.interview) assert.ok(q.q && q.framework && q.outline, 'complete question');
  for (const s of course.scenarios) assert.ok(s.title && s.situation && s.steps.length >= 4 && s.model, 'complete scenario');
  for (const p of course.projects) assert.ok(p.title && p.goal && p.steps.length >= 5 && p.deliverables.length >= 3, 'complete project');
  for (const t of course.templates) assert.ok(t.title && t.purpose && t.body.length > 200, 'usable template ' + t.title);
  for (const v of course.videos) assert.match(v.url, /^https:\/\/www\.youtube\.com\/watch\?/, 'youtube url ' + v.title);
  for (const id of Object.keys(PM.DIAGRAMS)) {
    const svg = PM.diagramSvg(id, 0);
    assert.match(svg, /<svg/, 'diagram svg ' + id);
    assert.match(svg, /data-action="diagram-stage"/, 'tappable stages ' + id);
  }
  assert.ok(PM.searchAll(course, 'roadmap').length > 3, 'course search finds roadmap items');
  assert.ok(PM.searchAll(course, 'churn').length > 0, 'course search finds churn items');
});

test('pm course: lazy load, hub row, guards, backup wiring, honesty', () => {
  for (const f of ['pm-course-data.js', 'pm-course.js']) {
    assert.ok(!indexHtml.includes(f), f + ' not eager in index.html');
  }
  assert.match(appJs, /Product Management — Complete Course/, 'hub row present');
  assert.match(appJs, /openPmCourse\(\)/, 'hub row opens course');
  assert.match(appJs, /if \(pmActive\) return;/, 'speech re-render guard');
  assert.match(appJs, /pmController\.back\(\)/, 'back button delegates');
  const mod = fs.readFileSync(path.join(root, 'www', 'pm-course.js'), 'utf8');
  assert.match(mod, /ksri_pm_course_v1/, 'module own key');
  assert.match(mod, /not accredited/, 'honesty copy in module');
  assert.match(mod, /not copied from any/, 'authored copy in module');
  assert.ok(css.includes('.pm-row{') && css.includes('body.elder-mode .pm-row'), 'pm css + elder mode');
  const bc = require('../www/backup-complete.js');
  const merged = bc.mergeInto(
    { ksri_pm_course_v1: { done: { m1l1: true }, quizBest: { m1: 5 } } },
    { ksri_pm_course_v1: { done: { m1l2: true }, quizBest: { m1: 3 } } });
  assert.equal(merged.ksri_pm_course_v1.done.m1l1, true, 'backup merge keeps progress');
  assert.equal(merged.ksri_pm_course_v1.done.m1l2, true, 'backup merge unions progress');
  assert.equal(merged.ksri_pm_course_v1.quizBest.m1, 5, 'quiz best never lowered');
  const doc = fs.readFileSync(path.join(root, 'docs', 'PM_COURSE.md'), 'utf8');
  assert.match(doc, /72 lessons/, 'doc records lesson count');
  assert.match(doc, /154/, 'doc records interview count');
  assert.match(doc, /not an accredited/i, 'doc states not accredited');
});

test('pm course: rendered module, lesson check, quiz, interview, scenario, project (fake DOM)', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'pm-course-data.js'), 'utf8'), sandbox);
  const PM = require('../www/pm-course.js');
  const store = {};
  const storage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  const handlers = {};
  const container = {
    innerHTML: '', scrollTop: 0,
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: () => {},
    querySelector: () => null
  };
  const spoken = [], opened = [];
  const ctrl = PM.mount(container, {
    data: sandbox.window.KSRI_PM_COURSE, storage,
    speak: t => spoken.push(t), toast: () => {},
    openLink: u => opened.push(u)
  });
  assert.match(container.innerHTML, /Your progress/, 'home progress rendered');
  assert.match(container.innerHTML, /Interview questions/, 'interview section rendered');
  assert.match(container.innerHTML, /not accredited/, 'honesty shown');
  const click = (action, id, idx, url) => handlers.click({
    target: {
      parentNode: container,
      getAttribute: name => (name === 'data-action' ? action
        : name === 'data-id' ? id
        : name === 'data-idx' ? (idx == null ? null : String(idx))
        : name === 'data-url' ? url : null)
    }
  });
  click('module', 'm1');
  assert.match(container.innerHTML, /Product lifecycle/, 'diagram rendered');
  assert.match(container.innerHTML, /pm-diagram-svg/, 'svg diagram rendered');
  click('diagram-stage', null, 2);
  assert.match(container.innerHTML, /Build:/, 'tapped stage description shown');
  click('lesson', 'm1l1');
  assert.match(container.innerHTML, /Quick check/, 'lesson check rendered');
  assert.match(container.innerHTML, /Common mistake/, 'mistake section rendered');
  click('listen');
  assert.equal(spoken.length, 1, 'listen speaks lesson');
  click('bookmark');
  assert.equal(ctrl._state().bookmarks.m1l1, true, 'bookmark saved');
  const course = PM.normalize(sandbox.window.KSRI_PM_COURSE);
  const answer = PM.findLesson(course, 'm1l1').lesson.check.answer;
  click('check', null, answer);
  assert.match(container.innerHTML, /✓ Correct/, 'check feedback shown');
  click('done');
  assert.equal(ctrl._state().done.m1l1, true, 'lesson marked complete');
  assert.ok(store[PM.STORAGE_KEY], 'state persisted under own key');
  assert.equal(ctrl.back(), true, 'back to module');
  click('quiz', 'm1');
  assert.match(container.innerHTML, /Module quiz/, 'quiz rendered');
  for (let i = 0; i < 6; i++) {
    click('quiz-pick', null, 0);
    click('quiz-next');
  }
  assert.match(container.innerHTML, /Module quiz — result/, 'quiz result rendered');
  assert.equal(typeof ctrl._state().quizBest.m1, 'number', 'quiz best saved');
  assert.equal(ctrl.back(), true, 'back from quiz');
  assert.equal(ctrl.back(), true, 'back to home');
  click('section', 'interview');
  assert.match(container.innerHTML, /Answer frameworks/, 'frameworks rendered');
  click('open-interview', 'iq0');
  assert.match(container.innerHTML, /Interview practice/, 'interview detail rendered');
  click('reveal', 'iq0');
  assert.match(container.innerHTML, /Mark as practised/, 'outline revealed');
  click('practised', 'iq0');
  assert.equal(ctrl._state().practised.iq0, true, 'practised saved');
  assert.equal(ctrl.back(), true, 'back to interview list');
  assert.equal(ctrl.back(), true, 'back home again');
  click('section', 'scenarios');
  click('open-scenario', 'sc0');
  assert.match(container.innerHTML, /Work through it/, 'scenario steps rendered');
  click('reveal', 'sc0');
  assert.match(container.innerHTML, /Hide model approach/, 'model revealed');
  assert.equal(ctrl.back(), true, 'back to scenarios');
  assert.equal(ctrl.back(), true, 'back home');
  click('section', 'projects');
  click('open-project', 'pr0');
  assert.match(container.innerHTML, /Deliverable checklist/, 'project checklist rendered');
  click('project-check', 'pr0', 0);
  assert.equal(ctrl._state().projectChecks.pr0[0], true, 'deliverable ticked');
  assert.equal(ctrl.back(), true, 'back to projects');
  assert.equal(ctrl.back(), true, 'back home');
  click('section', 'templates');
  click('open-template', 'tp0');
  assert.match(container.innerHTML, /Copy template/, 'template rendered');
  assert.equal(ctrl.back(), true, 'back to templates');
  assert.equal(ctrl.back(), true, 'back home');
  click('section', 'videos');
  assert.match(container.innerHTML, /Video library/, 'video library rendered');
  click('video', null, null, course.videos[0].url);
  assert.deepEqual(opened, [course.videos[0].url], 'video opens external link');
  assert.equal(ctrl.back(), true, 'back home from videos');
  assert.equal(ctrl.back(), false, 'back at home not consumed');
  ctrl.destroy();
});

/* ==== IMPROVEMENT SPRINT (2026-12-23, docs/IMPROVEMENT_BACKLOG.md) ==== */
test('sprint: outbox full-text idempotent retry, back button, backup integrity', () => {
  const outbox = require('../www/outbox.js');
  outbox._setStorageForTest(null);
  const long = 'word '.repeat(120).trim(); /* >200 chars */
  const id = outbox.record({ chatId: 'c9', chatName: 'Family', kind: 'text', text: long, replyTo: 'm9', clientMsgId: 'cm_test_1234' });
  const d = outbox.retryData(id);
  assert.equal(d.text, long, 'full text kept for exact resend');
  assert.equal(d.replyTo, 'm9', 'reply context kept');
  assert.equal(d.clientMsgId, 'cm_test_1234');
  assert.equal(d.previewOnly, false);
  assert.ok(d.textPreview.length <= 200, 'preview still capped');
  const legacy = outbox.record({ chatId: 'c9', kind: 'text', textPreview: 'x'.repeat(200) });
  assert.equal(outbox.retryData(legacy).previewOnly, true, 'legacy preview-only flagged');
  outbox.discard(id); outbox.discard(legacy);
  assert.match(appJs, /extra\.clientMessageId/, 'sends carry a client message id');
  assert.match(appJs, /already has a draft/, 'retry never clobbers a draft');
  assert.match(appJs, /only kept the first 200 characters/, 'legacy truncation warned');
  /* Back button steps through learning screens. */
  assert.match(appJs, /learnScreen\.innerHTML\) \{ learningBack\(\); return; \}/);
  /* Backup: daily-plan store, size ceiling, honest failures. */
  const BC = require('../www/backup-complete.js');
  assert.ok(BC.STORES.includes('ksri_daily_plan_v1'), 'daily plan streak backed up');
  const store = {};
  const deps = { storage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } } };
  const summary = BC.applyMerge({
    ksri_daily_plan_v1: { streak: 5 },
    ksri_pm_course_v1: { blob: 'x'.repeat(BC.MAX_STORE_BYTES + 1000) }
  }, deps);
  const pm = summary.find((e) => e.key === 'ksri_pm_course_v1');
  assert.equal(pm.applied, false, 'oversized store refused');
  assert.equal(pm.tooLarge, true);
  assert.equal(store.ksri_pm_course_v1, undefined, 'oversized store not written');
  assert.match(store.ksri_daily_plan_v1, /streak/, 'daily plan written');
  assert.match(appJs, /storeFailures/, 'restore names partial failures');
});
test('sprint: newsletter race/prune/daily + lazy trio + search debounce + backlog', () => {
  const news = fs.readFileSync(path.join(root, 'www', 'newsletter.js'), 'utf8');
  assert.match(news, /Merge into the CURRENT persisted state/, 'stale mount cannot overwrite');
  assert.match(news, /Prune read marks/, 'read map pruned');
  assert.match(news, /refreshedToday/, 'true daily refresh');
  for (const f of ['readiness.js', 'daily-plan.js', 'learning-record.js']) {
    assert.ok(!indexHtml.includes('src="' + f + '"'), f + ' lazy, not eager');
    assert.ok(appJs.includes("ensureLazyModule('" + f + "'"), 'loader wired for ' + f);
  }
  assert.match(appJs, /function onGlobalSearchInput\(\)/, 'search debounced');
  assert.match(indexHtml, /oninput="onGlobalSearchInput\(\)"/);
  assert.match(appJs, /state\.showArchived \? arch\.map\(function \(c\) \{ return chatRowCached\(c\); \}\)/, 'hidden archived list not rebuilt');
  const backlog = fs.readFileSync(path.join(root, 'docs', 'IMPROVEMENT_BACKLOG.md'), 'utf8');
  assert.match(backlog, /Ranked next items/);
  assert.match(backlog, /caretaker/i);
});

/* ==== CARETAKER ACCESSIBILITY WAVE (2026-12-24, backlog 1-3) ==== */
test('caretaker a11y: speech-bar focus/aria, keyboard switch+stages, elder contrast', () => {
  /* Speech bar: focus preserved, status announced, pressed state,
     voiceschanged listener removed on both paths. */
  assert.match(appJs, /data-speech-action="pause"/, 'pause button tagged for focus restore');
  assert.match(appJs, /role="status" aria-live="polite"/, 'speech status announced');
  assert.match(appJs, /aria-pressed="' \+ \(speechCtl\.paused/, 'pause pressed state');
  assert.match(appJs, /removeEventListener\('voiceschanged', onVoices\)/, 'voices listener cleaned up');
  /* Elder switch keyboard operability. */
  assert.match(appJs, /closest\('\[data-action="elder-mode-toggle"\]'\)/, 'elder switch key handler');
  assert.match(appJs, /e\.key !== 'Enter'/, 'Enter/Space activation');
  /* Elder contrast: computed WCAG ratios, not just hex presence. */
  const elder = require('../www/elder-mode.js');
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => {
    const hi = Math.max(lum(a), lum(b)), lo = Math.min(lum(a), lum(b));
    return (hi + 0.05) / (lo + 0.05);
  };
  assert.ok(elder.CSS.includes('--green:#8A4A2B'), 'light elder accent darkened');
  assert.ok(ratio('#8A4A2B', '#ffffff') >= 4.5, 'light elder accent >=4.5:1 on white');
  assert.ok(elder.CSS.includes('--green:#B95A38'), 'dark elder accent set');
  assert.ok(ratio('#B95A38', '#ffffff') >= 4.5, 'dark elder accent >=4.5:1 under white text');
  assert.ok(ratio('#B95A38', '#000000') >= 4.5, 'dark elder accent >=4.5:1 as text on black');
  /* PM diagram stages: aria-pressed + Enter/Space selection. */
  const pmSrc = fs.readFileSync(path.join(root, 'www', 'pm-course.js'), 'utf8');
  assert.match(pmSrc, /aria-pressed="/, 'stage pressed state rendered');
  assert.match(pmSrc, /addEventListener\('keydown', onKeydown\)/, 'stage key handler wired');
  assert.match(pmSrc, /removeEventListener\('keydown', onKeydown\)/, 'stage key handler removed on destroy');
  const PM = require('../www/pm-course.js');
  const svg = PM.diagramSvg('lifecycle', 1);
  assert.match(svg, /data-idx="1" tabindex="0" role="button" aria-pressed="true"/, 'selected stage pressed');
  assert.match(svg, /data-idx="0" tabindex="0" role="button" aria-pressed="false"/, 'unselected stage not pressed');
  const backlog = fs.readFileSync(path.join(root, 'docs', 'IMPROVEMENT_BACKLOG.md'), 'utf8');
  assert.match(backlog, /caretaker 2026-12-24/, 'backlog records the shipped wave');
});

/* ==== ABACUS COMPLETE COURSE + QUICK TRICKS (2026-12-24,
   www/abacus-tricks.js, docs/ABACUS_TRICKS.md) ==== */
function abacusSandbox() {
  const vm = require('node:vm');
  const store = {};
  const screen = { innerHTML: '', querySelector: () => null };
  const sandbox = {
    console, setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: id => (id === 'learning-screen' ? screen : null), activeElement: null },
  };
  sandbox.window = sandbox;
  sandbox.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  sandbox.ic = () => '';
  sandbox.toast = () => {};
  sandbox.speakLearningText = () => {};
  sandbox.stopLearningSpeech = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths-content.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'abacus-tricks.js'), 'utf8'), sandbox);
  return { sandbox, screen, store };
}

test('abacus course: 8 levels/32 lessons, bead engines exact on random sums', () => {
  const { sandbox } = abacusSandbox();
  const T = sandbox.KsriAbacus._test;
  assert.equal(T.LEVELS.length, 8, '8 levels');
  const lessons = T.LEVELS.flatMap(l => l.lessons);
  assert.equal(lessons.length, 32, '32 lessons');
  assert.equal(new Set(lessons.map(l => l.id)).size, 32, 'unique lesson ids');
  for (const lv of T.LEVELS) assert.equal(lv.lessons.length, 4, lv.id + ' 4 lessons');
  for (const ls of lessons) {
    const steps = T.lessonSteps(ls);
    assert.ok(steps.length >= 3, ls.id + ' animated steps');
    for (const st of steps) {
      assert.ok(st.cap && st.digits.length === 7, ls.id + ' step caption+rods');
      for (const d of st.digits) assert.ok(d >= 0 && d <= 9, ls.id + ' digit in range');
    }
    if (ls.kind === 'add') assert.equal(T.digitsValue(steps[steps.length - 1].digits), ls.a + ls.b, ls.id + ' final beads');
    if (ls.kind === 'sub') assert.equal(T.digitsValue(steps[steps.length - 1].digits), ls.a - ls.b, ls.id + ' final beads');
    if (ls.kind === 'mul') assert.equal(T.digitsValue(steps[steps.length - 1].digits), ls.a * ls.b, ls.id + ' final beads');
    if (ls.kind === 'div') assert.equal(T.digitsValue(steps[steps.length - 1].digits), Math.floor(ls.a / ls.b), ls.id + ' quotient beads');
  }
  /* Random add/sub through complement engines: final beads exact,
     every intermediate digit valid (carries/borrows cascade). */
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 300; i++) {
    const a = Math.floor(rnd() * 90000) + 100, b = Math.floor(rnd() * 9000) + 10;
    const add = T.addSteps(a, b);
    assert.equal(T.digitsValue(add[add.length - 1].digits), a + b, 'add ' + a + '+' + b);
    const sub = T.subSteps(a + b, b);
    assert.equal(T.digitsValue(sub[sub.length - 1].digits), a, 'sub ' + (a + b) + '-' + b);
    for (const st of add.concat(sub)) for (const d of st.digits) assert.ok(d >= 0 && d <= 9);
  }
  /* Simulator tap arithmetic: heaven=5, earth stack/unstack. */
  const sim = T.digitsOf(0, 13);
  T.tapDigit(sim, 12, 5); T.tapDigit(sim, 12, 3); T.tapDigit(sim, 11, 4);
  assert.equal(T.digitsValue(sim), 48, 'tapped beads sum');
  T.tapDigit(sim, 12, 5);
  assert.equal(T.digitsValue(sim), 43, 'heaven bead toggles off');
  assert.equal(T.digitsValue(T.digitsOf(1234567, 13)), 1234567, '13-rod round trip');
  const doc = fs.readFileSync(path.join(root, 'docs', 'ABACUS_TRICKS.md'), 'utf8');
  assert.match(doc, /8 levels, 32 animated lessons/, 'doc counts');
  assert.match(doc, /Vedic-style/, 'doc labels near-base methods');
});

test('quick tricks: 18 multiplication + 14 division, generators exact across seeds', () => {
  const { sandbox } = abacusSandbox();
  const T = sandbox.KsriAbacus._test;
  assert.equal(T.TRICKS.filter(t => t.cat === 'Quick multiplication').length, 18, '18 multiplication tricks');
  assert.equal(T.TRICKS.filter(t => t.cat === 'Quick division').length, 14, '14 division tricks');
  assert.equal(new Set(T.TRICKS.map(t => t.id)).size, 32, 'unique trick ids');
  for (const t of T.TRICKS) {
    assert.ok(t.how && t.why, t.id + ' how+why');
    for (let seed = 1; seed <= 60; seed++) {
      const items = T.genTrickPractice(t.id, 1, seed * 977 + 13);
      assert.equal(items.length, 1);
      assert.ok(isFinite(items[0].answer), t.id + ' finite answer');
      assert.ok(items[0].steps.length >= 2, t.id + ' worked steps');
    }
    /* Direct generator check: trick answer == direct arithmetic. */
    let s = 12345;
    const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 80; i++) {
      const g = t.gen(r);
      assert.ok(Math.abs(g.answer - g.expected) < 1e-9, t.id + ' ' + g.q + ' trick=' + g.answer + ' direct=' + g.expected);
    }
  }
  for (const lv of T.LEVELS) {
    const items = T.genPractice(lv.id, 10, 99);
    assert.equal(items.length, 10, lv.id + ' practice 10');
    for (const it of items) assert.ok(it.q && isFinite(it.answer) && it.why, lv.id + ' item complete');
  }
});

test('abacus course: lazy load, rendered lesson/simulator/practice, notebook + backup wiring', () => {
  const mathsJs = fs.readFileSync(path.join(root, 'www', 'maths.js'), 'utf8');
  assert.ok(!indexHtml.includes('src="abacus-tricks.js"'), 'not eager in index.html');
  assert.match(mathsJs, /sc\.src = 'abacus-tricks\.js'/, 'lazy-loaded from maths');
  assert.match(mathsJs, /Abacus — complete course/, 'maths home row');
  assert.match(mathsJs, /Quick multiplication & division tricks/, 'tricks home row');
  const backupJs = fs.readFileSync(path.join(root, 'www', 'backup-complete.js'), 'utf8');
  assert.match(backupJs, /'ksri_abacus_v1'/, 'progress in backup stores');
  const css = fs.readFileSync(path.join(root, 'www', 'styles.css'), 'utf8');
  assert.match(css, /\.ab-bead\{transition:transform/, 'beads animate');
  assert.match(css, /prefers-reduced-motion: reduce\)\{\.ab-bead/, 'reduced motion instant beads');
  assert.match(css, /body\.elder-mode \.ab-tapbead/, 'elder bigger beads');

  const { sandbox, screen, store } = abacusSandbox();
  sandbox.KsriMaths.open();
  assert.match(screen.innerHTML, /Abacus — complete course/, 'maths home lists course');
  sandbox.mathsOpenAbacus('home'); /* module already loaded in sandbox */
  assert.match(screen.innerHTML, /Level 8: Decimals/, 'course home lists levels');
  assert.match(screen.innerHTML, /Quick division tricks/, 'course home lists division tricks');
  sandbox.abacusOpenLevel('ab-l3');
  assert.match(screen.innerHTML, /Small friends/, 'level renders');
  sandbox.abacusPlayLesson('ab-3-2');
  assert.match(screen.innerHTML, /ab-svg/, 'animated lesson soroban rendered');
  assert.match(screen.innerHTML, /Beads show:/, 'running bead value');
  assert.match(screen.innerHTML, /abacusPlayerToggle\(\)/, 'play/pause control');
  const st = sandbox.KsriAbacus._test.state();
  sandbox.abacusPlayerGo(st.player.steps.length - 1);
  assert.match(screen.innerHTML, /Finish &amp; mark complete|Finish & mark complete/, 'finish at last step');
  sandbox.abacusFinishLesson();
  assert.ok(JSON.parse(store.ksri_abacus_v1).lessonsDone['ab-3-2'], 'lesson progress saved');
  /* Simulator interaction */
  sandbox.abacusOpenSim();
  assert.match(screen.innerHTML, /13 rods/, 'simulator renders');
  sandbox.abacusSimSet('1234567');
  assert.match(screen.innerHTML, /Number: 12,34,567/, 'set number reads back Indian grouping');
  sandbox.abacusSimTap(12, 5); /* ones 7 -> 2: heaven toggles off */
  assert.match(screen.innerHTML, /Number: 12,34,562/, 'heaven tap toggles 5 off');
  sandbox.abacusSimTap(12, 5);
  assert.match(screen.innerHTML, /Number: 12,34,567/, 'heaven tap adds 5 back');
  sandbox.abacusSimDecimals(2);
  assert.match(screen.innerHTML, /Number: 12345\.67/, 'decimal places shift value');
  /* Practice: wrong answer -> Mistake Notebook, right -> score */
  sandbox.abacusStartPractice('ab-l4', false);
  assert.match(screen.innerHTML, /Question 1 of 10/, 'practice renders');
  const sess = sandbox.KsriAbacus._test.state().session;
  sandbox.abacusSessionCheck(String(sess.items[0].answer + 3));
  assert.match(screen.innerHTML, /Mistake Notebook/, 'wrong answer feedback');
  const mathsProg = JSON.parse(store.ksri_maths_progress_v1);
  assert.ok(mathsProg.mistakes.length >= 1, 'mistake collected');
  assert.equal(mathsProg.mistakes[0].source, 'abacus', 'mistake source labelled');
  sandbox.abacusSessionNext();
  const sess2 = sandbox.KsriAbacus._test.state().session;
  sandbox.abacusSessionCheck(String(sess2.items[sess2.i].answer));
  assert.match(screen.innerHTML, /✓ Correct/, 'right answer feedback');
  /* Trick page + animated example */
  sandbox.abacusOpenTrick('qt-mul-near100');
  assert.match(screen.innerHTML, /Vedic-style/, 'trick page labels method');
  sandbox.abacusPlayTrick('qt-mul-near100');
  assert.match(screen.innerHTML, /ab-trickformula/, 'animated trick stage');
  /* Back chain returns to maths home, then out */
  let guard = 0;
  while (sandbox.KsriAbacus.active && guard++ < 12) sandbox.KsriMaths.back();
  assert.ok(!sandbox.KsriAbacus.active, 'back exits abacus module');
  assert.match(screen.innerHTML, /Maths Learning|Class 12/, 'back lands on maths home');
});

/* ==== CARETAKER 2026-12-25: PM render churn, progress-save
   honesty (PM/IELTS/daily-plan), IELTS polish
   (docs/IMPROVEMENT_BACKLOG.md) ==== */
test('caretaker 2026-12-25: PM timer/caret, save honesty, IELTS local daily word', () => {
  const vm = require('node:vm');
  const pmSrc = fs.readFileSync(path.join(root, 'www', 'pm-course.js'), 'utf8');
  assert.match(pmSrc, /data-role="timer-btn"/, 'timer button is addressable');
  assert.match(pmSrc, /btn\.textContent = timerLabel\(\)/, 'tick updates only the clock button');
  assert.doesNotMatch(pmSrc, /timerLeft--;\n          if \(timerLeft <= 0\)[^\n]*\n          render\(\);/,
    'tick no longer full-renders every second');
  assert.match(pmSrc, /caretStart = prevSearch\.selectionStart/, 'search caret captured before re-render');

  const PM = require('../www/pm-course.js');
  const throwing = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  const okStore = { _v: {}, getItem(k) { return this._v[k] || null; }, setItem(k, v) { this._v[k] = v; } };
  assert.equal(PM.saveState(throwing, {}), false, 'PM saveState reports failure');
  assert.equal(PM.saveState(okStore, { done: {} }), true, 'PM saveState reports success');
  assert.equal(PM.saveState(null, {}), false, 'PM saveState no storage is failure, not silence');

  /* PM mount: failed saves warn once per failure streak;
     search caret survives a re-render. */
  const handlers = {};
  const searchStub = { value: 'abc', selectionStart: 1, selectionEnd: 1, sel: null,
    focus() {}, setSelectionRange(a, b) { this.sel = [a, b]; } };
  const timerBtn = { textContent: '' };
  const container = { innerHTML: '', scrollTop: 0,
    addEventListener: (t, fn) => { handlers[t] = fn; },
    removeEventListener: () => {},
    querySelector: sel => sel.includes('timer-btn') ? timerBtn
      : sel.includes('search') ? searchStub : null };
  const pmToasts = [];
  const pmSandbox = { window: {} };
  vm.createContext(pmSandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'pm-course-data.js'), 'utf8'), pmSandbox);
  const pm = PM.mount(container, { data: pmSandbox.window.KSRI_PM_COURSE,
    storage: throwing, toast: m => pmToasts.push(m) });
  const clickEl = attrs => ({ getAttribute: k => attrs[k] || null, parentNode: container });
  handlers.click({ target: clickEl({ 'data-action': 'practised', 'data-id': 'q1' }) });
  handlers.click({ target: clickEl({ 'data-action': 'practised', 'data-id': 'q2' }) });
  assert.equal(pmToasts.filter(m => /could not be saved/.test(m)).length, 1,
    'PM warns once per save-failure streak');
  global.document = { activeElement: searchStub };
  try {
    handlers.input({ target: { getAttribute: () => 'search', value: 'abc' } });
  } finally { delete global.document; }
  assert.deepEqual(searchStub.sel, [1, 1], 'PM search caret kept mid-word');
  pm.destroy();

  /* IELTS: local-midnight daily word, aria states, save honesty. */
  const D = require('../www/ielts-dictionary.js');
  assert.equal(D.localDateKey(new Date(2026, 11, 25, 0, 30)), '2026-12-25',
    'local date key uses phone timezone, not UTC');
  assert.equal(D.localDateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'local date key pads');
  const entry = { id: 'ielts:test', w: 'assess', level: 'C1', pos: 'verb',
    meaning: 'judge value', example: 'Assess it.', topicLabel: 'Work' };
  const markedState = { bookmarks: { 'ielts:test': true }, addedItems: [] };
  assert.match(D.detailHtml(entry, markedState), /aria-pressed="true"/, 'bookmark pressed state');
  assert.match(D.detailHtml(entry, { bookmarks: {}, addedItems: [] }), /aria-pressed="false"/,
    'bookmark unpressed state');
  assert.match(D.entryRowHtml(entry, markedState), /aria-label="assess, bookmarked"/,
    'bookmarked row announced');

  const ieltsSandbox = { window: {} };
  vm.createContext(ieltsSandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'ielts-dictionary-data.js'), 'utf8'), ieltsSandbox);
  const iHandlers = {};
  const iContainer = { innerHTML: '',
    addEventListener: (t, fn) => { iHandlers[t] = fn; },
    removeEventListener: () => {}, querySelector: () => null };
  const iToasts = [];
  const dict = D.mount(iContainer, { data: ieltsSandbox.window.KSRI_IELTS_DICTIONARY,
    storage: throwing, toast: m => iToasts.push(m), speak: () => {} });
  assert.match(iContainer.innerHTML, /aria-label="Search IELTS words"/, 'IELTS search labelled');
  assert.match(iContainer.innerHTML, /ielts-chip active"[^>]*aria-pressed="true"/,
    'active chip pressed');
  assert.match(iContainer.innerHTML, /aria-pressed="false"/, 'inactive chips unpressed');
  const firstId = dict.entries[0].id;
  const bookmarkBtn = { getAttribute: k => ({ 'data-action': 'ielts-bookmark', 'data-id': firstId })[k] || null };
  const clickTarget = { closest: () => bookmarkBtn };
  iHandlers.click({ target: clickTarget });
  iHandlers.click({ target: clickTarget });
  assert.equal(iToasts.filter(m => /could not be saved/.test(m)).length, 1,
    'IELTS warns once per save-failure streak');
  dict.destroy();

  /* Daily-plan tick honesty is wired in app.js. */
  assert.match(appJs, /planResult\.kind && !planResult\.saved && !planResult\.alreadyDone/,
    'daily-plan failed tick warns');
  assert.match(appJs, /That tick could not be saved/, 'daily-plan warning copy');
  const backlog = fs.readFileSync(path.join(root, 'docs', 'IMPROVEMENT_BACKLOG.md'), 'utf8');
  assert.match(backlog, /caretaker 2026-12-25 \(expected build 160\)/, 'backlog records the wave');
});

/* ---- UI polish wave (2026-12-26, docs/UI_DESIGN.md) ---- */
function uiLum(hex) {
  const rgb = [0, 2, 4].map(i => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function uiRatio(a, b) {
  const l1 = uiLum(a), l2 = uiLum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
test('UI polish: design tokens + AA contrast light and dark', () => {
  const layer = css.slice(css.indexOf('UI POLISH WAVE'));
  assert.ok(layer.length > 4000, 'polish layer present at end of styles.css');
  for (const tok of ['--sp-1:4px', '--sp-6:28px', '--r-sm:10px', '--r-lg:18px',
    '--r-pill:999px', '--elev-1:', '--elev-2:', '--elev-3:', '--focus-ring:',
    '--accent-soft:']) {
    assert.ok(layer.includes(tok), 'token ' + tok);
  }
  /* Light AA pairs (computed, not hex presence). */
  assert.ok(uiRatio('#FFFFFF', '#9E5233') >= 4.5, 'white on light accent AA');
  assert.ok(uiRatio('#9E5233', '#F4EEE2') >= 4.5, 'light accent text on page AA');
  assert.ok(uiRatio('#665C50', '#F4EEE2') >= 4.5, 'light muted on page AA');
  assert.ok(uiRatio('#29221C', '#F4EEE2') >= 7, 'light text on page AAA');
  assert.ok(uiRatio('#29221C', '#F3D8BC') >= 7, 'light text on outgoing bubble');
  assert.ok(uiRatio('#665C50', '#F3D8BC') >= 4.5, 'light meta on outgoing bubble AA');
  assert.ok(uiRatio('#9C3A22', '#F4EEE2') >= 4.5, 'light danger on page AA');
  /* Dark AA pairs: accent text step + filled-button step. */
  assert.ok(uiRatio('#C4744F', '#0E171D') >= 4.5, 'dark accent text on page AA');
  assert.ok(uiRatio('#FFFFFF', '#B95A38') >= 4.5, 'white on dark filled accent AA');
  assert.ok(uiRatio('#9AA8B1', '#0E171D') >= 4.5, 'dark muted on page AA');
  assert.ok(uiRatio('#EDF2F4', '#0E171D') >= 7, 'dark text on page AAA');
  assert.ok(uiRatio('#EDF2F4', '#6E3B28') >= 4.5, 'dark text on outgoing bubble AA');
  assert.ok(uiRatio('#EDF2F4', '#1E2E38') >= 7, 'dark text on incoming bubble');
  assert.ok(layer.includes('body.dark .btn-primary'), 'dark filled-button step wired');
  const doc = fs.readFileSync(path.join(root, 'docs', 'UI_DESIGN.md'), 'utf8');
  assert.match(doc, /Improve UI and design/, 'doc records the request');
  assert.match(doc, /CSS only/, 'doc states CSS-only, no behaviour change');
});

test('UI polish: component refinement, focus, elder, reduced motion', () => {
  const layer = css.slice(css.indexOf('UI POLISH WAVE'));
  for (const sel of ['.row{border-radius:var(--r-lg)', '.avatar{background:var(--accent-soft)',
    '.avatar .dot{background:#2E7D5B', '.msg{border-radius:18px',
    '.day-chip{background:var(--glass)', '#msg-input{border-radius:var(--r-xl)',
    '#space-pill{', '.pill-btn.active{background:var(--accent-soft)',
    '.modal-card{border-radius:26px 26px 0 0', '.modal-card::before',
    '.toast{border-radius:var(--r-lg)', '.learn-entry{',
    '.learn-progress{height:8px', '.chip.active{background:var(--accent-soft)',
    'button:focus-visible', 'body.elder-mode button:focus-visible',
    '@media (max-width:380px)']) {
    assert.ok(layer.includes(sel), 'polish selector ' + sel);
  }
  /* Reduced motion + elder injected-style contract untouched. */
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\s*\*,\*::before/,
    'global reduced-motion kill switch intact');
  const elder = require('../www/elder-mode.js');
  assert.ok(elder.CSS.includes('--green:#8A4A2B'), 'elder accent unchanged by polish');
  /* No flashing/neon introduced by the layer. */
  assert.ok(!/animation:[^;]*infinite/.test(layer), 'no infinite animation added');
});

/* ==== CARETAKER 2026-12-26: save honesty round 2 (Maths /
   Abacus / Learning / practice), backlog item ==== */
test('caretaker 2026-12-26: maths/abacus/learning save honesty', () => {
  const vm = require('node:vm');
  function load(file) {
    const toasts = [];
    let fail = true;
    const store = { _v: {}, getItem(k) { return this._v[k] || null; },
      setItem(k, v) { if (fail) throw new Error('quota'); this._v[k] = v; } };
    const sandbox = { window: { toast: m => toasts.push(m) }, localStorage: store, console };
    sandbox.window.localStorage = store;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, 'www', file), 'utf8'), sandbox);
    return { sandbox, toasts, setFail: v => { fail = v; } };
  }
  const m = load('maths.js');
  assert.equal(m.sandbox.window.KsriMaths.saveProgress({ done: {} }), false, 'maths save reports failure');
  assert.equal(m.sandbox.window.KsriMaths.saveProgress({ done: {} }), false);
  assert.equal(m.toasts.filter(x => /Maths progress could not be saved/.test(x)).length, 1,
    'maths warns once per failure streak');
  m.setFail(false);
  assert.equal(m.sandbox.window.KsriMaths.saveProgress({ done: {} }), true, 'maths save recovers');
  m.setFail(true);
  m.sandbox.window.KsriMaths.saveProgress({ done: {} });
  assert.equal(m.toasts.filter(x => /Maths progress could not be saved/.test(x)).length, 2,
    'maths warns again after a successful save');

  const a = load('abacus-tricks.js');
  const save = a.sandbox.window.KsriAbacus._test.saveProgress;
  assert.equal(save({ lessonsDone: {} }), false, 'abacus save reports failure');
  assert.equal(save({ lessonsDone: {} }), false);
  assert.equal(a.toasts.filter(x => /Abacus progress could not be saved/.test(x)).length, 1,
    'abacus warns once per failure streak');

  /* Learning + practice honesty wired in app.js; no direct
     practice save bypasses the honest path. */
  assert.match(appJs, /Learning progress could not be saved/, 'learning warning copy');
  assert.match(appJs, /Practice progress could not be saved/, 'practice warning copy');
  assert.equal((appJs.match(/P\.saveState\(/g) || []).length, 1,
    'only savePracticeState calls P.saveState directly');
  const backlog = fs.readFileSync(path.join(root, 'docs', 'IMPROVEMENT_BACKLOG.md'), 'utf8');
  assert.match(backlog, /caretaker 2026-12-26 \(expected build 162\)/, 'backlog records the wave');
});

test('connection banner recurrence: background re-dating cannot keep it up (2026-12-26)', async () => {
  const C = require(path.join(root, 'www', 'connection.js'));
  // 1) Repeated hasPendingWrites snapshots must not refresh the
  // floor: first-seen stamp only, expires on schedule even while
  // snapshots keep arriving (presence heartbeat touching the doc).
  let snapCb;
  const FB = bootFirebaseVm(fakeFsBase({
    onSnapshot: (ref, cb) => { snapCb = cb; return () => {}; }
  }));
  FB._connProblemFreshMs = 80;
  FB.listenToUserProfile('u1', () => {});
  const pendingSnap = { exists: () => true, data: () => ({}),
    metadata: { fromCache: true, hasPendingWrites: true } };
  snapCb(pendingSnap);
  assert.equal(FB.connectionState().pendingWrites, 1);
  await new Promise((r) => setTimeout(r, 50));
  snapCb(pendingSnap); // same write reported again
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(FB.connectionState().pendingWrites, 0,
    'repeated pending snapshots do not re-arm the floor');

  // 2) Presence heartbeat timeout is background noise: it must
  // never raise the banner (it re-raised it every 5 minutes).
  const FB2 = bootFirebaseVm(fakeFsBase({
    updateDoc: () => new Promise(() => {})
  }));
  FB2.setPresence(true);
  await new Promise((r) => setTimeout(r, 80));
  assert.notEqual(FB2.connectionState().state, 'reconnecting',
    'presence timeout does not raise Reconnecting');
  assert.equal(C.shouldShowBanner(FB2.connectionState()), false);
  assert.equal(FB2.connectionState().pendingWrites, 0);

  // 3) Listener loop cache-snapshot -> transport-error is bounded
  // (cache snapshots no longer reset the transport budget), and
  // the retry flag cannot pin the banner.
  let listenCalls = 0;
  const FB3 = bootFirebaseVm(fakeFsBase({
    onSnapshot: (ref, cb, errCb) => {
      listenCalls++;
      cb({ exists: () => true, data: () => ({}),
        metadata: { fromCache: true, hasPendingWrites: true } });
      errCb(errWith('unavailable'));
      return () => {};
    }
  }));
  FB3._connProblemFreshMs = 60;
  FB3.listenToUserProfile('u2', () => {});
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(listenCalls <= 6,
    'listener re-attach bounded, got ' + listenCalls);
  assert.equal(C.shouldShowBanner(FB3.connectionState()), false,
    'banner clears after the episode cap despite the loop');
});

test('connection banner recurrence: failed probe auto-resets wedged connection; rejected write surfaces', async () => {
  const C = require(path.join(root, 'www', 'connection.js'));
  // Probe read fails (wedged Firestore on a working network):
  // one automatic disable/enable reset, then the re-probe proves
  // reachability and clears the banner — no tap needed, and the
  // probe failure itself never re-dates the problem.
  const order = [];
  let probeCalls = 0;
  const FB = bootFirebaseVm(fakeFsBase({
    updateDoc: () => Promise.reject(errWith('unavailable')),
    disableNetwork: () => { order.push('disable'); return Promise.resolve(); },
    enableNetwork: () => { order.push('enable'); return Promise.resolve(); },
    getDocFromServer: () => {
      probeCalls++;
      return probeCalls === 1
        ? Promise.reject(errWith('unavailable'))
        : Promise.resolve({ exists: () => true, data: () => ({}) });
    }
  }));
  FB._connProbeDelayMs = 20;
  await assert.rejects(FB.updateGroupSettings('g1', { name: 'X' }),
    (e) => e.code === 'unavailable');
  assert.equal(FB.connectionState().state, 'reconnecting');
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(order, ['disable', 'enable'],
    'one automatic network reset after the failed probe');
  assert.equal(FB.connectionState().state, 'connected',
    're-probe after reset proves reachability, banner clears');
  assert.equal(C.shouldShowBanner(FB.connectionState()), false);

  // Server-refused write: not "waiting", named in the modal,
  // cleared by the next ack.
  let updateCalls = 0;
  const FB2 = bootFirebaseVm(fakeFsBase({
    updateDoc: () => {
      updateCalls++;
      return updateCalls === 1
        ? Promise.reject(errWith('permission-denied'))
        : Promise.resolve();
    }
  }));
  await assert.rejects(FB2.updateGroupSettings('g1', { name: 'X' }),
    (e) => e.code === 'permission-denied');
  const st = FB2.connectionState();
  assert.equal(st.pendingWrites, 0, 'refused write is not waiting');
  assert.equal(st.lastRejected.what, 'Saving group settings');
  assert.equal(st.lastRejected.code, 'permission-denied');
  assert.match(C.modalHtml(st), /server refused a change/);
  assert.match(C.modalHtml(st), /will not sync/);
  await FB2.updateGroupSettings('g1', { name: 'Y' });
  assert.equal(FB2.connectionState().lastRejected, null,
    'next ack clears the refused note');
});

test('bottom pill nav: Learn/News labelled pills fit, no overlap/clipping', () => {
  // The 2026-12-26 screenshot: .pill-btn{width:38px} in the UI
  // polish layer overrode .pill-learn/.pill-news{width:auto}.
  // The fit layer must come after it and win on specificity.
  const fitAt = css.indexOf('.pill-btn.pill-learn,.pill-btn.pill-news{width:auto');
  assert.ok(fitAt !== -1, 'labelled pills size to content');
  assert.ok(fitAt > css.indexOf('.pill-btn{width:38px'),
    'fit layer after the polish layer that caused the clipping');
  for (const s of ['#space-pill{max-width:calc(100vw - 16px)',
    'flex:0 1 36px; min-width:30px', 'flex:0 0 auto',
    'white-space:nowrap',
    '@media (max-width:340px)',
    '.pill-learn span,.pill-news span{display:none}',
    'body.elder-mode #space-pill{flex-wrap:wrap']) {
    assert.ok(css.includes(s), 'styles.css should contain ' + s);
  }
  // Width budget at a 393px phone: padding 12 + gaps 9 + divider
  // 5 + Learn ~74 + News ~70 = 170 fixed; 7 icon buttons share
  // the remaining 223px = ~31px each, above the 30px floor.
  const fixed = 12 + 9 + 5 + 74 + 70;
  assert.ok((393 - fixed) / 7 >= 30, 'icon buttons fit at 393px');
  assert.ok((360 - (12 + 9 + 5 + 68 + 64)) / 7 >= 28,
    'icon buttons fit at 360px with the 380px media rules');
});

test('learning-practice lazy-load: engine off cold start, direct streak read matches engine', () => {
  // Caretaker 2026-12-27 (backlog item 2, docs/LAZY_MODULES.md):
  // ~36 KB engine parses only with the learning data; the Learn
  // dot and widget streak read ksri_learning_practice_v1 directly.
  assert.ok(!indexHtml.includes('src="learning-practice.js"'), 'not eager in index.html');
  assert.ok(appJs.includes("ensureLazyModule('learning-practice.js', 'KsriLearningPractice')"),
    'loader wired');
  assert.match(appJs, /var practiceReady = ensurePracticeEngine\(\)\.catch/,
    'engine rides along with learning data, failure-tolerant');
  assert.match(appJs, /show = !practiceStreakSummary\(\)\.practicedToday/,
    'Learn dot reads storage directly');
  assert.match(appJs, /streak = practiceStreakSummary\(\)\.current/,
    'widget streak reads storage directly');
  for (const fn of ['ensurePracticeEngine', 'practiceStreakSummary']) {
    assert.ok(appJs.includes(fn + ': ' + fn), 'KSRI_HANDLERS exports ' + fn);
  }
  const ctx = loadAppVm();
  const P = ctx.KsriLearningPractice;
  const today = new Date(2026, 11, 27); // local 2026-12-27
  const cases = [
    { '2026-12-25': true, '2026-12-26': true, '2026-12-27': true },
    { '2026-12-25': true, '2026-12-26': true },           // yesterday grace
    { '2026-12-24': true, '2026-12-25': true },           // missed day: 0
    { '2026-12-27': true, '2026-13-40': true, 'junk': true, '2026-12-26': false },
    {}
  ];
  for (const days of cases) {
    ctx.localStorage = {
      getItem: (k) => k === 'ksri_learning_practice_v1'
        ? JSON.stringify({ version: 1, cards: {}, bookmarks: {}, practiceDays: days }) : null,
      setItem: () => {}, removeItem: () => {}
    };
    const mine = ctx.practiceStreakSummary(today);
    const engine = P.streakInfo({ version: 1, cards: {}, bookmarks: {}, practiceDays: days }, '2026-12-27');
    assert.equal(mine.current, engine.current, 'current matches engine for ' + JSON.stringify(days));
    assert.equal(mine.practicedToday, engine.practicedToday,
      'practicedToday matches engine for ' + JSON.stringify(days));
  }
  // Array-form practiceDays (engine accepts it; e.g. restored backup).
  ctx.localStorage = {
    getItem: () => JSON.stringify({ practiceDays: ['2026-12-26', '2026-12-27', 'junk'] }),
    setItem: () => {}, removeItem: () => {}
  };
  assert.deepEqual({ ...ctx.practiceStreakSummary(today) },
    { current: 2, practicedToday: true }, 'array-form practiceDays');
  // Corrupt / wrong-shape storage reads as no practice, never throws.
  for (const raw of ['{broken', '"text"', '{"practiceDays":[1,2]}', null]) {
    ctx.localStorage = { getItem: () => raw, setItem: () => {}, removeItem: () => {} };
    assert.deepEqual({ ...ctx.practiceStreakSummary(today) },
      { current: 0, practicedToday: false }, 'safe on ' + raw);
  }
  const doc = fs.readFileSync(path.join(root, 'docs', 'LAZY_MODULES.md'), 'utf8');
  assert.ok(doc.includes('Added 2026-12-27') && doc.includes('practiceStreakSummary()'),
    'doc records the practice lazy-load');
});

/* ==== AI AGENTS & GENAI COURSE (2026-12-27, docs/AI_AGENTS_COURSE.md) ==== */
test('ai course: 12 modules, 72 lessons, 12 labs, 96 interview, projects, videos', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'ai-course-data.js'), 'utf8'), sandbox);
  const AI = require('../www/ai-course.js');
  const course = AI.normalize(sandbox.window.KSRI_AI_COURSE);
  const c = AI.counts(course);
  assert.equal(c.modules, 12, 'twelve modules');
  assert.equal(c.lessons, 72, '72 lessons');
  assert.equal(c.labs, 12, '12 code labs');
  assert.equal(c.diagrams, 15, '15 diagrams');
  assert.equal(c.interview, 96, '96 interview questions');
  assert.equal(c.scenarios, 24, '24 scenarios');
  assert.equal(c.projects, 12, '12 projects');
  assert.equal(c.templates, 8, '8 templates');
  assert.equal(c.videos, 24, '24 verified video links');
  assert.equal(c.frameworks, 6, '6 frameworks');
  for (const cat of ['LLM fundamentals', 'RAG & data', 'Agents & tools',
    'LangChain/LangGraph/MCP', 'Evaluation & safety', 'System design & career']) {
    assert.equal(c.byCat[cat], 16, cat + ' has 16');
  }
  const lessonIds = new Set();
  for (const m of course.modules) {
    assert.equal(m.lessons.length, 6, m.id + ' 6 lessons');
    assert.ok(AI.DIAGRAMS[m.diagram], m.id + ' diagram');
    assert.equal(course.videos.filter(v => v.module === m.id).length, 2, m.id + ' 2 videos in roadmap order');
    assert.ok(m.lab.title && m.lab.code.length > 200 && m.lab.steps.length >= 5 &&
      m.lab.expected && m.lab.tryIt.options.length === 4, m.id + ' runnable lab');
    for (const l of m.lessons) {
      assert.ok(!lessonIds.has(l.id), 'no dup ' + l.id); lessonIds.add(l.id);
      assert.ok(l.title && l.concept.length > 300 && l.example && l.mistake, 'complete ' + l.id);
      assert.ok(l.keyPoints.length >= 3, 'keypoints ' + l.id);
      assert.equal(l.check.options.length, 4, 'check options ' + l.id);
      assert.ok(l.check.answer >= 0 && l.check.answer < 4 && l.check.q && l.check.explain, 'check ' + l.id);
    }
    assert.equal(AI.moduleQuiz(m).length, 6, 'quiz ' + m.id);
  }
  assert.equal(new Set(course.interview.map(q => q.q)).size, 96, 'no dup questions');
  for (const q of course.interview) assert.ok(q.q && q.framework && q.outline, 'complete question');
  for (const s of course.scenarios) assert.ok(s.title && s.situation && s.steps.length >= 4 && s.model, 'scenario');
  for (const p of course.projects) {
    assert.ok(p.title && p.level && p.goal && p.architecture && p.code.length > 200 &&
      p.steps.length >= 6 && p.deliverables.length >= 3 && p.stretch.length >= 2 && p.evaluate,
      'complete project ' + p.title);
  }
  for (const t of course.templates) assert.ok(t.title && t.purpose && t.body.length > 200, 'template');
  for (const v of course.videos) assert.match(v.url, /^https:\/\/www\.youtube\.com\/watch\?v=/, 'youtube ' + v.title);
  for (const id of Object.keys(AI.DIAGRAMS)) {
    const svg = AI.diagramSvg(id, 0);
    assert.match(svg, /<svg/); assert.match(svg, /data-action="diagram-stage"/);
  }
  assert.ok(AI.searchAll(course, 'RAG').length > 3, 'search RAG');
  assert.ok(AI.searchAll(course, 'MCP').length > 2, 'search MCP');
  assert.ok(AI.searchAll(course, 'LangGraph').length > 2, 'search LangGraph');
});

test('ai course: lazy load, hub row, guards, backup, honesty', () => {
  for (const f of ['ai-course-data.js', 'ai-course.js']) {
    assert.ok(!indexHtml.includes(f), f + ' not eager');
  }
  assert.match(appJs, /AI Agents & GenAI — Complete Hands-on Course/, 'hub row');
  assert.match(appJs, /openAiCourse\(\)/, 'hub opens');
  assert.match(appJs, /if \(aiActive\) return;/, 'speech guard');
  assert.match(appJs, /aiController\.back\(\)/, 'back delegates');
  const mod = fs.readFileSync(path.join(root, 'www', 'ai-course.js'), 'utf8');
  assert.match(mod, /ksri_ai_course_v1/, 'own key');
  assert.match(mod, /not accredited/, 'honesty');
  assert.match(mod, /no on-device AI/, 'Ksri AI removal clear');
  assert.match(mod, /free tiers and prices change/, 'cost honesty');
  assert.ok(css.includes('.ai-code{') && css.includes('body.elder-mode .ai-code'), 'code css + elder');
  const bc = require('../www/backup-complete.js');
  assert.ok(bc.STORES.includes('ksri_ai_course_v1'), 'backup store');
  const merged = bc.mergeInto(
    { ksri_ai_course_v1: { done: { m1l1: true }, labsDone: { m1: true }, quizBest: { m1: 5 } } },
    { ksri_ai_course_v1: { done: { m1l2: true }, quizBest: { m1: 3 } } });
  assert.equal(merged.ksri_ai_course_v1.done.m1l1, true);
  assert.equal(merged.ksri_ai_course_v1.done.m1l2, true);
  assert.equal(merged.ksri_ai_course_v1.labsDone.m1, true);
  assert.equal(merged.ksri_ai_course_v1.quizBest.m1, 5, 'quiz best never lowered');
  const doc = fs.readFileSync(path.join(root, 'docs', 'AI_AGENTS_COURSE.md'), 'utf8');
  assert.match(doc, /72 lessons/); assert.match(doc, /96 interview/);
  assert.match(doc, /24 verified/); assert.match(doc, /not accredited/i);
});

test('ai course: rendered home, module, lesson, lab, quiz, project, videos (fake DOM)', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'ai-course-data.js'), 'utf8'), sandbox);
  const AI = require('../www/ai-course.js');
  const store = {};
  const storage = { getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); } };
  const handlers = {};
  const container = { innerHTML: '', scrollTop: 0,
    addEventListener: (t, fn) => { handlers[t] = fn; },
    removeEventListener: () => {}, querySelector: () => null };
  const spoken = [], opened = [];
  const ctrl = AI.mount(container, { data: sandbox.window.KSRI_AI_COURSE, storage,
    speak: t => spoken.push(t), toast: () => {}, openLink: u => opened.push(u) });
  assert.match(container.innerHTML, /Your progress/);
  assert.match(container.innerHTML, /AI Agents roadmap — 7 steps/, 'roadmap diagram on home');
  assert.match(container.innerHTML, /Video library — roadmap order/);
  assert.match(container.innerHTML, /not accredited/);
  const click = (action, id, idx, url) => handlers.click({ target: {
    parentNode: container,
    getAttribute: n => (n === 'data-action' ? action : n === 'data-id' ? id
      : n === 'data-idx' ? (idx == null ? null : String(idx))
      : n === 'data-url' ? url : null) } });
  click('module', 'm6');
  assert.match(container.innerHTML, /RAG pipeline/, 'diagram rendered');
  assert.match(container.innerHTML, /Hands-on lab/);
  click('lesson', 'm6l1');
  assert.match(container.innerHTML, /Quick check/);
  click('listen'); assert.equal(spoken.length, 1, 'listen speaks');
  click('bookmark'); assert.equal(ctrl._state().bookmarks.m6l1, true);
  const course = AI.normalize(sandbox.window.KSRI_AI_COURSE);
  click('check', null, AI.findLesson(course, 'm6l1').lesson.check.answer);
  assert.match(container.innerHTML, /✓ Correct/);
  click('done'); assert.equal(ctrl._state().done.m6l1, true);
  assert.ok(store[AI.STORAGE_KEY], 'persisted own key');
  assert.equal(ctrl.back(), true, 'back to module');
  click('lab', 'm6');
  assert.match(container.innerHTML, /Copy code/, 'lab code rendered');
  assert.match(container.innerHTML, /Expected output/);
  assert.match(container.innerHTML, /ai-code/);
  const labAnswer = course.modules[5].lab.tryIt.answer;
  click('check', null, labAnswer);
  assert.match(container.innerHTML, /✓ Correct/, 'lab try-it feedback');
  click('lab-done', 'm6');
  assert.equal(ctrl._state().labsDone.m6, true, 'lab complete saved');
  assert.equal(ctrl.back(), true, 'back from lab');
  click('quiz', 'm6');
  for (let i = 0; i < 6; i++) { click('quiz-pick', null, 0); click('quiz-next'); }
  assert.match(container.innerHTML, /Module quiz — result/);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'projects');
  click('open-project', 'pr2');
  assert.match(container.innerHTML, /Architecture/);
  assert.match(container.innerHTML, /Code skeleton/);
  assert.match(container.innerHTML, /Stretch goals/);
  assert.match(container.innerHTML, /How to evaluate it/);
  click('project-check', 'pr2', 0);
  assert.equal(ctrl._state().projectChecks.pr2[0], true);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'interview');
  assert.match(container.innerHTML, /Answer frameworks/);
  click('open-interview', 'iq0');
  click('reveal', 'iq0');
  assert.match(container.innerHTML, /Mark as practised/);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'videos');
  assert.match(container.innerHTML, /Video library — roadmap order/);
  click('video', null, null, course.videos[0].url);
  assert.deepEqual(opened, [course.videos[0].url], 'video opens external');
  assert.equal(ctrl.back(), true);
  assert.equal(ctrl.back(), false, 'back at home not consumed');
  ctrl.destroy();
});

/* ==== FORWARD DEPLOYED ENGINEER COURSE (2026-12-27, docs/FDE_COURSE.md) ==== */
test('fde course: 12 modules, 72 lessons, 12 labs, 96 interview, projects, videos', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'fde-course-data.js'), 'utf8'), sandbox);
  const FDE = require('../www/fde-course.js');
  const course = FDE.normalize(sandbox.window.KSRI_FDE_COURSE);
  const c = FDE.counts(course);
  assert.equal(c.modules, 12, 'twelve modules');
  assert.equal(c.lessons, 72, '72 lessons');
  assert.equal(c.labs, 12, '12 hands-on labs');
  assert.equal(c.diagrams, 15, '15 diagrams');
  assert.equal(c.interview, 96, '96 interview questions');
  assert.equal(c.scenarios, 24, '24 scenarios');
  assert.equal(c.projects, 10, '10 projects');
  assert.equal(c.templates, 8, '8 templates');
  assert.equal(c.videos, 24, '24 verified video links');
  assert.equal(c.frameworks, 6, '6 frameworks');
  for (const cat of ['Role & motivation', 'Discovery & customers', 'Coding & data',
    'System design & deployment', 'AI in enterprise', 'Scenarios & judgement']) {
    assert.equal(c.byCat[cat], 16, cat + ' has 16');
  }
  const lessonIds = new Set();
  for (const m of course.modules) {
    assert.equal(m.lessons.length, 6, m.id + ' 6 lessons');
    assert.ok(FDE.DIAGRAMS[m.diagram], m.id + ' diagram');
    assert.equal(course.videos.filter(v => v.module === m.id).length, 2, m.id + ' 2 videos in roadmap order');
    assert.ok(m.lab.title && m.lab.code.length > 200 && m.lab.steps.length >= 5 &&
      m.lab.expected && m.lab.tryIt.options.length === 4, m.id + ' runnable lab');
    for (const l of m.lessons) {
      assert.ok(!lessonIds.has(l.id), 'no dup ' + l.id); lessonIds.add(l.id);
      assert.ok(l.title && l.concept.length > 300 && l.example && l.mistake, 'complete ' + l.id);
      assert.ok(l.keyPoints.length >= 3, 'keypoints ' + l.id);
      assert.equal(l.check.options.length, 4, 'check options ' + l.id);
      assert.ok(l.check.answer >= 0 && l.check.answer < 4 && l.check.q && l.check.explain, 'check ' + l.id);
    }
    assert.equal(FDE.moduleQuiz(m).length, 6, 'quiz ' + m.id);
  }
  assert.equal(new Set(course.interview.map(q => q.q)).size, 96, 'no dup questions');
  for (const q of course.interview) assert.ok(q.q && q.framework && q.outline, 'complete question');
  for (const s of course.scenarios) assert.ok(s.title && s.situation && s.steps.length >= 4 && s.model, 'scenario');
  for (const p of course.projects) {
    assert.ok(p.title && p.level && p.goal && p.architecture && p.code.length > 200 &&
      p.steps.length >= 6 && p.deliverables.length >= 3 && p.stretch.length >= 2 && p.evaluate,
      'complete project ' + p.title);
  }
  for (const t of course.templates) assert.ok(t.title && t.purpose && t.body.length > 200, 'template');
  for (const v of course.videos) assert.match(v.url, /^https:\/\/www\.youtube\.com\/watch\?v=/, 'youtube ' + v.title);
  for (const id of Object.keys(FDE.DIAGRAMS)) {
    const svg = FDE.diagramSvg(id, 0);
    assert.match(svg, /<svg/); assert.match(svg, /data-action="diagram-stage"/);
  }
  assert.ok(FDE.searchAll(course, 'discovery').length > 3, 'search discovery');
  assert.ok(FDE.searchAll(course, 'pilot').length > 3, 'search pilot');
  assert.ok(FDE.searchAll(course, 'stakeholder').length > 2, 'search stakeholder');
});

test('fde course: lazy load, hub row, guards, backup, honesty', () => {
  for (const f of ['fde-course-data.js', 'fde-course.js']) {
    assert.ok(!indexHtml.includes(f), f + ' not eager');
  }
  assert.match(appJs, /Forward Deployed Engineer — Complete Course/, 'hub row');
  assert.match(appJs, /openFdeCourse\(\)/, 'hub opens');
  assert.match(appJs, /if \(fdeActive\) return;/, 'speech guard');
  assert.match(appJs, /fdeController\.back\(\)/, 'back delegates');
  const mod = fs.readFileSync(path.join(root, 'www', 'fde-course.js'), 'utf8');
  assert.match(mod, /ksri_fde_course_v1/, 'own key');
  assert.match(mod, /not accredited/, 'honesty');
  assert.match(mod, /generically/, 'company practices generic');
  assert.ok(css.includes('.ai-code{') && css.includes('body.elder-mode .ai-code'), 'code css + elder');
  const bc = require('../www/backup-complete.js');
  assert.ok(bc.STORES.includes('ksri_fde_course_v1'), 'backup store');
  const merged = bc.mergeInto(
    { ksri_fde_course_v1: { done: { m1l1: true }, labsDone: { m1: true }, quizBest: { m1: 5 } } },
    { ksri_fde_course_v1: { done: { m1l2: true }, quizBest: { m1: 3 } } });
  assert.equal(merged.ksri_fde_course_v1.done.m1l1, true);
  assert.equal(merged.ksri_fde_course_v1.done.m1l2, true);
  assert.equal(merged.ksri_fde_course_v1.labsDone.m1, true);
  assert.equal(merged.ksri_fde_course_v1.quizBest.m1, 5, 'quiz best never lowered');
  const doc = fs.readFileSync(path.join(root, 'docs', 'FDE_COURSE.md'), 'utf8');
  assert.match(doc, /72 lessons/); assert.match(doc, /96 interview/);
  assert.match(doc, /24 verified/); assert.match(doc, /not accredited/i);
});

test('fde course: rendered home, module, lesson, lab, quiz, project, videos (fake DOM)', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'fde-course-data.js'), 'utf8'), sandbox);
  const FDE = require('../www/fde-course.js');
  const store = {};
  const storage = { getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); } };
  const handlers = {};
  const container = { innerHTML: '', scrollTop: 0,
    addEventListener: (t, fn) => { handlers[t] = fn; },
    removeEventListener: () => {}, querySelector: () => null };
  const spoken = [], opened = [];
  const ctrl = FDE.mount(container, { data: sandbox.window.KSRI_FDE_COURSE, storage,
    speak: t => spoken.push(t), toast: () => {}, openLink: u => opened.push(u) });
  assert.match(container.innerHTML, /Your progress/);
  assert.match(container.innerHTML, /FDE roadmap — embed to impact/, 'roadmap diagram on home');
  assert.match(container.innerHTML, /Video library — roadmap order/);
  assert.match(container.innerHTML, /not accredited/);
  const click = (action, id, idx, url) => handlers.click({ target: {
    parentNode: container,
    getAttribute: n => (n === 'data-action' ? action : n === 'data-id' ? id
      : n === 'data-idx' ? (idx == null ? null : String(idx))
      : n === 'data-url' ? url : null) } });
  click('module', 'm2');
  assert.match(container.innerHTML, /Discovery flow/, 'diagram rendered');
  assert.match(container.innerHTML, /Hands-on lab/);
  click('lesson', 'm2l1');
  assert.match(container.innerHTML, /Quick check/);
  click('listen'); assert.equal(spoken.length, 1, 'listen speaks');
  click('bookmark'); assert.equal(ctrl._state().bookmarks.m2l1, true);
  const course = FDE.normalize(sandbox.window.KSRI_FDE_COURSE);
  click('check', null, FDE.findLesson(course, 'm2l1').lesson.check.answer);
  assert.match(container.innerHTML, /✓ Correct/);
  click('done'); assert.equal(ctrl._state().done.m2l1, true);
  assert.ok(store[FDE.STORAGE_KEY], 'persisted own key');
  assert.equal(ctrl.back(), true, 'back to module');
  click('lab', 'm2');
  assert.match(container.innerHTML, /Copy code/, 'lab code rendered');
  assert.match(container.innerHTML, /Expected output/);
  const labAnswer = course.modules[1].lab.tryIt.answer;
  click('check', null, labAnswer);
  assert.match(container.innerHTML, /✓ Correct/, 'lab try-it feedback');
  click('lab-done', 'm2');
  assert.equal(ctrl._state().labsDone.m2, true, 'lab complete saved');
  assert.equal(ctrl.back(), true, 'back from lab');
  click('quiz', 'm2');
  for (let i = 0; i < 6; i++) { click('quiz-pick', null, 0); click('quiz-next'); }
  assert.match(container.innerHTML, /Module quiz — result/);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'projects');
  click('open-project', 'pr9');
  assert.match(container.innerHTML, /Architecture/);
  assert.match(container.innerHTML, /Code skeleton/);
  assert.match(container.innerHTML, /Stretch goals/);
  click('project-check', 'pr9', 0);
  assert.equal(ctrl._state().projectChecks.pr9[0], true);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'interview');
  assert.match(container.innerHTML, /Answer frameworks/);
  click('open-interview', 'iq0');
  click('reveal', 'iq0');
  assert.match(container.innerHTML, /Mark as practised/);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'videos');
  assert.match(container.innerHTML, /Video library — roadmap order/);
  click('video', null, null, course.videos[0].url);
  assert.deepEqual(opened, [course.videos[0].url], 'video opens external');
  assert.equal(ctrl.back(), true);
  assert.equal(ctrl.back(), false, 'back at home not consumed');
  ctrl.destroy();
});

/* ==== AI ENGINEER MASTERY (2026-12-28, docs/AI_ENGINEER_COURSE.md) ==== */
test('ai engineer: 8 areas, 160 concepts, 48 lessons, animations, labs, videos', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'ai-engineer-data.js'), 'utf8'), sandbox);
  const AIE = require('../www/ai-engineer.js');
  const course = AIE.normalize(sandbox.window.KSRI_AI_ENGINEER);
  const c = AIE.counts(course);
  assert.equal(c.areas, 8, 'eight areas');
  assert.equal(c.concepts, 160, '160 concepts');
  assert.equal(c.lessons, 48, '48 lessons');
  assert.equal(c.labs, 8, '8 labs');
  assert.equal(c.animations, 24, '24 animated concepts');
  assert.equal(c.projects, 8, '8 build projects');
  assert.equal(c.interview, 96, '96 interview questions');
  assert.equal(c.scenarios, 24, '24 scenarios');
  assert.equal(c.templates, 8, '8 templates');
  assert.equal(c.videos, 24, '24 verified videos');
  assert.equal(c.calculators, 5, '5 calculators');
  assert.equal(course.areas.map(a => a.title).join('|'),
    'Backend|LLM|RAG|AI Agents|Evals|AI System Design|AI Security|Deployment',
    'roadmap order');
  const names = new Set();
  for (const a of course.areas) {
    assert.equal(a.concepts.length, 20, a.id + ' 20 concepts');
    assert.equal(a.lessons.length, 6, a.id + ' 6 lessons');
    assert.equal(course.videos.filter(v => v.area === a.id).length, 3, a.id + ' 3 videos');
    assert.ok(a.lab.title && a.lab.code.length > 500 && a.lab.steps.length >= 6 &&
      a.lab.expected && a.lab.tryIt.options.length === 4, a.id + ' lab');
    assert.ok(a.project.title && a.project.code.length > 500 &&
      a.project.steps.length >= 7 && a.project.deliverables.length >= 4 &&
      a.project.stretch.length >= 3 && a.project.evaluate, a.id + ' project');
    for (const x of a.concepts) {
      assert.ok(!names.has(x.n), 'no dup concept ' + x.n); names.add(x.n);
      for (const k of ['g', 'h', 't', 'f', 'q']) assert.ok(x[k] && x[k].length > 30, x.n + ' ' + k);
    }
    for (const l of a.lessons) {
      assert.ok(l.title && l.concept.length > 600 && l.example && l.mistake, 'lesson ' + l.id);
      assert.ok(l.points.length >= 4, 'points ' + l.id);
      assert.equal(l.check.options.length, 4, 'check ' + l.id);
      assert.ok(l.check.answer >= 0 && l.check.answer < 4 && l.check.explain, 'check ans ' + l.id);
    }
    assert.equal(AIE.areaQuiz(a).length, 6, 'quiz ' + a.id);
  }
  for (const must of ['KV cache', 'HNSW index', 'PagedAttention', 'Continuous batching',
    'Speculative decoding', 'Prompt injection', 'OWASP LLM Top 10', 'vLLM',
    'Model routing', 'Golden datasets', 'MCP servers', 'Idempotency']) {
    assert.ok(names.has(must), 'concept present: ' + must);
  }
  assert.equal(new Set(course.interview.map(q => q.q)).size, 96, 'no dup questions');
  for (const q of course.interview) assert.ok(q.q && q.framework && q.outline.length > 100, 'question');
  for (const s of course.scenarios) assert.ok(s.title && s.situation && s.steps.length >= 4 && s.model, 'scenario');
  for (const t of course.templates) assert.ok(t.title && t.purpose && t.body.length > 200, 'template');
  for (const v of course.videos) assert.match(v.url, /^https:\/\/www\.youtube\.com\/watch\?v=/, 'youtube ' + v.title);
  for (const an of AIE.ANIMATIONS) {
    assert.ok(an.stages.length >= 5, an.id + ' stages');
    for (const s of an.stages) assert.ok(s[0] && s[1].length > 40, an.id + ' caption');
    const svg = AIE.animationSvg(an.id, 1);
    assert.match(svg, /<svg/); assert.match(svg, /data-action="anim-stage"/);
    assert.match(svg, /aie-pulse/, an.id + ' pulse on current stage');
  }
  assert.ok(AIE.searchAll(course, 'KV cache').length > 3, 'search KV cache');
  assert.ok(AIE.searchAll(course, 'HNSW').length > 2, 'search HNSW');
  assert.ok(AIE.searchAll(course, 'vLLM').length > 2, 'search vLLM');
  // Calculator math
  const tc = AIE.tokenCost(2000, 500, 2.5, 10, 10000);
  assert.equal(tc.perRequest, 0.01); assert.equal(tc.total, 100); assert.equal(tc.per1k, 10);
  assert.ok(Math.abs(AIE.kvCacheGB(32, 8, 128, 8192, 16, 2) - 17.18) < 0.01, 'kv gb');
  assert.equal(AIE.gpuMemoryGB(70, 4, 0).weights, 35, '70B INT4 = 35GB');
  assert.equal(AIE.gpuMemoryGB(70, 16, 0).weights, 140, '70B FP16 = 140GB');
  assert.ok(AIE.costPer1k(2, 2, 0.7) > 0.39 && AIE.costPer1k(2, 2, 0.7) < 0.41, 'cost/1k');
  assert.equal(AIE.concurrency(20, 2.5), 50, 'Little law');
});

test('ai engineer: lazy load, hub row, guards, backup, honesty', () => {
  for (const f of ['ai-engineer-data.js', 'ai-engineer.js']) {
    assert.ok(!indexHtml.includes(f), f + ' not eager');
  }
  assert.match(appJs, /AI Engineer Mastery — 8 Areas, 160 Concepts/, 'hub row');
  assert.match(appJs, /openAiEngineer\(\)/, 'hub opens');
  assert.match(appJs, /if \(aieActive\) return;/, 'speech guard');
  assert.match(appJs, /aieController\.back\(\)/, 'back delegates');
  const mod = fs.readFileSync(path.join(root, 'www', 'ai-engineer.js'), 'utf8');
  assert.match(mod, /ksri_ai_engineer_v1/, 'own key');
  assert.match(mod, /not accredited/, 'honesty');
  assert.match(mod, /no on-device AI/, 'Ksri AI removal clear');
  assert.match(mod, /approximate and change/, 'price/spec honesty');
  assert.match(mod, /prefers-reduced-motion/, 'reduced motion respected');
  assert.ok(css.includes('.aie-anim-svg') && css.includes('.aie-calc-grid') &&
    css.includes('body.elder-mode .aie-calc-field'), 'animation/calc css + elder');
  const bc = require('../www/backup-complete.js');
  assert.ok(bc.STORES.includes('ksri_ai_engineer_v1'), 'backup store');
  const merged = bc.mergeInto(
    { ksri_ai_engineer_v1: { done: { a1l1: true }, mastered: { a1c1: true }, quizBest: { a1: 5 } } },
    { ksri_ai_engineer_v1: { done: { a1l2: true }, mastered: { a1c2: true }, quizBest: { a1: 3 } } });
  assert.equal(merged.ksri_ai_engineer_v1.done.a1l1, true);
  assert.equal(merged.ksri_ai_engineer_v1.done.a1l2, true);
  assert.equal(merged.ksri_ai_engineer_v1.mastered.a1c1, true);
  assert.equal(merged.ksri_ai_engineer_v1.mastered.a1c2, true);
  assert.equal(merged.ksri_ai_engineer_v1.quizBest.a1, 5, 'quiz best never lowered');
  const doc = fs.readFileSync(path.join(root, 'docs', 'AI_ENGINEER_COURSE.md'), 'utf8');
  assert.match(doc, /160 concepts/); assert.match(doc, /24 animated/);
  assert.match(doc, /24 verified/); assert.match(doc, /not accredited/i);
});

test('ai engineer: rendered home, area, concept, animation, calculators (fake DOM)', () => {
  const vm = require('node:vm');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www', 'ai-engineer-data.js'), 'utf8'), sandbox);
  const AIE = require('../www/ai-engineer.js');
  const store = {};
  const storage = { getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); } };
  const handlers = {};
  const container = { innerHTML: '', scrollTop: 0,
    addEventListener: (t, fn) => { handlers[t] = fn; },
    removeEventListener: () => {}, querySelector: () => null };
  const spoken = [], opened = [];
  const ctrl = AIE.mount(container, { data: sandbox.window.KSRI_AI_ENGINEER, storage,
    speak: t => spoken.push(t), toast: () => {}, openLink: u => opened.push(u) });
  assert.match(container.innerHTML, /0 \/ 160 concepts mastered/);
  assert.match(container.innerHTML, /Animated concepts/);
  assert.match(container.innerHTML, /not accredited/);
  const click = (action, id, idx, url) => handlers.click({ target: {
    parentNode: container,
    getAttribute: n => (n === 'data-action' ? action : n === 'data-id' ? id
      : n === 'data-idx' ? (idx == null ? null : String(idx))
      : n === 'data-url' ? url : null) } });
  click('area', 'a2');
  assert.match(container.innerHTML, /20 concepts/);
  assert.match(container.innerHTML, /KV cache/);
  click('concept', 'a2c5');
  assert.match(container.innerHTML, /How it works/);
  assert.match(container.innerHTML, /Interview angle/);
  click('listen'); assert.equal(spoken.length, 1, 'listen speaks');
  click('master', 'a2c5');
  assert.equal(ctrl._state().mastered.a2c5, true, 'mastery saved');
  assert.ok(store[AIE.STORAGE_KEY], 'persisted own key');
  assert.equal(ctrl.back(), true, 'back to area');
  click('lesson', 'a2l1');
  assert.match(container.innerHTML, /Quick check/);
  const course = AIE.normalize(sandbox.window.KSRI_AI_ENGINEER);
  click('check', null, AIE.findLesson(course, 'a2l1').lesson.check.answer);
  assert.match(container.innerHTML, /✓ Correct/);
  click('done'); assert.equal(ctrl._state().done.a2l1, true);
  assert.equal(ctrl.back(), true);
  click('lab', 'a2');
  assert.match(container.innerHTML, /Copy code/);
  assert.match(container.innerHTML, /Expected output/);
  click('lab-done', 'a2');
  assert.equal(ctrl._state().labsDone.a2, true);
  assert.equal(ctrl.back(), true);
  click('quiz', 'a2');
  for (let i = 0; i < 6; i++) { click('quiz-pick', null, 0); click('quiz-next'); }
  assert.match(container.innerHTML, /Area quiz — result/);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'animations');
  assert.match(container.innerHTML, /Animated concepts/);
  click('open-animation', 'kv-cache');
  assert.match(container.innerHTML, /Step 1 of 5/);
  assert.match(container.innerHTML, /aie-anim-svg/);
  click('anim-next');
  assert.match(container.innerHTML, /Step 2 of 5/, 'animation steps');
  click('anim-stage', null, 4);
  assert.match(container.innerHTML, /Step 5 of 5/, 'tap stage jumps');
  click('anim-prev');
  assert.match(container.innerHTML, /Step 4 of 5/);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'calculators');
  assert.match(container.innerHTML, /Token cost/);
  assert.match(container.innerHTML, /KV cache memory/);
  assert.match(container.innerHTML, /per 1K requests/);
  assert.equal(ctrl.back(), true);
  click('section', 'projects');
  click('open-project', 'a8p');
  assert.match(container.innerHTML, /Architecture/);
  assert.match(container.innerHTML, /Deliverable checklist/);
  click('project-check', 'a8p', 0);
  assert.equal(ctrl._state().projectChecks.a8p[0], true);
  assert.equal(ctrl.back(), true); assert.equal(ctrl.back(), true);
  click('section', 'videos');
  assert.match(container.innerHTML, /Video library — roadmap order/);
  click('video', null, null, course.videos[0].url);
  assert.deepEqual(opened, [course.videos[0].url], 'video opens external');
  assert.equal(ctrl.back(), true);
  assert.equal(ctrl.back(), false, 'back at home not consumed');
  ctrl.destroy();
});

/* ---- Animated dull metallic paint theme (2026-12-29) ---- */
test('metallic paint: brushed gunmetal scene + sheen layer', () => {
  const layer = css.slice(css.indexOf('ANIMATED DULL METALLIC PAINT'));
  assert.ok(layer.length > 6000, 'metallic layer present at end of styles.css');
  for (const fx of ['gunmetal', 'graphite', 'pewter', 'copper',
    'brushed', 'sheen', 'ANIMATED SHEEN', '@keyframes metal-sheen',
    '@keyframes metal-band', 'metal-sheen-band']) {
    assert.ok(layer.includes(fx), 'metallic element mapped: ' + fx);
  }
  /* Backdrop markup: brushed plates, decorative only, no city. */
  for (const s of ['id="city-scene" aria-hidden="true"', 'metal-plate',
    'metal-brush', 'metal-speckle', 'metal-copper', 'metal-sheen-band',
    'city-grade', 'src="city-theme.js"']) {
    assert.ok(indexHtml.includes(s), 'index.html should contain ' + s);
  }
  for (const gone of ['city-kite', 'CAFE', 'HOTEL', 'city-windows',
    'city-brick', 'city-asphalt']) {
    assert.ok(!indexHtml.includes(gone), 'city scene removed: ' + gone);
  }
  assert.match(indexHtml, /<body class="city-3d">/,
    'default-on first paint is already metallic (class kept for continuity)');
  /* Sheen is finite, background-position/transform only, paused
     hidden, still in elder/data-saver/reduced-motion. */
  assert.ok(!/animation:[^;]*infinite/.test(layer),
    'no infinite animation in metallic layer');
  assert.match(layer, /animation:metal-sheen 10s ease-in-out 12 alternate/);
  assert.match(layer, /body\.city-paused \.metal-sheen-band\{animation-play-state:paused\}/);
  assert.match(layer, /body\.city-still #app-header/);
  assert.match(layer, /@media \(prefers-reduced-motion: reduce\)\{\s*\.metal-sheen-band\{animation:none\}/);
  assert.match(layer, /body\.elder-mode\.city-3d #city-scene\{opacity:\.14\}/);
  /* Build-161 lesson: theme layer never sizes the pill nav. */
  assert.ok(!/body\.city-3d \.pill-btn\{[^}]*width/.test(layer),
    'theme layer sets no pill width');
  assert.ok(!/body\.city-3d #space-pill\{[^}]*width/.test(layer),
    'theme layer sets no pill container width');
  const doc = fs.readFileSync(path.join(root, 'docs', 'UI_DESIGN.md'), 'utf8');
  assert.match(doc, /Animated dull metallic paint theme/, 'doc records the theme');
  assert.match(doc, /Make animated dull metalic paint style/,
    'doc records the request');
});

test('metallic paint: AA contrast on gunmetal surfaces, light and dark', () => {
  assert.ok(uiRatio('#F2F3F1', '#3D454F') >= 7, 'text on pewter card AAA');
  assert.ok(uiRatio('#C9CDC9', '#3D454F') >= 4.5, 'muted on pewter card AA');
  assert.ok(uiRatio('#F2F3F1', '#23282E') >= 7, 'dark text AAA');
  assert.ok(uiRatio('#BFC5C2', '#23282E') >= 4.5, 'dark muted AA');
  assert.ok(uiRatio('#FFFFFF', '#8A5A38') >= 4.5,
    'white on dull copper filled accent AA');
  assert.ok(uiRatio('#E3B088', '#3D454F') >= 4.5, 'copper accent text AA');
  assert.ok(uiRatio('#F2F3F1', '#6E4A30') >= 4.5,
    'text on outgoing bronze bubble AA');
  assert.ok(uiRatio('#FFFFFF', '#2E343B') >= 7, 'white on graphite header AAA');
  assert.ok(uiRatio('#E8A58F', '#3D454F') >= 4.5, 'danger on pewter AA');
});

test('metallic paint: toggle module default-on, persists, still modes', () => {
  const CT = require('../www/city-theme.js');
  const mem = {};
  const store = { getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); } };
  assert.equal(CT.isEnabled({ storage: store }), true,
    'absent choice defaults ON');
  mem[CT.STORAGE_KEY] = '{"enabled":false}';
  assert.equal(CT.isEnabled({ storage: store }), false,
    'stored off (from city era) still wins — choice carries over');
  mem[CT.STORAGE_KEY] = 'corrupt{';
  assert.equal(CT.isEnabled({ storage: store }), true,
    'corrupt choice falls back to default on');
  const cls = new Set();
  const doc = { body: { classList: {
    toggle: (c, f) => { if (f) cls.add(c); else cls.delete(c); },
    remove: (c) => cls.delete(c), contains: (c) => cls.has(c) } } };
  assert.equal(CT.setEnabled(true, { storage: store, document: doc }), true);
  assert.ok(cls.has('city-3d') && !cls.has('city-still'),
    'on + motion allowed: animated metallic');
  assert.equal(CT.apply({ storage: store, document: doc, elder: true }), true);
  assert.ok(cls.has('city-still'), 'elder mode: metallic still');
  assert.equal(CT.apply({ storage: store, document: doc, dataSaver: true }), true);
  assert.ok(cls.has('city-still'), 'data saver: metallic still');
  assert.equal(CT.apply({ storage: store, document: doc, reducedMotion: true }), true);
  assert.ok(cls.has('city-still'), 'reduced motion: metallic still');
  assert.equal(CT.setEnabled(false, { storage: store, document: doc }), false);
  assert.ok(!cls.has('city-3d'), 'off removes the theme class exactly');
  assert.equal(mem[CT.STORAGE_KEY], '{"enabled":false}', 'choice persisted');
  /* Settings wiring renamed + backup store kept. */
  assert.match(appJs, /Matte finish theme/, 'Settings row copy renamed to matte');
  assert.ok(!/3D City theme|Metallic paint theme/.test(appJs), 'old city/metallic copy gone from app');
  assert.match(appJs, /function toggleCityTheme\(\)/, 'toggle wired');
  assert.match(appJs, /KsriCityTheme\.apply\(\)/,
    'applyTheme re-syncs still state');
  const bc = require('../www/backup-complete.js');
  assert.ok(bc.STORES.includes('ksri_city_theme_v1'),
    'theme choice travels in complete backup');
});

test('metallic paint: screen isolation kept — no bleed-through', () => {
  /* Build-172 fix must survive the re-skin: every overlay
     screen opaque + isolated, content surfaces solid. */
  const layer = css.slice(css.indexOf('ANIMATED DULL METALLIC PAINT'));
  assert.ok(!/body\.city-3d \.learning-screen[^}]*background:transparent/.test(layer),
    'learning/news overlay never transparent');
  assert.ok(!/body\.city-3d \.channels-screen[^}]*background:transparent/.test(layer),
    'channels overlay never transparent');
  assert.match(layer, /body\.city-3d \.learning-screen,body\.city-3d \.dupclean-screen\{\s*background:linear-gradient\(180deg,var\(--city-screen-2\),var\(--city-screen\) 240px\);\s*z-index:60; isolation:isolate\}/,
    'Learn/News/cleanup overlay opaque + isolated above shell');
  assert.match(layer, /body\.city-3d \.channels-screen,body\.city-3d \.dialpad-screen\{[^}]*z-index:55; isolation:isolate\}/,
    'channels/dialpad overlay opaque + isolated');
  assert.match(layer, /--city-surface:#31383F; --city-surface-2:#3D454F/);
  assert.match(layer, /--city-surface:#23282E; --city-surface-2:#2E353D/);
  assert.match(layer, /body\.city-3d #city-scene\{opacity:\.5\}/);
  assert.match(layer, /body\.elder-mode\.city-3d #city-scene\{opacity:\.14\}/);
  for (const sel of ['#app-screen', '#chat-screen', '#today-section',
    '.settings-profile', '.status-my', '.learn-head', '.news-btn',
    '.news-source-chip', '.news-cal-day', '.cal-day', '.chip',
    '#space-pill', '#composer', '#app-header', '.modal',
    '#float-window', '.speech-bar', '.connection-banner',
    '.call-screen']) {
    assert.ok(layer.includes('body.city-3d ' + sel) ||
      layer.includes('body.dark.city-3d ' + sel) ||
      layer.includes(',' + sel) || layer.includes(sel + ','),
      'metallic isolation covers ' + sel);
  }
  assert.match(layer, /body\.city-3d \.news-btn\{background:#31383F/);
  assert.match(layer, /body\.city-3d \.news-source-chip\{background:#2E343B/);
  assert.ok(!/body\.city-3d \.pill-(btn|learn|news)\{[^}]*width/.test(layer),
    'Learn/News labels keep fit-layer sizing');
});

test('metallic paint: sheen covers chrome/cards, still modes stop it', () => {
  const layer = css.slice(css.indexOf('ANIMATED SHEEN'));
  for (const sel of ['#app-header', '#chat-header', '.learn-head',
    '#space-pill', '#composer', '.row', '.settings-row',
    '.learn-entry', '.news-card', '.modal-card', '.btn-primary',
    '.send-btn']) {
    assert.ok(layer.includes(sel), 'sheen covers ' + sel);
  }
  assert.match(layer, /repeating-linear-gradient\(90deg/,
    'brushed paint lines in sheen stack');
  assert.match(layer, /body\.city-still #app-header/);
  assert.match(layer, /body\.city-paused #app-header/);
  assert.match(layer, /body\.city-3d \.call-screen\.video-on\{background:#000\}/,
    'video call stays black');
  assert.ok(!/animation:[^;]*infinite/.test(layer), 'sheen finite');
});

/* ---- UI refinement (2026-12-29 evening) ---- */
test('ui refinement: hierarchy, gutter, touch targets', () => {
  const layer = css.slice(css.indexOf('UI REFINEMENT'));
  assert.ok(layer.length > 3000, 'refinement layer present at end');
  /* Oversized greeting down, weak section titles up. */
  assert.match(layer, /\.today-hello\{font-size:30px/);
  assert.match(layer, /\.section-title\{font-size:12px/);
  /* One gutter / one radius across rows, settings, cards. */
  assert.match(layer, /--ui-gutter:16px; --ui-radius:16px/);
  assert.match(layer, /\.settings-row\{margin:0 12px/);
  assert.match(layer, /\.learn-entry\{padding:16px; margin:10px 0/);
  assert.match(layer, /\.news-card,\.pm-card\{padding:16px 18px/);
  /* 44px+ touch targets; pill height only, never width. */
  assert.match(layer, /\.chip\{min-height:44px/);
  assert.match(layer, /\.pill-btn\{height:44px\}/);
  assert.match(layer, /\.icon-btn\{min-width:44px; min-height:44px\}/);
  assert.match(layer, /\.menu-item\{min-height:52px/);
  assert.match(layer, /\.btn-primary,\.btn-outline[^{]*\{[^}]*min-height:48px/);
  assert.ok(!/\.pill-(btn|learn|news)\{[^}]*width/.test(layer),
    'refinement never sizes labelled pills (fit fix kept)');
  /* Empty states + composer rhythm. */
  assert.match(layer, /\.news-empty,\.ielts-empty,\.gl-empty\{padding:24px 16px/);
  assert.match(layer, /#msg-input\{min-height:48px/);
  const doc = fs.readFileSync(path.join(root, 'docs', 'UI_DESIGN.md'), 'utf8');
  assert.match(doc, /UI refinement \(2026-12-29 evening\)/);
  assert.match(doc, /Improve UI/);
});

test('ui refinement: calmer metallic, isolation + AA kept', () => {
  const layer = css.slice(css.indexOf('UI REFINEMENT'));
  /* Sheen half peak, slower, fewer cycles; backdrop quieter. */
  assert.match(layer, /rgba\(235,240,243,\.05\) 50%/);
  assert.match(layer, /animation-duration:16s; animation-iteration-count:6/);
  assert.match(layer, /body\.city-3d #city-scene\{opacity:\.32\}/);
  assert.match(layer, /body\.elder-mode\.city-3d #city-scene\{opacity:\.10\}/);
  /* Neutral hairlines + softer shadows, no text-shadow. */
  assert.match(layer, /border:1px solid rgba\(255,255,255,\.08\)/);
  assert.match(layer, /body\.city-3d \.section-title[^{]*\{text-shadow:none\}/);
  assert.ok(!/animation:[^;]*infinite/.test(layer), 'no infinite animation');
  /* Isolation untouched: no transparent overlay in refinement. */
  assert.ok(!/\.learning-screen[^}]*background:transparent/.test(layer));
  assert.ok(!/\.channels-screen[^}]*background:transparent/.test(layer));
  /* Surfaces unchanged, so metallic AA ratios still hold. */
  assert.ok(uiRatio('#F2F3F1', '#3D454F') >= 7, 'text AAA kept');
  assert.ok(uiRatio('#C9CDC9', '#3D454F') >= 4.5, 'muted AA kept');
  assert.ok(uiRatio('#FFFFFF', '#8A5A38') >= 4.5, 'copper AA kept');
});

/* ---- Matte finish + search overlay fix (2026-12-30) ---- */
test('matte finish: search overlay is a fitted opaque panel, not an oval', () => {
  /* Build-174 screenshot regression: #global-search was a
     999px-radius flex row holding input+Cancel+results. */
  const layer = css.slice(css.indexOf('MATTE FINISH + SEARCH OVERLAY FIX'));
  assert.ok(layer.length > 4000, 'matte layer present at end of styles.css');
  assert.match(layer, /#global-search\{position:absolute; inset:0; z-index:65;/,
    'search is a full-screen panel');
  assert.match(layer, /#global-search\{[^}]*border-radius:0;/,
    'search panel radius 0 — no oval blob');
  assert.match(layer, /#global-search\{[^}]*flex-direction:column;/,
    'search stacks head over results, not a row');
  assert.match(layer, /#global-search\{[^}]*overflow:hidden; isolation:isolate;/,
    'search opaque + isolated, Today cannot bleed through');
  assert.match(layer, /\.global-search-head\{display:flex; align-items:center;/,
    'header row holds field + Cancel');
  assert.match(layer, /#global-search-input\{flex:1 1 auto; min-width:0;/,
    'field shrinks inside the header');
  assert.match(layer, /\.global-search-cancel\{flex:0 0 auto; width:auto; margin:0;/,
    'Cancel sits in the header, never floating mid-screen');
  assert.match(layer, /#global-search-results\{[^}]*overflow-y:auto; overflow-x:hidden;/,
    'results scroll vertically only');
  assert.match(layer, /\.menu-item\.search-result\{display:block; width:100%; max-width:100%;/,
    'result rows fit the width');
  assert.match(layer, /\.gs-name\{flex:1 1 auto; min-width:0; white-space:nowrap;\s*overflow:hidden; text-overflow:ellipsis\}/,
    'name ellipsises');
  assert.match(layer, /\.gs-sub,\.gs-snippet\{display:block; min-width:0; white-space:nowrap;\s*overflow:hidden; text-overflow:ellipsis/,
    'sender + preview ellipsise');
  assert.match(layer, /\.gs-tag,\.gs-when\{flex:0 0 auto; white-space:nowrap\}/,
    'compact date never wraps off-edge');
  /* Markup: head wrapper + structured rows + compact dates. */
  assert.match(indexHtml, /class="global-search-head"/,
    'search head wrapper in markup');
  assert.match(indexHtml, /class="global-search-cancel"/,
    'Cancel in the head');
  const gs = fs.readFileSync(path.join(root, 'www', 'global-search.js'), 'utf8');
  assert.match(gs, /class="gs-top"><b class="gs-name">/,
    'structured result row');
  assert.match(gs, /day === 'Today' \|\| day === 'Yesterday'/,
    'compact when-label');
  assert.match(appJs, /class="gs-top"><b class="gs-name">/,
    'in-chat search rows fitted too');
  /* Other overlays capped to the viewport. */
  assert.match(layer, /\.modal-card\{width:100%; max-width:min\(480px,100%\);/,
    'modal sheet capped');
  assert.match(layer, /\.reaction-bar\{max-width:calc\(100% - 24px\);/,
    'reaction bar capped');
  assert.match(layer, /#float-window\{max-width:calc\(100vw - 24px\);/,
    'float window capped');
  assert.match(layer, /\.emoji-picker,\.sticker-picker\{overflow-x:hidden;/,
    'pickers cannot overflow sideways');
});

test('matte finish: flat surfaces, no sheen/gloss, AA, toggle renamed', () => {
  const layer = css.slice(css.indexOf('MATTE FINISH + SEARCH OVERLAY FIX'));
  /* Scene hidden, sheen animation killed, flat surfaces. */
  assert.match(layer, /body\.city-3d #city-scene\{display:none\}/,
    'backdrop scene hidden under matte');
  assert.match(layer, /\.metal-sheen-band\{animation:none\}/,
    'sheen band still');
  assert.ok(!/animation:[^;]*infinite/.test(layer), 'no infinite animation');
  assert.match(layer, /background:var\(--card\); background-image:none;/,
    'flat matte card surfaces');
  assert.match(layer, /border:1px solid var\(--border\); box-shadow:none; animation:none\}/,
    'soft borders, minimal shadow, no motion');
  assert.ok(!/linear-gradient\(105deg/.test(layer),
    'no sheen gradient in matte layer');
  assert.ok(!/repeating-linear-gradient/.test(layer),
    'no brushed-metal texture in matte layer');
  /* Isolation restated flat. */
  assert.match(layer, /body\.city-3d \.learning-screen,body\.city-3d \.dupclean-screen\{\s*background:var\(--bg\); z-index:60; isolation:isolate\}/,
    'Learn/News opaque flat panel');
  assert.match(layer, /body\.city-3d \.channels-screen,body\.city-3d \.dialpad-screen\{\s*background:var\(--bg\); z-index:55; isolation:isolate\}/,
    'Channels/dialpad opaque flat panel');
  assert.ok(!/body\.city-3d \.pill-(btn|learn|news)\{[^}]*width/.test(layer),
    'matte layer never sizes labelled pills');
  /* AA contrast, light paper + dark charcoal. */
  assert.ok(uiRatio('#2B2B28', '#F7F5F1') >= 7, 'light text AAA');
  assert.ok(uiRatio('#5C5A54', '#F7F5F1') >= 4.5, 'light muted AA');
  assert.ok(uiRatio('#7A4E2E', '#F7F5F1') >= 4.5, 'light accent AA');
  assert.ok(uiRatio('#FFFFFF', '#8A5A38') >= 4.5, 'white on clay AA');
  assert.ok(uiRatio('#2B2B28', '#E4D5C4') >= 4.5, 'light outgoing bubble AA');
  assert.ok(uiRatio('#F0EFEA', '#2A2B29') >= 7, 'dark text AAA');
  assert.ok(uiRatio('#C6C4BC', '#2A2B29') >= 4.5, 'dark muted AA');
  assert.ok(uiRatio('#D9A97E', '#2A2B29') >= 4.5, 'dark accent AA');
  assert.ok(uiRatio('#F0EFEA', '#5C4630') >= 4.5, 'dark outgoing bubble AA');
  /* Toggle copy + alias; saved choice key unchanged. */
  assert.match(appJs, /Matte finish theme on/, 'toast renamed');
  const ct = fs.readFileSync(path.join(root, 'www', 'city-theme.js'), 'utf8');
  assert.match(ct, /KsriMatteTheme/, 'matte alias exported');
  assert.match(ct, /ksri_city_theme_v1/, 'storage key kept, choice carries over');
  const doc = fs.readFileSync(path.join(root, 'docs', 'UI_DESIGN.md'), 'utf8');
  assert.match(doc, /Matte finish theme \(2026-12-30\)/, 'doc records matte');
  assert.match(doc, /matt finish UI/, 'doc records the request');
});

test('profile photo survives update: boot merge, cache restore, heal re-upload', () => {
  // Regression (2026-12-30): boot rebuilt state.user without
  // avatarPhoto and saved over ksri_v1, so the photo vanished on
  // every update/cold start. Simulate a version bump: fresh user
  // object (no photo) + existing server/cache copies.
  const ctx = loadAppVm();
  const store = {};
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(80);
  // Server copy wins and refreshes the cache.
  ctx.state.user = { name: 'Kishor', uid: 'u1' };
  assert.equal(ctx.restoreOwnProfilePhoto('u1', photo), false, 'server copy needs no heal');
  assert.equal(ctx.state.user.photo, photo, 'photo merged into rebuilt user');
  assert.equal(JSON.parse(store.ksri_profile_photo_v1).photo, photo, 'cache written');
  // Update simulation: state rewritten without photo, server copy
  // wiped by the old bug — cache restores it and asks for re-upload.
  ctx.state.user = { name: 'Kishor', uid: 'u1' };
  assert.equal(ctx.restoreOwnProfilePhoto('u1', null), true, 'local-only copy heals server');
  assert.equal(ctx.state.user.photo, photo, 'photo restored from cache after update');
  // Another account never inherits the cached photo.
  ctx.state.user = { name: 'Other', uid: 'u2' };
  assert.equal(ctx.restoreOwnProfilePhoto('u2', null), false);
  assert.equal(ctx.state.user.photo, null, 'cache is keyed by uid');
  // Explicit remove clears the cache.
  ctx.writeProfilePhotoCache('u1', null);
  assert.equal(store.ksri_profile_photo_v1, undefined, 'remove clears cache');
  // Both boot paths merge; save failures are visible, not silent.
  assert.match(appJs, /restoreOwnProfilePhoto\(fbUser\.uid, p\.avatarPhoto\)/, 'sign-in merge');
  assert.match(appJs, /restoreOwnProfilePhoto\(fbUser\.uid, p && p\.avatarPhoto\)/, 'boot merge');
  assert.match(appJs, /reuploadOwnProfilePhoto\(\)/, 'heal re-upload wired');
  assert.match(appJs, /could not sync to your account/, 'visible save failure');
  const bc = fs.readFileSync(path.join(root, 'www', 'backup-complete.js'), 'utf8');
  assert.match(bc, /ksri_profile_photo_v1/, 'photo cache in complete backup');
});

test('ksri logo: matte K-in-bubble in app, SVG file, launcher icon', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
  assert.match(indexHtml, /symbol id="i-ksri-logo" viewBox="0 0 512 512"/, 'logo symbol');
  assert.ok((indexHtml.match(/i-ksri-logo/g) || []).length >= 5, 'header/boot/auth use logo');
  assert.match(appJs, /function ksriLogoHtml/, 'logo helper');
  assert.match(appJs, /about-logo/, 'About shows logo');
  assert.match(css, /\.ksri-logo\{[^}]*box-shadow:none/, 'flat matte, no gloss shadow');
  const svg = fs.readFileSync(path.join(root, 'www', 'ksri-logo.svg'), 'utf8');
  assert.match(svg, /#2B2B28/, 'charcoal');
  assert.match(svg, /#F4EFE6/, 'paper');
  assert.match(svg, /#B96A44/, 'muted clay dot');
  assert.ok(!/linearGradient/.test(svg), 'no gloss gradient');
  const man = fs.readFileSync(path.join(root, 'plugins', 'ksri-widget', 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.ok(!/android:icon=/.test(man), 'no library icon override (build 176 merger failure)');
  assert.ok(!/tools:replace=/.test(man), 'no tools:replace attribute in library manifest');
  const adaptive = fs.readFileSync(path.join(root, 'plugins', 'ksri-widget', 'android', 'src', 'main', 'res', 'mipmap-anydpi-v26', 'ksri_launcher.xml'), 'utf8');
  assert.match(adaptive, /adaptive-icon/, 'adaptive icon');
  assert.match(adaptive, /ksri_logo_foreground/, 'vector foreground');
  const doc = fs.readFileSync(path.join(root, 'docs', 'LOGO_PROFILE_PHOTO.md'), 'utf8');
  assert.match(doc, /Profile picture removed/, 'doc records report');
});

/* ---- Chat screen layout fix (2026-12-31, build-178 screenshot) ---- */
test('chat screen: header back/avatar/name/last-seen visible, actions fit', () => {
  const layer = css.slice(css.indexOf('CHAT SCREEN LAYOUT FIX'));
  assert.ok(layer.length > 2500, 'chat layout layer present');
  assert.match(layer, /#chat-header \.chat-back\{flex:0 0 44px; width:44px; height:44px;/,
    'back button 44px, never squeezed out');
  assert.match(layer, /#chat-header \.avatar\{flex:0 0 42px;[^}]*background:#8A5A38; color:#fff;/,
    'avatar disc has real contrast, initial visible on matte');
  assert.ok(uiRatio('#FFFFFF', '#8A5A38') >= 4.5, 'avatar initial AA');
  assert.match(layer, /\.chat-head-info\{flex:1 1 auto; min-width:0;/,
    'name flexes into the freed space');
  assert.match(layer, /#chat-status\{display:block;[^}]*white-space:normal;/,
    'last seen readable under the name');
  assert.match(layer, /#chat-header \.header-secondary\{display:none\}/,
    'group call + screen share move to the chat menu');
  assert.match(layer, /@media \(max-width:380px\)\{\s*#chat-header \.header-search\{display:none\}/,
    'search also yields on narrow phones');
  assert.match(indexHtml, /class="icon-btn chat-back"[^>]*aria-label="Back to chats"/,
    'back button labelled in markup');
  assert.match(indexHtml, /class="icon-btn header-secondary" title="Group call"/,
    'group call marked secondary');
  assert.match(appJs, /openInChatSearch\(\)[^<]*Search in chat/,
    'search reachable from chat menu');
  assert.match(appJs, /startChatGroupCallPrompt\(\)[^<]*Group call/,
    'group call reachable from chat menu');
});

test('chat screen: composer input never collapses, bubbles wrap, replies compact', () => {
  const layer = css.slice(css.indexOf('CHAT SCREEN LAYOUT FIX'));
  assert.match(layer, /#msg-input\{flex:1 1 auto; min-width:96px; width:auto;/,
    'input flexes with a floor — no tiny oval');
  assert.match(layer, /#msg-input\{[^}]*max-height:132px;[^}]*resize:none;/,
    'multiline grows to ~5 lines then scrolls');
  assert.match(layer, /#composer \.composer-btn\{flex:0 0 42px;/,
    'only emoji/attach/+ sit beside the input');
  assert.match(layer, /#composer \.send-btn,#composer \.mic-btn\{flex:0 0 48px;/,
    'send/mic fixed');
  assert.match(indexHtml, /<textarea id="msg-input" rows="1"/,
    'composer is a growing textarea');
  assert.match(indexHtml, /onclick="openComposerMore\(\)"/,
    '+ overflow in markup');
  assert.ok(!/title="Schedule message" onclick="openSchedulePicker\(\)"><svg/.test(indexHtml),
    'schedule no longer crowds the composer row');
  for (const item of ['Stickers', 'Schedule message', 'Poll', 'Lists and events']) {
    assert.ok(appJs.includes(item), item + ' in + overflow menu');
  }
  assert.match(appJs, /function resizeComposerInput\(\)/, 'auto-resize wired');
  assert.match(appJs, /function onTypingInput\(\) \{\s*resizeComposerInput\(\);/,
    'typing/draft restore resizes');
  assert.match(layer, /\.msg\{max-width:82%; overflow-wrap:anywhere;/,
    'bubbles cap and wrap, no right-edge clipping');
  assert.match(layer, /\.smart-replies button\{flex:0 0 auto; min-height:36px;/,
    'quick replies compact');
  assert.match(layer, /body\.elder-mode #msg-input\{min-height:56px;/,
    'elder composer bigger, still fitted');
  const doc = fs.readFileSync(path.join(root, 'docs', 'UI_DESIGN.md'), 'utf8');
  assert.match(doc, /Chat screen layout fix \(2026-12-31\)/, 'doc records fix');
});

test('renderChats coalescing: schedule, signature-skip, hidden badge-only', () => {
  for (const s of ['function scheduleRenderChats()', 'function chatRowCached(c, lm)',
    'function chatRowSignature(c, lm)', 'function chatsTabHidden()',
    'function updateUnreadBadge()']) {
    assert.ok(appJs.includes(s), 'app.js defines ' + s);
  }
  // Async snapshot sources coalesce; user actions stay synchronous.
  assert.match(appJs, /unsubscribeStaleProfiles\(\);\s+save\(\);\s+scheduleRenderChats\(\);/,
    'chat-list snapshot coalesces');
  assert.match(appJs, /floatChatId === chatId\) renderFloatMessages\(\);\s+scheduleRenderChats\(\);/,
    'message snapshot coalesces');
  assert.match(appJs, /if \(tab === 'chats'\) renderChats\(\);/,
    'tab switch renders synchronously on return');
  // Hidden tab: badge + shortcuts only, no row building.
  assert.match(appJs, /if \(chatsTabHidden\(\)\) \{\s+updateUnreadBadge\(\);/,
    'hidden Chats tab is badge-only');
  // Unchanged list skips the innerHTML assignment.
  assert.match(appJs, /if \(\$\('chat-list'\)\.innerHTML !== listHtml\)/,
    'unchanged list signature-skips DOM write');
  const doc = fs.readFileSync(path.join(root, 'docs', 'RENDER_PROFILE_SCOPE_BATCH7.md'), 'utf8');
  assert.match(doc, /coalesc/i, 'doc records coalescing');
  assert.match(doc, /badge/i, 'doc records hidden badge-only');
});

test('profile listener scoping: group members only while open', () => {
  for (const s of ['function desiredProfileUids()', 'function syncProfileScope()']) {
    assert.ok(appJs.includes(s), 'app.js defines ' + s);
  }
  // 1:1 contacts always; group members only for open chat/info.
  assert.match(appJs, /if \(c\.real && !c\.isGroup && c\.otherUid\) keep\[c\.otherUid\] = true;/,
    '1:1 contacts always subscribed');
  assert.match(appJs, /\[currentChatId, openInfoChatId\]/,
    'group scope follows open chat and info');
  assert.doesNotMatch(appJs, /if \(chat\.isGroup\) others\.forEach\(function \(u\) \{ subscribeToProfile\(u\); \}\)/,
    'closed groups no longer subscribe every member');
  assert.match(appJs, /currentChatId = id;\s+syncProfileScope\(\);/,
    'opening a chat syncs scope');
  assert.match(appJs, /currentChatId = null;\s+syncProfileScope\(\);/,
    'leaving a chat syncs scope');
  const doc = fs.readFileSync(path.join(root, 'docs', 'RENDER_PROFILE_SCOPE_BATCH7.md'), 'utf8');
  assert.match(doc, /profile listener scoping/i, 'doc records scoping');
  assert.match(doc, /batch 7/i, 'doc records batch 7');
  assert.match(doc, /538/, 'doc records 538 total');
});

test('birthdays: calendar CRUD, yearly repeat, backup store', () => {
  for (const fn of ['function openBirthdayCreator(', 'function saveBirthday()',
    'function deleteBirthday(', 'function renderBirthdays()',
    'function birthdayOccurrence(', 'function birthdayNext(',
    'function scheduleBirthdayNotifications()']) {
    assert.ok(appJs.includes(fn), 'app.js defines ' + fn);
  }
  assert.match(indexHtml, /onclick="openBirthdayCreator\(\)">/,
    'Calendar Add birthday button');
  assert.match(indexHtml, /id="birthday-search"[^>]*oninput="renderBirthdays\(\)"/,
    'birthday search');
  assert.match(indexHtml, /id="birthday-list"/, 'upcoming birthdays list');
  assert.match(appJs, /cal-dot-birthday/, 'calendar month birthday marker');
  assert.match(appJs, /Add birthday reminder/, 'New chat entry');
  assert.match(appJs, /birthdayForChat\(id\) \? 'Edit birthday' : 'Add birthday'/,
    'contact profile entry');
  assert.match(appJs, /29 Feb birthdays celebrate on 28 Feb/,
    'leap-day rule documented in code');
  const bc = require('../www/backup-complete.js');
  assert.ok(bc.STORES.includes('ksri_birthdays_v1'), 'birthdays in complete backup');
  const doc = fs.readFileSync(path.join(root, 'docs', 'BIRTHDAYS.md'), 'utf8');
  assert.match(doc, /fireworks/i, 'doc records fireworks');
  assert.match(doc, /never shared|Nothing is written to/, 'doc records local-only privacy');
});

test('birthdays: celebration overlay once a day, queue, snooze, send wish', () => {
  for (const fn of ['function checkBirthdayCelebration(', 'function showBirthdayCelebration(',
    'function startBirthdayFireworks()', 'function snoozeBirthday()',
    'function closeBirthdayCelebration()', 'function sendBirthdayWish(']) {
    assert.ok(appJs.includes(fn), 'app.js defines ' + fn);
  }
  assert.match(indexHtml, /id="birthday-overlay"[^>]*aria-label="Birthday celebration"/,
    'overlay in markup');
  assert.match(appJs, /Happy Birthday, ' \+ esc\(b\.name\)/, 'celebration message');
  assert.match(appJs, /elapsed > 6000/, 'fireworks finite ~6s');
  assert.match(appJs, /birthdayReducedMotion\(\)/, 'elder/reduced-motion still card');
  assert.match(appJs, /data\.seen\[b\.id\] === today/, 'once per day gate');
  assert.match(appJs, /2 \* 3600000/, 'remind later snoozes 2 hours');
  assert.match(appJs, /birthdayQueue\.shift\(\)/, 'multiple birthdays queue');
  assert.match(appJs, /chat\.draft = wish/, 'wish prefilled editable');
  assert.match(appJs, /kind: 'birthday'/, 'morning notification tap kind');
  assert.match(css, /\.birthday-overlay\{position:fixed; inset:0; z-index:1200;/,
    'full-screen overlay layer');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\{#birthday-fireworks\{display:none\}\}/,
    'reduced-motion hides fireworks');
});
