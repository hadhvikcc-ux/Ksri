# Learning data lazy load (caretaker, 2026-12-20)

`learning-content.js` + `learning-course.js` + `c2-stories.js` are
~637 KB of pure data. They used to load synchronously in
`index.html` before `app.js`, so every cold start parsed them
before the chat list could appear, even when Learning was never
opened.

Now they load on first need via `ensureLearningData()` in
`www/app.js`, which injects the three bundled `www` scripts and
caches one shared promise. Loading is from the app's own files, so
it stays fully offline; a failure shows a truthful error with a
Retry button in the hub and clears the cached promise so a later
tap can retry.

Entry points covered:

- Learning hub (`openLearningHub`): loading state, then render;
  `renderLearningHub` itself guards on `learningDataReady()`.
- Daily-word notification tap (`openDailyWord`): same load+render.
- Daily-word scheduling (`refreshDailyWordSchedule`): awaits the
  data before planning notifications.
- Home-screen widget (`syncWidgetData`): today's word is cached in
  `localStorage` under `ksri_widget_word` with its date key, so
  repeat opens the same day skip the parse entirely; a stale cache
  keeps yesterday's word on the widget until the async load lands
  and re-syncs — the widget is never blanked.
- Practice pool (`practiceItems`): a pool built before the data
  arrives (extras only) is never cached, and a successful load
  clears any stale pool.

`learning-practice.js` (the small engine, ~36 KB) stays eager:
the Learn-button dot and streak read it at startup.

Phone proof needed: cold start to chats; open Learn (brief
loading, then full hub incl. course + C2 Stories); daily-word tap;
widget word after midnight / first open of the day.
