'use strict';
/* Ksri AI video editor — contract tests for www/video-editor.js.
 *
 * Run: node --test tests/video-editor.test.js
 *
 * These tests are written against the worker contract for
 * window.KsriVideoEditor (also module.exports for Node). The module is
 * loaded with a minimal global stub: global.window = {} and no DOM, no
 * Capacitor, no AI engine — exactly the web/preview environment. Tests
 * that need a native plugin or an AI engine install fakes on
 * global.window and remove them afterwards.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global.window || {};
delete global.window.Capacitor;
delete global.window.KsriAi;

const VE = require('../www/video-editor.js');

const EPS = 1e-9;

function closeTo(actual, expected, label) {
  assert.ok(
    typeof actual === 'number' && Math.abs(actual - expected) <= EPS,
    (label || 'value') + ': expected ' + expected + ', got ' + actual
  );
}

function photo(id) {
  return { id: id, kind: 'photo', src: id + '.jpg' };
}

function video(id, durationMs) {
  return { id: id, kind: 'video', src: id + '.mp4', durationMs: durationMs, duration: durationMs };
}

function threePhotos() {
  return [photo('p1'), photo('p2'), photo('p3')];
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function installCapacitor(plugins) {
  global.window.Capacitor = {
    isNativePlatform: function () { return true; },
    getPlatform: function () { return 'android'; },
    Plugins: plugins || {},
  };
  global.Capacitor = global.window.Capacitor;
}

function removeCapacitor() {
  delete global.window.Capacitor;
  delete global.Capacitor;
}

/* ---------- Module surface ---------- */

test('module loads in Node and exposes the full contract API', () => {
  assert.equal(typeof VE, 'object');
  assert.equal(VE.VERSION, '1.0.0');
  assert.equal(
    VE.HONEST_NOTE,
    'Auto-edit from your photos and clips — not AI video generation.'
  );
  const fns = [
    'detectMood',
    'buildStoryboard',
    'buildStoryboardAsync',
    'moveKeyframes',
    'createEditor',
    'validateStoryboard',
    'getVideoExportPlugin',
    'videoExportAvailable',
    'exportStoryboard',
    'prepareSendToChat',
    'previewStoryboard',
  ];
  for (const fn of fns) {
    assert.equal(typeof VE[fn], 'function', 'missing function: ' + fn);
  }
  assert.deepEqual(VE.MOVES, ['none', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'dolly']);
  assert.deepEqual(VE.TRANSITIONS, ['cut', 'fade', 'slide', 'zoom', 'whip-pan', 'cross-dissolve']);
  assert.deepEqual(VE.ASPECTS, ['9:16', '16:9', '1:1']);
  assert.equal(global.window.KsriVideoEditor, VE);
});

test('MOODS covers all six moods with the full shape', () => {
  for (const key of ['birthday', 'romantic', 'travel', 'celebration', 'calm', 'fast']) {
    const m = VE.MOODS[key];
    assert.equal(typeof m, 'object', 'missing mood: ' + key);
    assert.equal(typeof m.label, 'string', key + '.label');
    assert.ok(m.label.length > 0, key + '.label is empty');
    assert.equal(typeof m.pace, 'string', key + '.pace');
    assert.equal(typeof m.defaultShotMs, 'number', key + '.defaultShotMs');
    assert.ok(m.defaultShotMs > 0, key + '.defaultShotMs must be positive');
    assert.ok(Array.isArray(m.moves) && m.moves.length > 0, key + '.moves');
    assert.ok(Array.isArray(m.transitions) && m.transitions.length > 0, key + '.transitions');
    for (const mv of m.moves) {
      assert.ok(VE.MOVES.includes(mv), key + ' uses unknown move ' + mv);
    }
    for (const tr of m.transitions) {
      assert.ok(VE.TRANSITIONS.includes(tr), key + ' uses unknown transition ' + tr);
    }
    assert.equal(typeof m.captionStyle, 'string', key + '.captionStyle');
    assert.equal(typeof m.musicMood, 'string', key + '.musicMood');
  }
});

/* ---------- Mood detection ---------- */

