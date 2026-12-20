/* ============================================================
   Ksri Learning dictation + guided writing
   — www/learning-dictation.js (docs/LEARNING_DICTATION.md)

   Two self-contained exercises for the Learning hub:

   1. DICTATION. The coordinator passes sentences (lesson
      dialogue lines, conversation lines, story sentences —
      collectSentences() below builds them from the real
      Learning data shapes). One sentence is picked, its text
      is hidden, Listen speaks it through an INJECTED speak
      function (coordinator passes speakLearningText, so the
      native-TTS-first fallback order stays in app.js), the
      learner types what they heard, and Check shows an exact
      word-by-word diff with a score.
      - Scoring is plain string comparison, nothing smarter:
        words are compared after normalising case and
        punctuation (COPY.normalizeNote states this in the UI).
        No AI, no speech recognition, no pronunciation or
        grammar judgement — the same honesty rule as
        learning-record.js.
      - Score = correct words / max(expected words, typed
        words), so missing AND extra words both count against
        the score. Alignment is a longest-common-subsequence
        diff, so one missing word does not mark every later
        word wrong.
      - Reveal shows the sentence; a revealed attempt still
        diffs honestly but does not update the best score.
      - Progress (attempts, best score per sentence, totals)
        lives in localStorage under ksri_dictation_v1, its own
        key: course progress (ksri_learning_progress) and
        record-and-compare keys are never touched.

   2. GUIDED WRITING. ~24 authored prompts across the
      Module 11 (Advanced Writing) themes — email, formal
      requests, reports, proposals, complaints, meeting
      follow-ups, CV/cover letter, academic essay, concise
      writing, editing. Each prompt gives an audience, a
      target length and a structure to follow, plus a
      self-check checklist (structure, linking words, tense,
      punctuation…). Drafts and checklist ticks auto-save
      on this phone (same ksri_dictation_v1 key). There is
      NO AI judgement of the writing and the UI says so:
      Ksri counts words and saves the draft; the checklist
      is the learner checking their own work.

   Wiring: mount(container, opts) renders into a coordinator-
   owned element and wires its own delegated click/input/
   change listeners INSIDE that container (data-action
   attributes; no inline onclick, no app globals needed
   beyond the injected speak). Render helpers are also
   exported as pure HTML-string functions.

   IMPORTANT integration note: speakLearningText() calls
   renderLearningHub() when speech starts and ends. If this
   module is mounted inside #learning-screen, that re-render
   would replace the container and wipe the typed attempt.
   Mount it in its own overlay/screen element outside
   #learning-screen (the channels.js overlay pattern), or
   keep the returned controller and call controller.attach(el)
   after each hub render to re-render the same state
   (including the typed text) into the new element. Drafts
   and progress are persisted either way. See
   docs/LEARNING_DICTATION.md.

   Sentence sources are lazy-loaded Learning data
   (docs/LEARNING_LAZY_LOAD.md): the coordinator must
   ensureLearningData() before collectSentences(), or pass
   sentences it already has. This module itself is small and
   can load eagerly before app.js like learning-record.js,
   or be injected on first open like maths.js.

   Browser:  window.KsriDictation
   Node:     const D = require('./learning-dictation.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_dictation_v1';
  var MIN_WORDS = 3;
  var MAX_WORDS = 35;
  var MAX_DRAFT_CHARS = 20000;
  var MAX_DIFF_WORDS = 200;

  var COPY = {
    dictationTitle: 'Dictation',
    dictationBlurb: 'Listen to a sentence, type what you hear, ' +
      'then check it word by word.',
    writingTitle: 'Guided writing',
    writingBlurb: 'Short writing tasks from Module 11 themes, ' +
      'with a structure to follow and a checklist to check ' +
      'your own work.',
    normalizeNote: 'Checking ignores capital letters and ' +
      'punctuation — including apostrophes and hyphens — so ' +
      '"Friday.", "friday", "don\'t" and "dont" count as the ' +
      'same word. Spelling and word choice must match exactly.',
    noAiNote: 'Ksri does not judge your writing — there is no ' +
      'AI marking. It counts your words, saves your draft on ' +
      'this phone, and the checklist is you checking your ' +
      'own work.',
    draftSaved: 'Draft saved on this phone.',
    hiddenNote: 'The sentence is hidden. Tap Listen, then ' +
      'type exactly what you hear.',
    noSentences: 'No dictation sentences are loaded yet. Open ' +
      'Learning once so the lesson content loads, then try again.',
    noAudio: 'Audio is not available on this device, so this ' +
      'sentence cannot be played. Reveal it to read instead.',
    revealedNote: 'You revealed this sentence, so this attempt ' +
      'does not count towards your best score.',
    diffLegend: 'Green = correct · red = missing or wrong · ' +
      'struck-through = extra word you typed.'
  };

  /* Self-check checklist for guided writing. Ids are stored in
     drafts, so keep them stable. */
  var CHECKLIST = [
    { id: 'purpose', label: 'Purpose is clear in the first two lines' },
    { id: 'structure', label: 'Structure follows the plan (opening, body, closing)' },
    { id: 'linking', label: 'Linking words join the ideas (however, therefore, first…)' },
    { id: 'tense', label: 'Tenses are consistent and correct' },
    { id: 'sentences', label: 'Each sentence is complete and not too long' },
    { id: 'punctuation', label: 'Punctuation and capital letters checked' },
    { id: 'spelling', label: 'Spelling checked, names and numbers double-checked' },
    { id: 'closing', label: 'Closing gives a clear next step or ending' },
    { id: 'read-aloud', label: 'Read it aloud once and fixed anything that sounded wrong' }
  ];

  /* Authored prompts, two–three per Module 11 lesson theme.
     lessonId ties each prompt back to its course lesson. */
  var PROMPTS = [
    { id: 'gw-email-leave', theme: 'Professional email', lessonId: 'c1-write-email-structure',
      title: 'Email asking for leave', audience: 'Your manager',
      prompt: 'Write an email asking for three days of leave next month. Give the dates, the reason in one line, and who will cover your work.',
      targetWords: [80, 120],
      structure: ['Subject line with the dates', 'Greeting and purpose in the first line', 'Dates, reason, cover plan', 'Polite closing and sign-off'] },
    { id: 'gw-email-delay', theme: 'Professional email', lessonId: 'c1-write-email-structure',
      title: 'Email about a delay', audience: 'A client waiting for a delivery',
      prompt: 'A delivery will be two days late. Write an email that apologises once, explains briefly, and gives the new date and what you are doing about it.',
      targetWords: [80, 130],
      structure: ['Subject line naming the order', 'Apology and new date first', 'Short reason, no excuses', 'What happens next, closing'] },
    { id: 'gw-email-intro', theme: 'Professional email', lessonId: 'c1-write-email-structure',
      title: 'Introduce yourself by email', audience: 'A new team you are joining',
      prompt: 'Introduce yourself to a new team: who you are, what you will work on, and one thing you are looking forward to.',
      targetWords: [70, 110],
      structure: ['Subject line', 'Who you are and your role', 'What you will work on', 'Friendly closing'] },
    { id: 'gw-request-extension', theme: 'Formal requests', lessonId: 'c1-write-formal-requests',
      title: 'Request a deadline extension', audience: 'Your manager',
      prompt: 'Ask formally for a one-week extension on a report. Explain what is done, what remains, and the exact new date you propose.',
      targetWords: [90, 140],
      structure: ['Purpose in the first line', 'Progress so far', 'Reason and proposed date', 'Thank them and close'] },
    { id: 'gw-request-meeting', theme: 'Formal requests', lessonId: 'c1-write-formal-requests',
      title: 'Request a meeting', audience: 'A senior colleague in another department',
      prompt: 'Request a 30-minute meeting to discuss a shared project. Offer two possible times and say what you will bring.',
      targetWords: [70, 110],
      structure: ['Purpose and length', 'Two time options', 'What you will prepare', 'Polite closing'] },
    { id: 'gw-request-information', theme: 'Formal requests', lessonId: 'c1-write-formal-requests',
      title: 'Request information politely', audience: 'A company whose course you want to join',
      prompt: 'Ask a training company for course dates, fees, and whether a certificate is included. Keep it formal and specific.',
      targetWords: [70, 110],
      structure: ['Who you are, briefly', 'Your three questions, clearly listed', 'When you need the answer', 'Closing'] },
    { id: 'gw-report-progress', theme: 'Reports', lessonId: 'c1-write-reports',
      title: 'Weekly progress report', audience: 'Your manager',
      prompt: 'Write a short weekly report: what was finished, what is in progress, one problem and how you are handling it.',
      targetWords: [120, 180],
      structure: ['Headline summary', 'Done / in progress', 'Problem and action', 'Plan for next week'] },
    { id: 'gw-report-findings', theme: 'Reports', lessonId: 'c1-write-reports',
      title: 'Report your findings', audience: 'Your team',
      prompt: 'You surveyed 50 customers about a new feature. Invent simple results and write a report with findings first, then your recommendation.',
      targetWords: [130, 200],
      structure: ['Purpose in one line', 'Main findings with numbers', 'What the findings mean', 'Recommendation'] },
    { id: 'gw-report-incident', theme: 'Reports', lessonId: 'c1-write-reports',
      title: 'Incident report', audience: 'Your department head',
      prompt: 'A system was down for two hours yesterday. Write a factual report: what happened, the effect, the cause, and steps to prevent it.',
      targetWords: [120, 180],
      structure: ['What and when', 'Effect on work', 'Cause', 'Prevention steps'] },
    { id: 'gw-proposal-training', theme: 'Proposals', lessonId: 'c1-write-proposals',
      title: 'Propose a training session', audience: 'Your manager',
      prompt: 'Propose a half-day training session for your team. Cover the problem it solves, the plan, the cost in time, and the benefit.',
      targetWords: [140, 200],
      structure: ['The problem', 'Your proposal', 'Cost and timing', 'Benefit and next step'] },
    { id: 'gw-proposal-tool', theme: 'Proposals', lessonId: 'c1-write-proposals',
      title: 'Propose a new tool', audience: 'A client or your team lead',
      prompt: 'Propose switching one everyday tool your team uses. Compare the old and new fairly, including one drawback of your own idea.',
      targetWords: [140, 200],
      structure: ['Current situation', 'Proposal and comparison', 'One honest drawback', 'Recommendation'] },
    { id: 'gw-complaint-product', theme: 'Complaints', lessonId: 'c1-write-complaints',
      title: 'Complain about a faulty product', audience: 'A store’s customer service',
      prompt: 'A washing machine arrived damaged. Write a firm but polite complaint: facts, dates, what you want (repair, replacement or refund), and a reply deadline.',
      targetWords: [100, 150],
      structure: ['What you bought and when', 'The problem, with facts', 'What you want', 'Deadline and closing'] },
    { id: 'gw-complaint-service', theme: 'Complaints', lessonId: 'c1-write-complaints',
      title: 'Complain about poor service', audience: 'A hotel or restaurant manager',
      prompt: 'Describe a disappointing visit without exaggerating. Say what went wrong, what staff did, and what would put it right.',
      targetWords: [100, 150],
      structure: ['When and where', 'What happened, in order', 'Effect on you', 'What you are asking for'] },
    { id: 'gw-followup-meeting', theme: 'Meeting follow-ups', lessonId: 'c1-write-meeting-follow-ups',
      title: 'Meeting follow-up email', audience: 'Everyone who attended',
      prompt: 'Write the follow-up for a project meeting: decisions made, who owns each action, and the deadlines. Invent the details.',
      targetWords: [90, 140],
      structure: ['Thank attendees, one-line summary', 'Decisions', 'Actions with owners and dates', 'Next meeting'] },
    { id: 'gw-followup-interview', theme: 'Meeting follow-ups', lessonId: 'c1-write-meeting-follow-ups',
      title: 'Thank-you after an interview', audience: 'The interviewer',
      prompt: 'Thank the interviewer, mention one specific thing from the conversation, and restate briefly why you fit the role.',
      targetWords: [70, 110],
      structure: ['Thank them for their time', 'One specific detail', 'Your fit, in two lines', 'Polite closing'] },
    { id: 'gw-cover-letter', theme: 'CV & cover letter', lessonId: 'c1-write-cv-cover-letter',
      title: 'Cover letter opening', audience: 'A hiring manager',
      prompt: 'Write the opening half of a cover letter for a job you want: the role, your strongest matching experience, and one result with a number.',
      targetWords: [100, 150],
      structure: ['Role you are applying for', 'Strongest matching experience', 'One result with a number', 'Why this company'] },
    { id: 'gw-cv-summary', theme: 'CV & cover letter', lessonId: 'c1-write-cv-cover-letter',
      title: 'CV profile summary', audience: 'An employer scanning your CV',
      prompt: 'Write a three-to-four sentence profile summary: your field, years of experience, two strengths, and what you are looking for.',
      targetWords: [40, 70],
      structure: ['Field and experience', 'Two strengths with proof', 'What you want next'] },
    { id: 'gw-essay-remote', theme: 'Academic essay', lessonId: 'c1-write-academic-tone',
      title: 'Essay: remote work', audience: 'An academic reader',
      prompt: '“Remote work makes teams more productive.” Discuss both sides and give your view, in a formal academic tone.',
      targetWords: [180, 250],
      structure: ['Introduction with your position', 'Arguments for, with examples', 'Counterargument and reply', 'Conclusion'] },
    { id: 'gw-essay-technology', theme: 'Academic essay', lessonId: 'c1-write-academic-tone',
      title: 'Essay: technology in education', audience: 'An academic reader',
      prompt: '“Technology has improved education more than it has harmed it.” Discuss both sides and give your view.',
      targetWords: [180, 250],
      structure: ['Introduction with your position', 'Benefits, with examples', 'Harms and reply', 'Conclusion'] },
    { id: 'gw-essay-city', theme: 'Academic essay', lessonId: 'c1-write-academic-tone',
      title: 'Essay: city or countryside', audience: 'An academic reader',
      prompt: 'Compare living in a large city with living in a small town. End with a clear, supported opinion.',
      targetWords: [180, 250],
      structure: ['Introduction', 'City: advantages and costs', 'Small town: advantages and costs', 'Opinion and conclusion'] },
    { id: 'gw-concise-summary', theme: 'Concise writing', lessonId: 'c1-write-concise-writing',
      title: 'Summarise in 50 words', audience: 'A busy manager',
      prompt: 'Invent a long update about a project (in your head), then write only the 50-word version: status, risk, decision needed.',
      targetWords: [40, 60],
      structure: ['Status in one sentence', 'Main risk', 'Decision needed and by when'] },
    { id: 'gw-concise-instructions', theme: 'Concise writing', lessonId: 'c1-write-concise-writing',
      title: 'Clear instructions', audience: 'A new colleague',
      prompt: 'Write short instructions for a task you know well (for example, booking a meeting room). Number the steps; one action per step.',
      targetWords: [60, 100],
      structure: ['One-line purpose', 'Numbered steps, one action each', 'What to do if it goes wrong'] },
    { id: 'gw-editing-rewrite', theme: 'Editing your writing', lessonId: 'c1-write-editing',
      title: 'Rewrite it better', audience: 'Yourself, as your own editor',
      prompt: 'Write a deliberately rough paragraph about your day, then below it write the edited version: shorter sentences, stronger verbs, no repeated words.',
      targetWords: [100, 160],
      structure: ['Rough paragraph', 'Edited version', 'One line: what you changed and why'] },
    { id: 'gw-editing-formal', theme: 'Editing your writing', lessonId: 'c1-write-editing',
      title: 'Make it formal', audience: 'A formal reader',
      prompt: 'Write a casual message to a friend about changing a plan, then rewrite the same message formally for a manager. Keep the facts identical.',
      targetWords: [90, 140],
      structure: ['Casual version', 'Formal version', 'One line: what changed'] }
  ];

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
  function ic(name) {
    return (global && typeof global.ic === 'function') ? global.ic(name) : '';
  }

  function wordCount(text) {
    var words = str(text).trim().split(/\s+/).filter(Boolean);
    return str(text).trim() ? words.length : 0;
  }

  /* Normalisation for comparison, stated in COPY.normalizeNote:
     lower-case and punctuation removed, apostrophes included
     ("don't" = "dont", "it's" = "its" — a stated trade-off of
     ignoring punctuation). Hyphenated words are split by
     tokenize, so "well-known" = "well known". */
  function normalizeWord(word) {
    return str(word).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /* Display words with their normalised form; hyphenated words
     become separate tokens and pure-punctuation tokens (a lone
     dash, quotes) are dropped. */
  function tokenize(text) {
    var out = [];
    str(text).split(/\s+/).filter(Boolean).forEach(function (w) {
      w.split('-').forEach(function (part) {
        var norm = normalizeWord(part);
        if (norm) out.push({ display: part, norm: norm });
      });
    });
    return out;
  }

  /* Exact word-by-word diff via LCS alignment.
     Returns { words: [{status, expected, typed}], correct,
     expectedCount, typedCount, scorePct } where status is
     'correct' | 'wrong' | 'missing' | 'extra'. A missing word
     immediately followed by an extra word is reported as one
     'wrong' pair (a substitution), which is how a learner
     reads it. Score penalises both missing and extra words:
     correct / max(expected, typed). */
  function diffWords(expectedText, typedText) {
    var exp = tokenize(expectedText).slice(0, MAX_DIFF_WORDS);
    var typ = tokenize(typedText).slice(0, MAX_DIFF_WORDS);
    var n = exp.length, m = typ.length;
    /* dp[i][j] = LCS length of exp[i..], typ[j..] */
    var dp = [];
    var i, j;
    for (i = 0; i <= n; i++) { dp.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--) {
      for (j = m - 1; j >= 0; j--) {
        dp[i][j] = exp[i].norm === typ[j].norm
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    var ops = [];
    i = 0; j = 0;
    while (i < n && j < m) {
      if (exp[i].norm === typ[j].norm) {
        ops.push({ status: 'correct', expected: exp[i].display, typed: typ[j].display });
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ status: 'missing', expected: exp[i].display, typed: '' });
        i++;
      } else {
        ops.push({ status: 'extra', expected: '', typed: typ[j].display });
        j++;
      }
    }
    while (i < n) { ops.push({ status: 'missing', expected: exp[i].display, typed: '' }); i++; }
    while (j < m) { ops.push({ status: 'extra', expected: '', typed: typ[j].display }); j++; }
    /* Merge missing+extra (either order) into substitutions. */
    var words = [];
    for (var k = 0; k < ops.length; k++) {
      var a = ops[k], b = ops[k + 1];
      if (b && ((a.status === 'missing' && b.status === 'extra') ||
                (a.status === 'extra' && b.status === 'missing'))) {
        words.push({
          status: 'wrong',
          expected: a.status === 'missing' ? a.expected : b.expected,
          typed: a.status === 'extra' ? a.typed : b.typed
        });
        k++;
      } else {
        words.push(a);
      }
    }
    var correct = words.filter(function (w) { return w.status === 'correct'; }).length;
    var denom = Math.max(n, m);
    return {
      words: words,
      correct: correct,
      expectedCount: n,
      typedCount: m,
      scorePct: denom ? Math.round(correct * 100 / denom) : 0
    };
  }

  /* ---------------- sentences ---------------- */

  function cleanSentenceText(text) {
    return str(text).replace(/\s+/g, ' ').trim()
      .replace(/^[“"']+/, '').replace(/[”"']+$/, '').trim();
  }

  /* Accepts strings or {id, text, source|label, who}. Keeps
     sentences of MIN_WORDS..MAX_WORDS words (shorter is
     trivial, longer is a memory test, not dictation),
     de-duplicates by normalised text, and gives every
     sentence a stable id. */
  function normalizeSentences(list) {
    var out = [];
    var seenText = {};
    var seenId = {};
    (Array.isArray(list) ? list : []).forEach(function (item, idx) {
      var text = cleanSentenceText(isObj(item) ? item.text : item);
      var words = tokenize(text).length;
      if (words < MIN_WORDS || words > MAX_WORDS) return;
      var key = tokenize(text).map(function (t) { return t.norm; }).join(' ');
      if (seenText[key]) return;
      seenText[key] = true;
      var id = isObj(item) && str(item.id) ? str(item.id) : 's' + idx;
      if (seenId[id]) id = id + '-' + idx;
      seenId[id] = true;
      out.push({
        id: id,
        text: text,
        source: isObj(item) ? str(item.source || item.label) : '',
        who: isObj(item) ? str(item.who) : '',
        wordCount: words
      });
    });
    return out;
  }

  function splitSentences(text) {
    var flat = str(text).replace(/\s+/g, ' ').trim();
    if (!flat) return [];
    var parts = flat.match(/[^.!?]+[.!?]+["'”)]?/g);
    return (parts || [flat]).map(cleanSentenceText).filter(Boolean);
  }

  /* Build dictation sentences from the real Learning shapes.
     sources: { course, content, conversations, stories }
     - course: window.KSRI_LEARNING_COURSE
       { stages: [{id,title,lessons:[{id,title,
         dialogue:{lines:[{who,text}]}, story:{text},
         items:[{example}]}]}] }
     - content: window.KSRI_LEARNING_CONTENT (categories with
       conversations), or conversations: the array directly
     - stories: window.KSRI_C2_STORIES [{id,title,text}]
     Any subset may be passed. Result is capped (opts.limit,
     default 1000) and already normalised/filtered. */
  function collectSentences(sources, opts) {
    var s = isObj(sources) ? sources : {};
    var limit = (opts && Math.floor(Number(opts.limit))) || 1000;
    var raw = [];
    var course = isObj(s.course) ? s.course : null;
    if (course && Array.isArray(course.stages)) {
      course.stages.forEach(function (stage) {
        (stage.lessons || []).forEach(function (lesson) {
          var source = str(stage.title) + ' · ' + str(lesson.title);
          var lines = (lesson.dialogue && lesson.dialogue.lines) || [];
          lines.forEach(function (line, li) {
            raw.push({ id: 'lesson:' + lesson.id + ':line:' + li,
              text: line && line.text, who: line && line.who, source: source, _bucket: 'stage:' + stage.id });
          });
          (lesson.items || []).forEach(function (item, ii) {
            if (item && item.example) {
              raw.push({ id: 'lesson:' + lesson.id + ':example:' + ii,
                text: item.example, source: source, _bucket: 'stage:' + stage.id });
            }
          });
          if (lesson.story && lesson.story.text) {
            splitSentences(lesson.story.text).forEach(function (sent, si) {
              raw.push({ id: 'lesson:' + lesson.id + ':story:' + si,
                text: sent, source: source, _bucket: 'stage:' + stage.id });
            });
          }
        });
      });
    }
    var convos = Array.isArray(s.conversations) ? s.conversations : null;
    if (!convos && isObj(s.content) && Array.isArray(s.content.categories)) {
      s.content.categories.forEach(function (cat) {
        if (Array.isArray(cat.conversations)) {
          convos = (convos || []).concat(cat.conversations);
        }
      });
    }
    (convos || []).forEach(function (convo) {
      (convo.lines || []).forEach(function (line, li) {
        raw.push({ id: 'convo:' + convo.id + ':line:' + li,
          text: line && line.text, who: line && line.who,
          source: 'Conversation · ' + str(convo.title), _bucket: 'conversations' });
      });
    });
    (Array.isArray(s.stories) ? s.stories : []).forEach(function (story) {
      splitSentences(story && story.text).forEach(function (sent, si) {
        raw.push({ id: 'c2:' + (story.id || 'story') + ':' + si,
          text: sent, source: 'C2 Story · ' + str(story.title), _bucket: 'c2-stories' });
      });
    });
    /* Round-robin across source buckets (each course module,
       conversations, C2 Stories) before capping, so the limit
       trims every source evenly instead of silently dropping
       Module 11, conversations and stories altogether — the
       course alone fills a 1000 cap. */
    var bucketOf = {};
    raw.forEach(function (item) {
      if (item.id && !bucketOf[item.id]) bucketOf[item.id] = item._bucket || 'other';
    });
    var buckets = [];
    var bucketIndex = {};
    normalizeSentences(raw).forEach(function (sent) {
      var key = bucketOf[sent.id] || 'other';
      if (!(key in bucketIndex)) {
        bucketIndex[key] = buckets.length;
        buckets.push([]);
      }
      buckets[bucketIndex[key]].push(sent);
    });
    var out = [];
    var round = 0;
    var cap = Math.max(0, limit);
    while (out.length < cap) {
      var added = false;
      for (var bi = 0; bi < buckets.length && out.length < cap; bi++) {
        if (round < buckets[bi].length) {
          out.push(buckets[bi][round]);
          added = true;
        }
      }
      if (!added) break;
      round++;
    }
    return out;
  }

  function pickSentence(sentences, opts) {
    var list = normalizeSentences(sentences);
    if (!list.length) return null;
    var o = isObj(opts) ? opts : {};
    if (typeof o.index === 'number') {
      return list[((Math.floor(o.index) % list.length) + list.length) % list.length];
    }
    var rand = typeof o.random === 'function' ? o.random : Math.random;
    var pool = o.excludeId
      ? list.filter(function (x) { return x.id !== o.excludeId; }) : list;
    if (!pool.length) pool = list;
    return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  }

  /* ---------------- progress / drafts storage ---------------- */

  var storageOverride = null;
  function storageOf(explicit) {
    if (explicit) return explicit;
    if (storageOverride) return storageOverride;
    try {
      return (typeof localStorage !== 'undefined') ? localStorage : null;
    } catch (e) { return null; }
  }
  function emptyProgress() {
    return {
      version: 1,
      dictation: { attempts: 0, totalCorrect: 0, totalWords: 0,
        bestById: {}, completedById: {}, lastScorePct: null, updatedAt: 0 },
      writing: { drafts: {}, doneById: {} }
    };
  }
  function loadProgress(storage) {
    var store = storageOf(storage);
    var p = emptyProgress();
    if (!store) return p;
    try {
      var raw = store.getItem(STORAGE_KEY);
      var v = raw ? JSON.parse(raw) : null;
      if (!isObj(v)) return p;
      if (isObj(v.dictation)) {
        p.dictation.attempts = Math.max(0, Math.floor(Number(v.dictation.attempts) || 0));
        p.dictation.totalCorrect = Math.max(0, Math.floor(Number(v.dictation.totalCorrect) || 0));
        p.dictation.totalWords = Math.max(0, Math.floor(Number(v.dictation.totalWords) || 0));
        if (isObj(v.dictation.bestById)) p.dictation.bestById = v.dictation.bestById;
        if (isObj(v.dictation.completedById)) p.dictation.completedById = v.dictation.completedById;
        p.dictation.lastScorePct = (typeof v.dictation.lastScorePct === 'number')
          ? v.dictation.lastScorePct : null;
        p.dictation.updatedAt = Number(v.dictation.updatedAt) || 0;
      }
      if (isObj(v.writing)) {
        if (isObj(v.writing.drafts)) p.writing.drafts = v.writing.drafts;
        if (isObj(v.writing.doneById)) p.writing.doneById = v.writing.doneById;
      }
      return p;
    } catch (e) { return p; }
  }
  /* Returns true when persisted. A full/blocked localStorage
     must never crash an exercise; the UI save note is only
     shown after a successful save. */
  function saveProgress(progress, storage) {
    var store = storageOf(storage);
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(progress));
      return true;
    } catch (e) { return false; }
  }
  function recordAttempt(progress, sentenceId, result, revealed) {
    var d = progress.dictation;
    d.attempts++;
    d.totalCorrect += result.correct;
    d.totalWords += Math.max(result.expectedCount, result.typedCount);
    d.lastScorePct = result.scorePct;
    d.updatedAt = Date.now();
    if (sentenceId) {
      d.completedById[sentenceId] = (d.completedById[sentenceId] || 0) + 1;
      if (!revealed) {
        var best = d.bestById[sentenceId];
        if (typeof best !== 'number' || result.scorePct > best) {
          d.bestById[sentenceId] = result.scorePct;
        }
      }
    }
    return progress;
  }
  function progressSummary(progress) {
    var p = isObj(progress) ? progress : emptyProgress();
    var d = p.dictation || {};
    var drafts = (p.writing && p.writing.drafts) || {};
    var done = (p.writing && p.writing.doneById) || {};
    return {
      attempts: d.attempts || 0,
      sentencesDone: Object.keys(d.completedById || {}).length,
      overallPct: d.totalWords
        ? Math.round(d.totalCorrect * 100 / d.totalWords) : null,
      lastScorePct: (typeof d.lastScorePct === 'number') ? d.lastScorePct : null,
      drafts: Object.keys(drafts).filter(function (id) {
        return drafts[id] && str(drafts[id].text).trim();
      }).length,
      writingDone: Object.keys(done).filter(function (id) { return done[id]; }).length
    };
  }

  function promptById(id) {
    for (var i = 0; i < PROMPTS.length; i++) {
      if (PROMPTS[i].id === id) return PROMPTS[i];
    }
    return null;
  }
  function draftFor(progress, promptId) {
    var drafts = (progress && progress.writing && progress.writing.drafts) || {};
    var d = drafts[promptId];
    return {
      text: isObj(d) ? str(d.text).slice(0, MAX_DRAFT_CHARS) : '',
      checks: (isObj(d) && isObj(d.checks)) ? d.checks : {},
      updatedAt: isObj(d) ? (Number(d.updatedAt) || 0) : 0
    };
  }

  /* ---------------- render helpers (pure HTML) ---------------- */

  function homeHtml(model) {
    var m = isObj(model) ? model : {};
    var sum = progressSummary(m.progress);
    var sentenceCount = Math.max(0, Math.floor(Number(m.sentenceCount) || 0));
    var dictationMeta = sentenceCount
      ? sentenceCount + ' sentences from your lessons, conversations and stories'
      : COPY.noSentences;
    var progressLine = sum.attempts
      ? sum.attempts + ' attempt' + (sum.attempts === 1 ? '' : 's') +
        ' · ' + sum.sentencesDone + ' sentence' +
        (sum.sentencesDone === 1 ? '' : 's') + ' done' +
        (sum.overallPct != null ? ' · ' + sum.overallPct + '% words correct overall' : '')
      : 'No attempts yet — your progress is saved on this phone.';
    var writingLine = PROMPTS.length + ' prompts · ' + sum.drafts +
      ' draft' + (sum.drafts === 1 ? '' : 's') + ' saved · ' +
      sum.writingDone + ' marked done';
    return '<div class="learn-body dictation-home">' +
      '<div class="micro-label">Listen &amp; write</div>' +
      '<div class="learn-entry"><div class="t">' + esc(COPY.dictationTitle) + '</div>' +
      '<div class="m">' + esc(COPY.dictationBlurb) + '</div>' +
      '<div class="s">' + esc(dictationMeta) + '</div>' +
      '<div class="s">' + esc(progressLine) + '</div>' +
      '<button class="btn-outline" style="margin:10px 0 0" data-action="dictation-open"' +
      (sentenceCount ? '' : ' disabled') + '>' + ic('volume') +
      ' Start dictation</button></div>' +
      '<div class="micro-label">Module 11 practice</div>' +
      '<div class="learn-entry"><div class="t">' + esc(COPY.writingTitle) + '</div>' +
      '<div class="m">' + esc(COPY.writingBlurb) + '</div>' +
      '<div class="s">' + esc(writingLine) + '</div>' +
      '<button class="btn-outline" style="margin:10px 0 0" data-action="writing-open">' +
      ic('book') + ' Choose a writing task</button>' +
      '<p class="muted small" style="margin-top:10px">' + esc(COPY.noAiNote) + '</p></div>' +
      '</div>';
  }

  function diffHtml(result) {
    if (!isObj(result) || !Array.isArray(result.words)) return '';
    var spans = result.words.map(function (w) {
      if (w.status === 'correct') {
        return '<span style="background:rgba(46,125,50,.16);border-radius:4px;padding:0 3px">' +
          esc(w.expected) + '</span>';
      }
      if (w.status === 'missing') {
        return '<span style="background:rgba(198,40,40,.14);border-radius:4px;padding:0 3px" title="Missing word">' +
          esc(w.expected) + '</span>';
      }
      if (w.status === 'extra') {
        return '<span style="background:rgba(198,40,40,.14);border-radius:4px;padding:0 3px;text-decoration:line-through" title="Extra word">' +
          esc(w.typed) + '</span>';
      }
      return '<span style="background:rgba(198,40,40,.14);border-radius:4px;padding:0 3px" title="Wrong word">' +
        esc(w.expected) + '</span> ' +
        '<span class="muted" style="text-decoration:line-through">' + esc(w.typed) + '</span>';
    }).join(' ');
    return '<div class="learn-entry dictation-diff">' +
      '<div class="t">' + result.scorePct + '% — ' + result.correct +
      ' of ' + result.expectedCount + ' words correct</div>' +
      '<div class="m" style="line-height:1.9;font-size:16px;color:inherit">' + spans + '</div>' +
      '<div class="s">' + esc(COPY.diffLegend) + '</div></div>';
  }

  function hintText(sentence) {
    return tokenize(sentence && sentence.text).map(function (t) {
      return t.display.charAt(0) + '…';
    }).join(' ');
  }

  /* model: { sentence, typed, result, revealed, hint, status,
     canStop, position, total, listens } — sentence.text is
     only rendered after check or reveal. */
  function dictationHtml(model) {
    var m = isObj(model) ? model : {};
    var s = isObj(m.sentence) ? m.sentence : null;
    if (!s) {
      return '<div class="learn-body"><p class="muted">' +
        esc(COPY.noSentences) + '</p>' +
        '<button class="btn-outline" data-action="dictation-home">Back</button></div>';
    }
    var checked = !!m.result;
    var showText = checked || !!m.revealed;
    var html = '<div class="learn-body dictation-exercise">' +
      '<div class="micro-label">Dictation' +
      (m.total ? ' · sentence ' + (m.position + 1) + ' of ' + m.total : '') +
      '</div>';
    if (s.source) {
      html += '<p class="muted small">' + esc(s.source) +
        (s.who ? ' · ' + esc(s.who) : '') + '</p>';
    }
    html += '<p class="muted small">' + esc(COPY.hiddenNote) + ' ' +
      'This sentence has ' + s.wordCount + ' words.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' +
      '<button class="btn-outline" style="margin:0" data-action="dictation-listen">' +
      ic('volume') + ' Listen' + (m.listens ? ' again' : '') + '</button>' +
      (m.canStop
        ? '<button class="btn-outline" style="margin:0" data-action="dictation-stop">Stop</button>'
        : '') +
      '<button class="btn-outline" style="margin:0" data-action="dictation-hint">' +
      (m.hint ? 'Hide hint' : 'Hint: first letters') + '</button>' +
      (!showText
        ? '<button class="btn-outline" style="margin:0" data-action="dictation-reveal">Reveal sentence</button>'
        : '') +
      '</div>';
    if (m.hint && !showText) {
      html += '<p class="muted" style="letter-spacing:.04em">' +
        esc(hintText(s)) + '</p>';
    }
    if (showText) {
      html += '<div class="learn-entry"><div class="micro-label" style="margin-top:0">The sentence</div>' +
        '<div class="m" style="font-size:16px;color:inherit">' + esc(s.text) + '</div>' +
        (m.revealed && !checked
          ? '<div class="s">' + esc(COPY.revealedNote) + '</div>' : '') +
        '</div>';
    }
    if (m.status) {
      html += '<p class="muted small" data-role="dictation-status">' +
        esc(m.status) + '</p>';
    }
    html += '<label class="micro-label" for="ksri-dictation-input">Type what you hear</label>' +
      '<textarea id="ksri-dictation-input" data-role="dictation-input" rows="3" ' +
      'style="width:100%;box-sizing:border-box" autocomplete="off" ' +
      'autocapitalize="sentences" placeholder="Type the sentence here…">' +
      esc(m.typed || '') + '</textarea>' +
      '<p class="muted tiny">' + esc(COPY.normalizeNote) + '</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' +
      '<button class="btn-primary" style="margin:0;width:auto;padding:10px 18px" data-action="dictation-check">Check</button>' +
      '<button class="btn-outline" style="margin:0" data-action="dictation-retry">Retry this sentence</button>' +
      '<button class="btn-outline" style="margin:0" data-action="dictation-next">' +
      (checked ? 'Next sentence' : 'Skip to next') + '</button>' +
      '<button class="btn-outline" style="margin:0" data-action="dictation-home">Done</button>' +
      '</div>';
    if (checked) html += diffHtml(m.result);
    return html + '</div>';
  }

  function writingListHtml(model) {
    var m = isObj(model) ? model : {};
    var progress = m.progress || emptyProgress();
    var themes = [];
    PROMPTS.forEach(function (p) {
      if (themes.indexOf(p.theme) === -1) themes.push(p.theme);
    });
    var html = '<div class="learn-body writing-list">' +
      '<div class="micro-label">Guided writing</div>' +
      '<p class="muted small">' + esc(COPY.noAiNote) + '</p>';
    themes.forEach(function (theme) {
      html += '<div class="micro-label">' + esc(theme) + '</div>';
      PROMPTS.filter(function (p) { return p.theme === theme; })
        .forEach(function (p) {
          var draft = draftFor(progress, p.id);
          var done = !!(progress.writing && progress.writing.doneById &&
            progress.writing.doneById[p.id]);
          var meta = p.targetWords[0] + '–' + p.targetWords[1] + ' words · for ' +
            p.audience.toLowerCase() +
            (draft.text.trim() ? ' · draft saved (' + wordCount(draft.text) + ' words)' : '') +
            (done ? ' · ✓ done' : '');
          html += '<div class="row" data-action="writing-prompt" data-prompt-id="' +
            esc(p.id) + '" role="button" tabindex="0"><div class="body">' +
            '<div class="top"><span class="name">' + esc(p.title) + '</span></div>' +
            '<div class="sub">' + esc(meta) + '</div></div><span>›</span></div>';
        });
    });
    return html + '<button class="btn-outline" style="margin:12px 0" ' +
      'data-action="dictation-home">Back</button></div>';
  }

  /* model: { prompt, draft:{text,checks}, done, confirmClear,
     savedNote } */
  function writingHtml(model) {
    var m = isObj(model) ? model : {};
    var p = isObj(m.prompt) ? m.prompt : null;
    if (!p) return writingListHtml(m);
    var draft = isObj(m.draft) ? m.draft : { text: '', checks: {} };
    var checks = isObj(draft.checks) ? draft.checks : {};
    var count = wordCount(draft.text);
    var checkedCount = CHECKLIST.filter(function (c) { return checks[c.id]; }).length;
    var html = '<div class="learn-body writing-exercise">' +
      '<div class="micro-label">' + esc(p.theme) + ' · guided writing</div>' +
      '<div class="learn-entry"><div class="t">' + esc(p.title) + '</div>' +
      '<div class="m">' + esc(p.prompt) + '</div>' +
      '<div class="s">For: ' + esc(p.audience) + ' · target ' +
      p.targetWords[0] + '–' + p.targetWords[1] + ' words</div>' +
      '<div class="micro-label">Structure to follow</div>' +
      p.structure.map(function (step, i) {
        return '<div class="m">' + (i + 1) + '. ' + esc(step) + '</div>';
      }).join('') + '</div>' +
      '<label class="micro-label" for="ksri-writing-input">Your draft</label>' +
      '<textarea id="ksri-writing-input" data-role="writing-input" rows="10" ' +
      'style="width:100%;box-sizing:border-box" ' +
      'placeholder="Write here. Your draft saves on this phone as you type.">' +
      esc(draft.text) + '</textarea>' +
      '<p class="muted small"><span data-role="writing-word-count">' + count +
      ' words</span> · target ' + p.targetWords[0] + '–' + p.targetWords[1] +
      ' · <span data-role="writing-save-note">' +
      esc(m.savedNote || COPY.draftSaved) + '</span></p>' +
      '<div class="micro-label">Self-check · <span data-role="writing-check-count">' +
      checkedCount + ' of ' + CHECKLIST.length + '</span></div>' +
      CHECKLIST.map(function (c) {
        return '<label class="row" style="align-items:flex-start;gap:10px">' +
          '<input type="checkbox" data-role="writing-check" data-check-id="' +
          esc(c.id) + '"' + (checks[c.id] ? ' checked' : '') + '>' +
          '<span class="body"><span class="sub" style="white-space:normal">' +
          esc(c.label) + '</span></span></label>';
      }).join('') +
      '<p class="muted small">' + esc(COPY.noAiNote) + '</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">' +
      '<button class="btn-primary" style="margin:0;width:auto;padding:10px 18px" data-action="writing-done">' +
      (m.done ? '✓ Done — tap to undo' : 'Mark done') + '</button>' +
      '<button class="btn-outline" style="margin:0" data-action="writing-clear">' +
      (m.confirmClear ? 'Tap again to delete this draft' : 'Clear draft') + '</button>' +
      '<button class="btn-outline" style="margin:0" data-action="writing-open">All writing tasks</button>' +
      '<button class="btn-outline" style="margin:0" data-action="dictation-home">Done</button>' +
      '</div></div>';
    return html;
  }

  /* ---------------- mount / controller ---------------- */

  function shuffledIndexes(n, rand) {
    var idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    for (var j = n - 1; j > 0; j--) {
      var k = Math.min(j, Math.floor(rand() * (j + 1)));
      var tmp = idx[j]; idx[j] = idx[k]; idx[k] = tmp;
    }
    return idx;
  }

  function closestAction(el, container) {
    var node = el;
    while (node && node !== container) {
      if (node.getAttribute && node.getAttribute('data-action')) return node;
      node = node.parentNode;
    }
    return null;
  }

  /* mount(container, opts) -> controller
     container: element or element id.
     opts: { sentences, speak(text), stopSpeak(), storage,
             random, initialView: 'home'|'dictation'|'writing',
             autoFocus (default true), onProgress(progress) }
     speak defaults to window.speakLearningText when present;
     stopSpeak to window.stopLearningSpeech. */
  function mount(container, opts) {
    var o = isObj(opts) ? opts : {};
    var rand = typeof o.random === 'function' ? o.random : Math.random;
    var store = o.storage || null;
    var progress = loadProgress(store);
    var state = {
      view: 'home',
      sentences: normalizeSentences(o.sentences),
      order: [],
      pos: 0,
      typed: '',
      result: null,
      checkedTyped: null,
      revealed: false,
      hint: false,
      listens: 0,
      status: '',
      promptId: null,
      confirmClear: false,
      savedNote: COPY.draftSaved
    };
    state.order = shuffledIndexes(state.sentences.length, rand);
    if (o.initialView === 'dictation' && state.sentences.length) state.view = 'dictation';
    if (o.initialView === 'writing') state.view = 'writing-list';

    var el = null;
    var destroyed = false;

    function currentSentence() {
      if (!state.sentences.length) return null;
      return state.sentences[state.order[state.pos % state.order.length]];
    }
    function persist() {
      var ok = saveProgress(progress, store);
      if (typeof o.onProgress === 'function') {
        try { o.onProgress(progress); } catch (e) { /* coordinator hook */ }
      }
      return ok;
    }
    function speakFn() {
      if (typeof o.speak === 'function') return o.speak;
      return (global && typeof global.speakLearningText === 'function')
        ? global.speakLearningText : null;
    }
    function stopFn() {
      if (typeof o.stopSpeak === 'function') return o.stopSpeak;
      return (global && typeof global.stopLearningSpeech === 'function')
        ? global.stopLearningSpeech : null;
    }
    function render(focusRole) {
      if (!el || destroyed) return;
      if (state.view === 'dictation') {
        el.innerHTML = dictationHtml({
          sentence: currentSentence(), typed: state.typed,
          result: state.result, revealed: state.revealed,
          hint: state.hint, status: state.status,
          canStop: !!stopFn(), listens: state.listens,
          position: state.order.length ? state.pos % state.order.length : 0,
          total: state.sentences.length
        });
      } else if (state.view === 'writing-list') {
        el.innerHTML = writingListHtml({ progress: progress });
      } else if (state.view === 'writing') {
        el.innerHTML = writingHtml({
          prompt: promptById(state.promptId),
          draft: draftFor(progress, state.promptId),
          done: !!(progress.writing.doneById[state.promptId]),
          confirmClear: state.confirmClear,
          savedNote: state.savedNote
        });
      } else {
        el.innerHTML = homeHtml({
          progress: progress, sentenceCount: state.sentences.length
        });
      }
      if (focusRole && o.autoFocus !== false && el.querySelector) {
        var target = el.querySelector('[data-role="' + focusRole + '"]');
        if (target && target.focus) {
          target.focus();
          if (target.setSelectionRange && typeof target.value === 'string') {
            try {
              target.setSelectionRange(target.value.length, target.value.length);
            } catch (e) { /* not a text field */ }
          }
        }
      }
    }
    function resetAttempt() {
      state.typed = '';
      state.result = null;
      state.checkedTyped = null;
      state.revealed = false;
      state.hint = false;
      state.listens = 0;
      state.status = '';
    }
    function setRoleText(role, text) {
      if (!el || !el.querySelector) return;
      var node = el.querySelector('[data-role="' + role + '"]');
      if (node) node.textContent = text;
    }

    function onClick(event) {
      var btn = closestAction(event.target, el);
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      if (action === 'dictation-open') {
        if (!state.sentences.length) return;
        state.view = 'dictation'; resetAttempt(); render('dictation-input');
      } else if (action === 'dictation-home') {
        state.view = 'home'; state.confirmClear = false; render();
      } else if (action === 'dictation-listen') {
        var s = currentSentence(); if (!s) return;
        var speak = speakFn();
        if (!speak) { state.status = COPY.noAudio; render(); return; }
        state.listens++;
        state.status = '';
        try {
          var r = speak(s.text);
          if (r && typeof r.catch === 'function') {
            r.catch(function () { state.status = COPY.noAudio; render(); });
          }
        } catch (e) { state.status = COPY.noAudio; }
        render();
      } else if (action === 'dictation-stop') {
        var stop = stopFn();
        if (stop) { try { stop(); } catch (e) { /* already stopped */ } }
      } else if (action === 'dictation-hint') {
        state.hint = !state.hint; render();
      } else if (action === 'dictation-reveal') {
        state.revealed = true; render();
      } else if (action === 'dictation-check') {
        var cur = currentSentence(); if (!cur) return;
        if (!state.typed.trim()) {
          state.status = 'Type what you heard first, then tap Check.';
          render('dictation-input'); return;
        }
        state.result = diffWords(cur.text, state.typed);
        state.status = state.revealed ? COPY.revealedNote : '';
        /* Re-checking unchanged text re-shows the diff without
           recording a second attempt. */
        if (state.checkedTyped !== state.typed) {
          recordAttempt(progress, cur.id, state.result, state.revealed);
          persist();
          state.checkedTyped = state.typed;
        }
        render();
      } else if (action === 'dictation-retry') {
        resetAttempt(); render('dictation-input');
      } else if (action === 'dictation-next') {
        if (!state.sentences.length) return;
        state.pos++;
        if (state.pos >= state.order.length) {
          /* New shuffled round; avoid repeating the last
             sentence first when there is a choice. */
          var last = state.order[state.order.length - 1];
          state.order = shuffledIndexes(state.sentences.length, rand);
          if (state.order.length > 1 && state.order[0] === last) {
            var t = state.order[0];
            state.order[0] = state.order[1]; state.order[1] = t;
          }
          state.pos = 0;
        }
        resetAttempt(); render('dictation-input');
      } else if (action === 'writing-open') {
        state.view = 'writing-list'; state.confirmClear = false; render();
      } else if (action === 'writing-prompt') {
        var pid = btn.getAttribute('data-prompt-id');
        if (!promptById(pid)) return;
        state.promptId = pid; state.view = 'writing';
        state.confirmClear = false; state.savedNote = COPY.draftSaved;
        render('writing-input');
      } else if (action === 'writing-done') {
        if (!state.promptId) return;
        if (progress.writing.doneById[state.promptId]) {
          delete progress.writing.doneById[state.promptId];
        } else {
          progress.writing.doneById[state.promptId] = Date.now();
        }
        persist(); render();
      } else if (action === 'writing-clear') {
        if (!state.promptId) return;
        if (!state.confirmClear) {
          state.confirmClear = true; render(); return;
        }
        delete progress.writing.drafts[state.promptId];
        delete progress.writing.doneById[state.promptId];
        state.confirmClear = false;
        state.savedNote = 'Draft deleted from this phone.';
        persist(); render('writing-input');
      }
    }

    function onInput(event) {
      var t = event.target;
      if (!t || !t.getAttribute) return;
      var role = t.getAttribute('data-role');
      if (role === 'dictation-input') {
        /* State only — re-rendering would lose the caret. */
        state.typed = str(t.value);
      } else if (role === 'writing-input' && state.promptId) {
        var draft = draftFor(progress, state.promptId);
        draft.text = str(t.value).slice(0, MAX_DRAFT_CHARS);
        draft.updatedAt = Date.now();
        progress.writing.drafts[state.promptId] = draft;
        state.confirmClear = false;
        var ok = persist();
        setRoleText('writing-word-count', wordCount(draft.text) + ' words');
        setRoleText('writing-save-note', ok ? COPY.draftSaved
          : 'Could not save on this phone — storage may be full.');
      }
    }

    function onChange(event) {
      var t = event.target;
      if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-role') !== 'writing-check' || !state.promptId) return;
      var checkId = t.getAttribute('data-check-id');
      var draft = draftFor(progress, state.promptId);
      if (t.checked) draft.checks[checkId] = true;
      else delete draft.checks[checkId];
      draft.updatedAt = Date.now();
      progress.writing.drafts[state.promptId] = draft;
      persist();
      var n = CHECKLIST.filter(function (c) { return draft.checks[c.id]; }).length;
      setRoleText('writing-check-count', n + ' of ' + CHECKLIST.length);
    }

    function detach() {
      if (!el || !el.removeEventListener) return;
      el.removeEventListener('click', onClick);
      el.removeEventListener('input', onInput);
      el.removeEventListener('change', onChange);
    }
    function attach(container) {
      detach();
      el = (typeof container === 'string')
        ? (global.document && global.document.getElementById(container))
        : container;
      destroyed = false;
      if (!el) return controller;
      if (el.addEventListener) {
        el.addEventListener('click', onClick);
        el.addEventListener('input', onInput);
        el.addEventListener('change', onChange);
      }
      render(state.view === 'dictation' ? 'dictation-input'
        : state.view === 'writing' ? 'writing-input' : null);
      return controller;
    }

    var controller = {
      attach: attach,
      destroy: function () {
        destroyed = true;
        detach();
        var stop = stopFn();
        if (stop) { try { stop(); } catch (e) { /* ignore */ } }
        if (el) el.innerHTML = '';
        el = null;
      },
      show: function (view) {
        if (view === 'dictation' && state.sentences.length) {
          state.view = 'dictation'; resetAttempt();
        } else if (view === 'writing' || view === 'writing-list') {
          state.view = 'writing-list';
        } else {
          state.view = 'home';
        }
        render(state.view === 'dictation' ? 'dictation-input' : null);
      },
      setSentences: function (list) {
        state.sentences = normalizeSentences(list);
        state.order = shuffledIndexes(state.sentences.length, rand);
        state.pos = 0;
        resetAttempt();
        render();
      },
      refresh: function () { progress = loadProgress(store); render(); },
      getState: function () {
        return {
          view: state.view,
          sentence: currentSentence(),
          typed: state.typed,
          result: state.result,
          revealed: state.revealed,
          promptId: state.promptId,
          progress: progress,
          summary: progressSummary(progress)
        };
      }
    };
    attach(container);
    return controller;
  }

  var api = {
    COPY: COPY,
    STORAGE_KEY: STORAGE_KEY,
    MIN_WORDS: MIN_WORDS,
    MAX_WORDS: MAX_WORDS,
    PROMPTS: PROMPTS,
    CHECKLIST: CHECKLIST,
    mount: mount,
    init: mount,
    collectSentences: collectSentences,
    normalizeSentences: normalizeSentences,
    pickSentence: pickSentence,
    splitSentences: splitSentences,
    diffWords: diffWords,
    tokenize: tokenize,
    normalizeWord: normalizeWord,
    wordCount: wordCount,
    promptById: promptById,
    loadProgress: loadProgress,
    saveProgress: saveProgress,
    emptyProgress: emptyProgress,
    recordAttempt: recordAttempt,
    progressSummary: progressSummary,
    draftFor: draftFor,
    homeHtml: homeHtml,
    dictationHtml: dictationHtml,
    diffHtml: diffHtml,
    writingListHtml: writingListHtml,
    writingHtml: writingHtml,
    esc: esc,
    _setStorageForTest: function (s) { storageOverride = s || null; }
  };
  global.KsriDictation = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