test('detectMood: each keyword family maps to its mood', () => {
  const cases = [
    ['Happy BIRTHDAY to you!', 'birthday'],
    ['our anniversary, my love', 'romantic'],
    ['our wedding day video', 'romantic'],
    ['trip to the hills, a real vacation', 'travel'],
    ['a journey across the country', 'travel'],
    ["party tonight, let's celebrate", 'celebration'],
    ['congrats on the promotion!', 'celebration'],
    ['a calm peaceful slow evening', 'calm'],
    ['relax and unwind', 'calm'],
    ['fast energetic pump-up montage', 'fast'],
    ['quick cut video', 'fast'],
    ['just some random words', 'calm'],
  ];
  for (const [instruction, expected] of cases) {
    assert.equal(VE.detectMood(instruction), expected, JSON.stringify(instruction));
  }
});

test('detectMood: empty, null and undefined fall back to calm', () => {
  assert.equal(VE.detectMood(''), 'calm');
  assert.equal(VE.detectMood(null), 'calm');
  assert.equal(VE.detectMood(undefined), 'calm');
});

/* ---------- Template storyboard ---------- */

test('template storyboard: birthday instruction from 3 photos', () => {
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday to my best friend!', {});
  assert.equal(sb.mood, 'birthday');
  assert.equal(sb.shots.length, 3);
  assert.equal(sb.shots[0].transition, 'cut');
  const d = VE.MOODS.birthday.defaultShotMs;
  for (const shot of sb.shots) {
    assert.equal(shot.durationMs, d, 'photo shot uses the birthday defaultShotMs');
  }
  assert.equal(sb.totalMs, 3 * d);
  assert.equal(sb.aspect, '9:16');
  assert.equal(sb.music, null);
  assert.equal(typeof sb.id, 'string');
  assert.ok(sb.id.length > 0);
  assert.equal(typeof sb.title, 'string');
  assert.ok(sb.title.length > 0);
  assert.equal(sb.shots[0].mediaId, 'p1');
  assert.equal(sb.shots[0].kind, 'photo');
  assert.equal(sb.shots[1].mediaId, 'p2');
  assert.equal(sb.shots[2].mediaId, 'p3');
  for (const shot of sb.shots) {
    assert.equal(typeof shot.id, 'string');
    assert.ok(shot.id.length > 0);
    assert.equal(typeof shot.caption, 'string');
    assert.ok(shot.caption.length > 0, 'instruction-derived caption present');
    assert.ok(VE.MOVES.includes(shot.move), 'unknown move ' + shot.move);
    assert.ok(VE.TRANSITIONS.includes(shot.transition), 'unknown transition ' + shot.transition);
  }
});

test('template storyboard: null instruction still builds a calm storyboard', () => {
  const sb = VE.buildStoryboard(threePhotos(), null, {});
  assert.equal(sb.mood, 'calm');
  assert.equal(sb.shots.length, 3);
});

test('template storyboard: long video is trimmed to at most 2x defaultShotMs', () => {
  const d = VE.MOODS.calm.defaultShotMs;
  const sb = VE.buildStoryboard([video('v1', 20000)], 'a calm relaxing evening', {});
  assert.equal(sb.mood, 'calm');
  assert.equal(sb.shots.length, 1);
  assert.equal(sb.shots[0].kind, 'video');
  assert.equal(sb.shots[0].durationMs, Math.min(20000, 2 * d));
  assert.equal(sb.totalMs, sb.shots[0].durationMs);
});

test('template storyboard: short video is never stretched past 2x defaultShotMs', () => {
  const d = VE.MOODS.calm.defaultShotMs;
  const sb = VE.buildStoryboard([video('v1', 1000)], 'a calm relaxing evening', {});
  assert.equal(sb.shots.length, 1);
  assert.ok(sb.shots[0].durationMs <= 2 * d);
  assert.ok(sb.shots[0].durationMs > 0);
});

test('template storyboard: empty media returns ok:false with the exact error, no throw', () => {
  for (const bad of [[], null, undefined]) {
    let sb;
    assert.doesNotThrow(() => { sb = VE.buildStoryboard(bad, 'birthday', {}); });
    assert.equal(sb.ok, false);
    assert.equal(sb.error, 'Add at least one photo or clip first.');
  }
});

test('template storyboard: bad aspect falls back to 9:16, valid aspect and music pass through', () => {
  assert.equal(
    VE.buildStoryboard(threePhotos(), 'birthday', { aspect: '4:3' }).aspect,
    '9:16'
  );
  assert.equal(
    VE.buildStoryboard(threePhotos(), 'birthday', { aspect: '16:9' }).aspect,
    '16:9'
  );
  assert.equal(VE.buildStoryboard(threePhotos(), 'birthday', {}).aspect, '9:16');
  assert.equal(
    VE.buildStoryboard(threePhotos(), 'birthday', { music: 'song-1' }).music,
    'song-1'
  );
});

/* ---------- AI path ---------- */

test('AI path: fake engine returning a valid plan applies moves, transitions and captions', async () => {
  const plan = {
    shots: [
      { mediaId: 'p1', index: 0, durationMs: 2500, move: 'zoom-in', transition: 'fade', caption: 'AI caption one' },
      { mediaId: 'p2', index: 1, durationMs: 99999, move: 'pan-left', transition: 'slide', caption: 'AI caption two' },
      { mediaId: 'p3', index: 2, durationMs: 1800, move: 'spin', transition: 'melt', caption: 'AI caption three' },
    ],
  };
  const engine = { generateText: async () => JSON.stringify(plan) };
  const sb = await VE.buildStoryboardAsync(threePhotos(), 'Happy birthday!', { aiEngine: engine });
  assert.equal(sb.aiUsed, true);
  assert.equal(sb.shots.length, 3);
  assert.equal(sb.shots[0].move, 'zoom-in');
  // The AI plan asked for 'fade' on shot 0, but the first shot is always
  // a hard cut (same rule as the template path), so the plan's transition
  // is overridden there. The plan transition survives on later shots.
  assert.equal(sb.shots[0].transition, 'cut');
  assert.equal(sb.shots[0].caption, 'AI caption one');
  assert.equal(sb.shots[0].durationMs, 2500);
  assert.equal(sb.shots[1].transition, 'slide');
  assert.ok(sb.shots[1].durationMs <= 10000, 'AI duration is clamped, got ' + sb.shots[1].durationMs);
  assert.ok(sb.shots[1].durationMs > 0);
  assert.ok(
    VE.MOVES.includes(sb.shots[2].move) && sb.shots[2].move !== 'spin',
    'invalid AI move is replaced, got ' + sb.shots[2].move
  );
  assert.ok(
    VE.TRANSITIONS.includes(sb.shots[2].transition) && sb.shots[2].transition !== 'melt',
    'invalid AI transition is replaced, got ' + sb.shots[2].transition
  );
  assert.equal(sb.totalMs, sb.shots.reduce((sum, s) => sum + s.durationMs, 0));
});

test('AI path: throwing engine falls back to the template storyboard', async () => {
  const engine = { generateText: async () => { throw new Error('boom'); } };
  const sb = await VE.buildStoryboardAsync(threePhotos(), 'Happy birthday!', { aiEngine: engine });
  assert.equal(sb.fallbackUsed, true);
  assert.equal(sb.mood, 'birthday');
  assert.equal(sb.shots.length, 3);
  assert.equal(sb.totalMs, sb.shots.reduce((sum, s) => sum + s.durationMs, 0));
});

test('AI path: never-resolving engine falls back within a bounded time', async () => {
  const engine = { generateText: () => new Promise(() => {}) };
  const sb = await Promise.race([
    VE.buildStoryboardAsync(threePhotos(), 'Happy birthday!', { aiEngine: engine, aiTimeoutMs: 50 }),
    delay(5000).then(() => { throw new Error('buildStoryboardAsync hung past 5s'); }),
  ]);
  assert.equal(sb.fallbackUsed, true);
  assert.equal(sb.shots.length, 3);
});

test('AI path: bad JSON from the engine falls back to the template', async () => {
  const engine = { generateText: async () => 'not json {{{' };
  const sb = await VE.buildStoryboardAsync(threePhotos(), 'travel trip', { aiEngine: engine });
  assert.equal(sb.fallbackUsed, true);
  assert.equal(sb.mood, 'travel');
  assert.equal(sb.shots.length, 3);
});

test('AI path: no engine at all falls back to the template', async () => {
  const sb = await VE.buildStoryboardAsync(threePhotos(), 'Happy birthday!', {});
  assert.equal(sb.fallbackUsed, true);
  assert.equal(sb.mood, 'birthday');
  assert.equal(sb.shots.length, 3);
});

test('AI path: getAiPlugin returning a throwing engine falls back', async () => {
  const sb = await VE.buildStoryboardAsync(threePhotos(), 'Happy birthday!', {
    getAiPlugin: () => ({ generateText: async () => { throw new Error('nope'); } }),
  });
  assert.equal(sb.fallbackUsed, true);
  assert.equal(sb.shots.length, 3);
});

test('AI path: empty media rejects and never resolves to a storyboard', async () => {
  await assert.rejects(VE.buildStoryboardAsync([], 'birthday', {}));
  await assert.rejects(VE.buildStoryboardAsync([], 'birthday', {
    aiEngine: { generateText: async () => '{}' },
  }));
});

/* ---------- Keyframes ---------- */

test('keyframes: zoom-in scales 1.0 to 1.25', () => {
  const shot = { move: 'zoom-in' };
  closeTo(VE.moveKeyframes(shot, 0).scale, 1.0, 'zoom-in t=0 scale');
  closeTo(VE.moveKeyframes(shot, 0.5).scale, 1.125, 'zoom-in t=0.5 scale');
  closeTo(VE.moveKeyframes(shot, 1).scale, 1.25, 'zoom-in t=1 scale');
  closeTo(VE.moveKeyframes(shot, 0.5).translateX, 0, 'zoom-in translateX');
  closeTo(VE.moveKeyframes(shot, 0.5).translateY, 0, 'zoom-in translateY');
});

test('keyframes: zoom-out reverses zoom-in', () => {
  const shot = { move: 'zoom-out' };
  closeTo(VE.moveKeyframes(shot, 0).scale, 1.25, 'zoom-out t=0 scale');
  closeTo(VE.moveKeyframes(shot, 0.5).scale, 1.125, 'zoom-out t=0.5 scale');
  closeTo(VE.moveKeyframes(shot, 1).scale, 1.0, 'zoom-out t=1 scale');
});

test('keyframes: pan-left and pan-right move in opposite directions at scale 1.15', () => {
  const left = { move: 'pan-left' };
  closeTo(VE.moveKeyframes(left, 0).translateX, 0.06, 'pan-left t=0');
  closeTo(VE.moveKeyframes(left, 0.5).translateX, 0, 'pan-left t=0.5');
  closeTo(VE.moveKeyframes(left, 1).translateX, -0.06, 'pan-left t=1');
  closeTo(VE.moveKeyframes(left, 0.5).scale, 1.15, 'pan-left scale');
  const right = { move: 'pan-right' };
  closeTo(VE.moveKeyframes(right, 0).translateX, -0.06, 'pan-right t=0');
  closeTo(VE.moveKeyframes(right, 0.5).translateX, 0, 'pan-right t=0.5');
  closeTo(VE.moveKeyframes(right, 1).translateX, 0.06, 'pan-right t=1');
  closeTo(VE.moveKeyframes(right, 0.5).scale, 1.15, 'pan-right scale');
});

test('keyframes: dolly scales to 1.4 and drifts up', () => {
  const shot = { move: 'dolly' };
  closeTo(VE.moveKeyframes(shot, 0).scale, 1.0, 'dolly t=0 scale');
  closeTo(VE.moveKeyframes(shot, 0.5).scale, 1.2, 'dolly t=0.5 scale');
  closeTo(VE.moveKeyframes(shot, 1).scale, 1.4, 'dolly t=1 scale');
  closeTo(VE.moveKeyframes(shot, 0).translateY, 0, 'dolly t=0 translateY');
  closeTo(VE.moveKeyframes(shot, 0.5).translateY, -0.015, 'dolly t=0.5 translateY');
  closeTo(VE.moveKeyframes(shot, 1).translateY, -0.03, 'dolly t=1 translateY');
});

test('keyframes: none and unknown moves are the identity, and t is clamped to [0,1]', () => {
  assert.deepEqual(VE.moveKeyframes({ move: 'none' }, 0.5), { scale: 1, translateX: 0, translateY: 0 });
  assert.deepEqual(VE.moveKeyframes({ move: 'spin' }, 0.5), { scale: 1, translateX: 0, translateY: 0 });
  assert.deepEqual(VE.moveKeyframes({ move: 'zoom-in' }, -0.5), VE.moveKeyframes({ move: 'zoom-in' }, 0));
  assert.deepEqual(VE.moveKeyframes({ move: 'zoom-in' }, 2), VE.moveKeyframes({ move: 'zoom-in' }, 1));
});

/* ---------- Manual editor ---------- */

function editorWithMixedMedia() {
  const sb = VE.buildStoryboard(
    [photo('p1'), video('v1', 12000), photo('p2')],
    'a calm evening',
    {}
  );
  return { sb: sb, ed: VE.createEditor(sb) };
}

test('editor: trimShot trims a video and records trim bounds', () => {
  const { ed } = editorWithMixedMedia();
  const vid = ed.getStoryboard().shots.find((s) => s.kind === 'video');
  assert.equal(ed.trimShot(vid.id, 500, 2500), true);
  const after = ed.getStoryboard().shots.find((s) => s.id === vid.id);
  assert.equal(after.durationMs, 2000);
  assert.equal(after.trimStartMs, 500);
  assert.equal(after.trimEndMs, 2500);
});

test('editor: trimShot clamps the resulting duration to 300–10000', () => {
  const { ed } = editorWithMixedMedia();
  const vid = ed.getStoryboard().shots.find((s) => s.kind === 'video');
  assert.equal(ed.trimShot(vid.id, 0, 20000), true);
  assert.equal(ed.getStoryboard().shots.find((s) => s.id === vid.id).durationMs, 10000);
  assert.equal(ed.trimShot(vid.id, 1000, 1200), true);
  assert.equal(ed.getStoryboard().shots.find((s) => s.id === vid.id).durationMs, 300);
});

test('editor: trimShot on a photo returns false and changes nothing', () => {
  const { ed } = editorWithMixedMedia();
  const before = ed.getStoryboard();
  const ph = before.shots.find((s) => s.kind === 'photo');
  assert.equal(ed.trimShot(ph.id, 0, 1000), false);
  assert.deepEqual(ed.getStoryboard(), before);
});

test('editor: moveShot reorders and clamps the target index', () => {
  const { ed } = editorWithMixedMedia();
  const before = ed.getStoryboard().shots.map((s) => s.id);
  assert.equal(ed.moveShot(before[0], 99), true);
  const after = ed.getStoryboard().shots.map((s) => s.id);
  assert.equal(after[after.length - 1], before[0]);
  assert.equal(ed.moveShot(before[0], -5), true);
  assert.equal(ed.getStoryboard().shots[0].id, before[0]);
});

test('editor: setShotDuration clamps to 500–10000 and recomputes totalMs', () => {
  const { ed } = editorWithMixedMedia();
  const id = ed.getStoryboard().shots[0].id;
  assert.equal(ed.setShotDuration(id, 20000), true);
  assert.equal(ed.getStoryboard().shots[0].durationMs, 10000);
  assert.equal(ed.setShotDuration(id, 100), true);
  assert.equal(ed.getStoryboard().shots[0].durationMs, 500);
  const sb = ed.getStoryboard();
  assert.equal(sb.totalMs, sb.shots.reduce((sum, s) => sum + s.durationMs, 0));
});

test('editor: invalid transition, move and aspect return false and leave the storyboard unchanged', () => {
  const { ed } = editorWithMixedMedia();
  const before = ed.getStoryboard();
  const id = before.shots[0].id;
  assert.equal(ed.setShotTransition(id, 'melt'), false);
  assert.equal(ed.setShotMove(id, 'spin'), false);
  assert.equal(ed.setAspect('4:3'), false);
  assert.deepEqual(ed.getStoryboard(), before);
  assert.equal(ed.setShotTransition(id, 'fade'), true);
  assert.equal(ed.getStoryboard().shots[0].transition, 'fade');
  assert.equal(ed.setShotMove(id, 'zoom-in'), true);
  assert.equal(ed.getStoryboard().shots[0].move, 'zoom-in');
  assert.equal(ed.setAspect('1:1'), true);
  assert.equal(ed.getStoryboard().aspect, '1:1');
});

test('editor: mutators on an unknown shot id return false', () => {
  const { ed } = editorWithMixedMedia();
  assert.equal(ed.setShotDuration('no-such-id', 1000), false);
  assert.equal(ed.setShotTransition('no-such-id', 'fade'), false);
  assert.equal(ed.setShotMove('no-such-id', 'zoom-in'), false);
  assert.equal(ed.setShotCaption('no-such-id', 'hi'), false);
  assert.equal(ed.trimShot('no-such-id', 0, 1000), false);
  assert.equal(ed.moveShot('no-such-id', 0), false);
  assert.equal(ed.removeShot('no-such-id'), false);
});

test('editor: setShotCaption truncates at 120 chars', () => {
  const { ed } = editorWithMixedMedia();
  const id = ed.getStoryboard().shots[0].id;
  assert.equal(ed.setShotCaption(id, 'x'.repeat(200)), true);
  const caption = ed.getStoryboard().shots[0].caption;
  assert.equal(caption.length, 120);
  assert.equal(caption, 'x'.repeat(120));
});

test('editor: removeShot refuses to remove the last shot', () => {
  const { ed } = editorWithMixedMedia();
  assert.equal(ed.getStoryboard().shots.length, 3);
  assert.equal(ed.removeShot(ed.getStoryboard().shots[0].id), true);
  assert.equal(ed.getStoryboard().shots.length, 2);
  assert.equal(ed.removeShot(ed.getStoryboard().shots[0].id), true);
  assert.equal(ed.getStoryboard().shots.length, 1);
  assert.equal(ed.removeShot(ed.getStoryboard().shots[0].id), false);
  assert.equal(ed.getStoryboard().shots.length, 1);
});

test('editor: getStoryboard returns a deep copy', () => {
  const { ed } = editorWithMixedMedia();
  const copy = ed.getStoryboard();
  copy.shots[0].caption = 'tampered';
  copy.shots.push({
    id: 'fake', mediaId: 'fake', kind: 'photo', src: '',
    durationMs: 1, move: 'none', transition: 'cut', caption: '',
  });
  copy.title = 'tampered';
  const fresh = ed.getStoryboard();
  assert.notEqual(fresh.shots[0].caption, 'tampered');
  assert.equal(fresh.shots.length, 3);
  assert.notEqual(fresh.title, 'tampered');
});

test('editor: setMusic stores a { name, src } music object and clears it with null', () => {
  const { ed } = editorWithMixedMedia();
  // The module (and the native plugin input contract) take music as a
  // { name, src } object, not a bare string — a string returns false.
  assert.equal(ed.setMusic('song-9'), false);
  assert.equal(ed.setMusic({ name: 'song-9', src: 'song-9.mp3' }), true);
  assert.deepEqual(ed.getStoryboard().music, { name: 'song-9', src: 'song-9.mp3' });
  assert.equal(ed.setMusic(null), true);
  assert.equal(ed.getStoryboard().music, null);
});

/* ---------- Validation ---------- */

test('validateStoryboard: a built storyboard passes, broken ones fail', () => {
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  const good = VE.validateStoryboard(sb);
  assert.equal(good.ok, true);
  assert.deepEqual(good.errors, []);
  for (const bad of [null, undefined, {}, { shots: [] }]) {
    const result = VE.validateStoryboard(bad);
    assert.equal(result.ok, false, 'expected failure for ' + JSON.stringify(bad));
    assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
  }
  assert.equal(VE.validateStoryboard(Object.assign({}, sb, { aspect: '4:3' })).ok, false);
  const badMove = Object.assign({}, sb, {
    shots: [Object.assign({}, sb.shots[0], { move: 'spin' })].concat(sb.shots.slice(1)),
  });
  assert.equal(VE.validateStoryboard(badMove).ok, false);
});

/* ---------- Export seam ---------- */

test('export: native plugin success resolves with the export fields', async (t) => {
  const exported = {
    fileName: 'ksri-video-1.mp4',
    path: '/storage/ksri-video-1.mp4',
    uri: 'file:///storage/ksri-video-1.mp4',
    durationMs: 9000,
  };
  installCapacitor({ KsriVideoExport: { export: async () => exported } });
  t.after(removeCapacitor);
  assert.equal(VE.videoExportAvailable(), true);
  assert.ok(VE.getVideoExportPlugin());
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  const out = await VE.exportStoryboard(sb, {});
  assert.equal(out.fileName, 'ksri-video-1.mp4');
  assert.equal(out.path, '/storage/ksri-video-1.mp4');
  assert.equal(out.uri, 'file:///storage/ksri-video-1.mp4');
  assert.equal(out.durationMs, 9000);
});

test('export: plugin failure rejects with a plain message', async (t) => {
  installCapacitor({
    KsriVideoExport: { export: async () => { throw new Error('native export failed'); } },
  });
  t.after(removeCapacitor);
  assert.equal(VE.videoExportAvailable(), true);
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  await assert.rejects(VE.exportStoryboard(sb, {}), (err) => {
    assert.equal(typeof err.message, 'string');
    assert.ok(err.message.length > 0);
    return true;
  });
});

test('export: already-prefixed native failure is shown exactly once', async (t) => {
  installCapacitor({
    KsriVideoExport: { export: async () => { throw new Error('Export failed: Asset loader error'); } },
  });
  t.after(removeCapacitor);
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  await assert.rejects(VE.exportStoryboard(sb, {}), (err) => {
    assert.equal(err.message, 'Export failed: Asset loader error');
    assert.ok(!err.message.includes('Export failed: Export failed:'));
    return true;
  });
});

test('export: unprefixed native failure gains the prefix exactly once', async (t) => {
  installCapacitor({
    KsriVideoExport: { export: async () => { throw new Error('native export failed'); } },
  });
  t.after(removeCapacitor);
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  await assert.rejects(VE.exportStoryboard(sb, {}), (err) => {
    assert.equal(err.message, 'Export failed: native export failed');
    return true;
  });
});

test('export: skipped shots pass through the mapped result', async (t) => {
  const exported = {
    fileName: 'ksri-story-1.mp4',
    path: '/storage/ksri-story-1.mp4',
    uri: 'file:///storage/ksri-story-1.mp4',
    durationMs: 9000,
    skippedShots: [{ index: 2, kind: 'photo', reason: 'photo could not be decoded' }],
  };
  installCapacitor({ KsriVideoExport: { export: async () => exported } });
  t.after(removeCapacitor);
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  const out = await VE.exportStoryboard(sb, {});
  assert.equal(out.skippedShots.length, 1);
  assert.equal(out.skippedShots[0].reason, 'photo could not be decoded');
});

test('export: no Capacitor at all rejects with code no-plugin and the exact web message', async () => {
  removeCapacitor();
  assert.equal(VE.videoExportAvailable(), false);
  assert.ok(!VE.getVideoExportPlugin());
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  await assert.rejects(VE.exportStoryboard(sb, {}), (err) => {
    assert.equal(err.code, 'no-plugin');
    assert.equal(
      err.message,
      'Video export needs the installed app — preview only on the web.'
    );
    return true;
  });
});

test('export: Capacitor without the plugin also rejects with no-plugin', async (t) => {
  installCapacitor({});
  t.after(removeCapacitor);
  assert.equal(VE.videoExportAvailable(), false);
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  await assert.rejects(VE.exportStoryboard(sb, {}), (err) => {
    assert.equal(err.code, 'no-plugin');
    return true;
  });
});

test('export: invalid storyboard rejects', async () => {
  removeCapacitor();
  await assert.rejects(VE.exportStoryboard(null, {}));
  await assert.rejects(VE.exportStoryboard({ shots: [] }, {}));
  await assert.rejects(
    VE.exportStoryboard({ ok: false, error: 'Add at least one photo or clip first.' }, {})
  );
});

/* ---------- Send + preview ---------- */

test('prepareSendToChat: full export result maps to a chat send payload', () => {
  const out = VE.prepareSendToChat({
    fileName: 'ksri-video-1.mp4',
    path: '/storage/ksri-video-1.mp4',
    uri: 'file:///storage/ksri-video-1.mp4',
    durationMs: 9000,
  });
  assert.equal(out.fileName, 'ksri-video-1.mp4');
  assert.equal(typeof out.filePath, 'string');
  assert.ok(out.filePath.includes('ksri-video-1.mp4'));
  assert.equal(out.mimeType, 'video/mp4');
});

test('prepareSendToChat: empty input returns null', () => {
  assert.equal(VE.prepareSendToChat(null), null);
  assert.equal(VE.prepareSendToChat(undefined), null);
  assert.equal(VE.prepareSendToChat({}), null);
});

test('previewStoryboard: no DOM returns null and never throws', () => {
  const sb = VE.buildStoryboard(threePhotos(), 'Happy birthday!', {});
  assert.equal(VE.previewStoryboard(sb, null), null);
  assert.equal(VE.previewStoryboard(sb), null);
  assert.doesNotThrow(() => VE.previewStoryboard(null, null));
});
