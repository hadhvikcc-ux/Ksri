/* ============================================================
   Ksri AI Agents & GenAI — Complete Hands-on Course
   (www/ai-course.js) docs/AI_AGENTS_COURSE.md

   Lazy-loaded Learning hub course merging two roadmaps
   hadhvik shared (2026-12-27): Learn AI Agents in 7 steps
   (LLM fundamentals, building effective agents, RAG,
   LangGraph, MCP, end-to-end agentic AI, agent evaluation)
   and a GenAI career roadmap (Python/data/ML-DL basics,
   neural networks, transformers/LLMs, LangChain/OpenAI/
   Hugging Face, chatbots/RAG, build+deploy own projects).
   12 modules / 72 lessons, 12 runnable code labs, SVG
   diagrams, 96 interview questions, 24 scenarios, 12 graded
   practical projects, 8 starter templates and 24 verified
   free external video links grouped by module/roadmap step.
   Data in www/ai-course-data.js; both load only on first
   open, offline except external videos.

   Honesty: authored for Ksri in plain words — not copied
   from any publication, reel or paid course, and not
   accredited. This course teaches building AI apps on your
   own computer/cloud accounts; Ksri itself contains no
   on-device AI (removed 2026-12-06) and this course does
   not add any. Labs/projects that call LLM APIs need your
   own API key; provider free tiers and prices change —
   check the provider before spending. Never paste a real
   API key into chat, code you share, or GitHub. Videos are
   free external links verified when added (oEmbed), open
   in the system browser and need internet.

   Progress in localStorage ksri_ai_course_v1 (lessons,
   labs, bookmarks, quiz bests, project checklists,
   interview practice), in complete-backup stores, with
   save-failure warning. Listen via injected shared speech
   function (global Pause/Resume/Stop bar).

   Wiring: mount(container, opts), delegated data-action.
   opts: { data, speak, toast, openLink, storage }.
   Browser: window.KsriAiCourse
   Node:    const AI = require('./ai-course.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_ai_course_v1';

  var COPY = {
    title: 'AI Agents & GenAI — Complete Hands-on Course',
    honesty: 'Authored for Ksri in plain words — not copied from any publication, reel or paid course, and not accredited. ' +
      'You build AI apps on your own computer/accounts; Ksri itself has no on-device AI. API labs need your own key — free tiers and prices change, check the provider. ' +
      'Videos are free external links grouped by roadmap step (internet needed).',
    searchPlaceholder: 'Search lessons, labs, projects, RAG, MCP…'
  };

  /* ---- diagrams: stages tapped to read what each step means ---- */
  var DIAGRAMS = {
    'python-flow': { title: 'Python project flow', kind: 'flow', stages: [
      ['Setup', 'Install Python, create a virtual environment, keep dependencies in requirements.txt.'],
      ['Write', 'Small functions, clear names, type hints where they help.'],
      ['Run', 'Run early and often; read the traceback from the bottom up.'],
      ['Test', 'Check edge cases with asserts or pytest before adding features.'],
      ['Share', 'Commit to GitHub with a README that says how to run it.']] },
    'data-flow': { title: 'Data analysis flow', kind: 'flow', stages: [
      ['Load', 'Read CSV/JSON into a DataFrame and inspect shape and types.'],
      ['Clean', 'Fix missing values, duplicates and wrong types first.'],
      ['Explore', 'Group, filter and summarise to find patterns.'],
      ['Visualise', 'One clear chart per question, labelled axes.'],
      ['Explain', 'State the finding, the evidence and the caveat.']] },
    'ml-flow': { title: 'ML workflow', kind: 'flow', stages: [
      ['Problem', 'Define the prediction and the metric that matters.'],
      ['Data', 'Features, labels and a held-out test set.'],
      ['Train', 'Fit the simplest model that could work.'],
      ['Evaluate', 'Measure on unseen data; watch overfitting.'],
      ['Improve', 'Better data and features beat fancy models.']] },
    'transformer-flow': { title: 'How an LLM answers', kind: 'flow', stages: [
      ['Tokens', 'Your text is split into tokens, the model\u2019s alphabet.'],
      ['Embeddings', 'Each token becomes a vector of meaning.'],
      ['Attention', 'Tokens look at each other to build context.'],
      ['Predict', 'The model predicts the next token, again and again.'],
      ['Decode', 'Temperature and sampling shape the final reply.']] },
    'api-flow': { title: 'LLM API call flow', kind: 'flow', stages: [
      ['Prompt', 'System + user messages state role, task and format.'],
      ['Send', 'POST with model, messages and limits; key from environment.'],
      ['Stream', 'Tokens arrive piece by piece for fast feedback.'],
      ['Parse', 'Validate structured output before trusting it.'],
      ['Log', 'Record tokens, cost, latency and errors.']] },
    'rag-flow': { title: 'RAG pipeline', kind: 'flow', stages: [
      ['Chunk', 'Split documents into small, meaningful pieces.'],
      ['Embed', 'Turn chunks into vectors and store them.'],
      ['Retrieve', 'Find chunks closest to the question.'],
      ['Ground', 'Prompt the model to answer only from chunks.'],
      ['Cite', 'Show sources so users can verify.']] },
    'agent-loop': { title: 'Agent loop', kind: 'flow', stages: [
      ['Goal', 'A clear task with success criteria and limits.'],
      ['Plan', 'Decide the next step and which tool fits.'],
      ['Act', 'Call a tool with validated arguments.'],
      ['Observe', 'Read the tool result, including failures.'],
      ['Finish', 'Stop when done, stuck, or out of budget.']] },
    'langchain-flow': { title: 'LangChain chain', kind: 'flow', stages: [
      ['Prompt', 'A template with typed input variables.'],
      ['Model', 'Any chat model behind one interface.'],
      ['Parser', 'Turn raw text into structured data.'],
      ['Retriever', 'Plug documents into the chain for RAG.'],
      ['Trace', 'Callbacks log every step for debugging.']] },
    'graph-flow': { title: 'LangGraph orchestration', kind: 'flow', stages: [
      ['State', 'One shared state object every node reads/writes.'],
      ['Nodes', 'Functions that do one step each.'],
      ['Edges', 'Fixed or conditional routes between nodes.'],
      ['Checkpoint', 'Save state so runs can pause and resume.'],
      ['Human', 'Interrupt for approval on risky steps.']] },
    'mcp-flow': { title: 'MCP architecture', kind: 'flow', stages: [
      ['Host', 'The AI app the user talks to.'],
      ['Client', 'Connects the host to one MCP server.'],
      ['Server', 'Exposes tools, resources and prompts.'],
      ['Tools', 'Actions the model may call with permission.'],
      ['Data', 'Files, APIs and databases stay behind the server.']] },
    'eval-flow': { title: 'Evaluation loop', kind: 'flow', stages: [
      ['Golden set', 'Real tasks with known-good outcomes.'],
      ['Run', 'Execute the agent on every case the same way.'],
      ['Score', 'Task success, tool accuracy, cost and latency.'],
      ['Inspect', 'Read failures; cluster them by cause.'],
      ['Fix', 'Change one thing, re-run, compare.']] },
    'deploy-flow': { title: 'Deploy & share flow', kind: 'flow', stages: [
      ['App', 'Streamlit UI or FastAPI backend, secrets in env.'],
      ['Repo', 'GitHub with README, requirements and demo GIF.'],
      ['Deploy', 'Streamlit Cloud, HF Spaces or a container host.'],
      ['Monitor', 'Logs, cost alerts and error tracking.'],
      ['Iterate', 'User feedback becomes the next eval cases.']] },
    'multi-agent': { title: 'Multi-agent patterns', kind: 'matrix', stages: [
      ['Supervisor', 'One agent routes work to specialists and merges results.'],
      ['Handoff', 'Agents pass control with context, like a relay.'],
      ['Swarm', 'Peers coordinate loosely; powerful but hard to debug.'],
      ['Pipeline', 'Fixed stages, each agent one job — start here.']] },
    'guardrails': { title: 'Guardrail layers', kind: 'funnel', stages: [
      ['Input checks', 'Block injection, secrets and abuse before the model.'],
      ['Tool limits', 'Allow-lists, budgets and approval for risky actions.'],
      ['Output checks', 'Validate format, facts and policy before showing.'],
      ['Human review', 'A person approves high-impact outcomes.']] },
    'roadmap': { title: 'AI Agents roadmap — 7 steps', kind: 'flow', stages: [
      ['1 LLMs', 'Tokens, transformers, prompts and APIs (Modules 4-5).'],
      ['2 Agents', 'Tools, planning and memory (Module 7).'],
      ['3 RAG', 'Embeddings and retrieval over your data (Module 6).'],
      ['4 LangGraph', 'Stateful orchestration (Modules 8-9).'],
      ['5 MCP', 'Standard tools for any host (Module 10).'],
      ['6 Build', 'End-to-end agentic product (Projects 7-12).'],
      ['7 Evaluate', 'Evals, tracing and guardrails (Module 11).']] }
  };

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? '' : String(v); }
  function esc(s) {
    return str(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function normalize(data) {
    data = isObj(data) ? data : {};
    var modules = arr(data.modules).filter(isObj).map(function (m) {
      return {
        id: str(m.id), title: str(m.title), subtitle: str(m.subtitle),
        diagram: DIAGRAMS[m.diagram] ? m.diagram : 'roadmap',
        lab: (function () {
          var lab = isObj(m.lab) ? m.lab : {};
          var t = isObj(lab.tryIt) ? lab.tryIt : {};
          return { title: str(lab.title), goal: str(lab.goal),
            steps: arr(lab.steps).map(str).filter(Boolean),
            code: str(lab.code), expected: str(lab.expected),
            tryIt: { q: str(t.q), options: arr(t.options).map(str),
              answer: typeof t.answer === 'number' ? t.answer : 0,
              explain: str(t.explain) } };
        })(),
        lessons: arr(m.lessons).filter(isObj).map(function (l) {
          var check = isObj(l.check) ? l.check : {};
          return {
            id: str(l.id), title: str(l.title), concept: str(l.concept),
            keyPoints: arr(l.keyPoints).map(str).filter(Boolean),
            example: str(l.example), mistake: str(l.mistake),
            check: {
              q: str(check.q), options: arr(check.options).map(str),
              answer: typeof check.answer === 'number' ? check.answer : 0,
              explain: str(check.explain)
            }
          };
        })
      };
    });
    return {
      modules: modules,
      frameworks: arr(data.frameworks).filter(isObj).map(function (f) {
        return { name: str(f.name), when: str(f.when), steps: arr(f.steps).map(str).filter(Boolean) };
      }),
      interview: arr(data.interview).filter(isObj).map(function (q, i) {
        return { id: 'iq' + i, cat: str(q.cat), q: str(q.q),
          framework: str(q.framework), outline: str(q.outline) };
      }),
      scenarios: arr(data.scenarios).filter(isObj).map(function (s, i) {
        return { id: 'sc' + i, title: str(s.title), situation: str(s.situation),
          steps: arr(s.steps).map(str).filter(Boolean), model: str(s.model) };
      }),
      projects: arr(data.projects).filter(isObj).map(function (p, i) {
        return { id: 'pr' + i, title: str(p.title), level: str(p.level),
          goal: str(p.goal), architecture: str(p.architecture),
          diagram: DIAGRAMS[p.diagram] ? p.diagram : '',
          steps: arr(p.steps).map(str).filter(Boolean), code: str(p.code),
          deliverables: arr(p.deliverables).map(str).filter(Boolean),
          stretch: arr(p.stretch).map(str).filter(Boolean),
          evaluate: str(p.evaluate) };
      }),
      templates: arr(data.templates).filter(isObj).map(function (t, i) {
        return { id: 'tp' + i, title: str(t.title), purpose: str(t.purpose),
          body: str(t.body) };
      }),
      videos: arr(data.videos).filter(isObj).map(function (v) {
        return { module: str(v.module), title: str(v.title),
          channel: str(v.channel), url: str(v.url), why: str(v.why) };
      }).filter(function (v) { return /^https:\/\//.test(v.url); })
    };
  }

  function counts(course) {
    var lessons = 0;
    var byCat = {};
    course.modules.forEach(function (m) { lessons += m.lessons.length; });
    course.interview.forEach(function (q) { byCat[q.cat] = (byCat[q.cat] || 0) + 1; });
    return {
      modules: course.modules.length, lessons: lessons,
      frameworks: course.frameworks.length,
      interview: course.interview.length, byCat: byCat,
      scenarios: course.scenarios.length, projects: course.projects.length,
      labs: course.modules.filter(function (m) { return m.lab && m.lab.title; }).length,
      diagrams: Object.keys(DIAGRAMS).length,
      templates: course.templates.length,
      videos: course.videos.length
    };
  }

  function findModule(course, id) {
    for (var i = 0; i < course.modules.length; i++) {
      if (course.modules[i].id === id) return course.modules[i];
    }
    return null;
  }
  function findLesson(course, id) {
    for (var i = 0; i < course.modules.length; i++) {
      var m = course.modules[i];
      for (var j = 0; j < m.lessons.length; j++) {
        if (m.lessons[j].id === id) return { module: m, lesson: m.lessons[j], index: j };
      }
    }
    return null;
  }

  function searchAll(course, query) {
    var q = str(query).trim().toLowerCase();
    if (!q) return [];
    var out = [];
    function hit(text) { return str(text).toLowerCase().indexOf(q) >= 0; }
    course.modules.forEach(function (m) {
      m.lessons.forEach(function (l) {
        if (hit(l.title) || hit(l.concept) || hit(m.title)) {
          out.push({ kind: 'lesson', id: l.id, title: l.title, sub: m.title });
        }
      });
    });
    course.modules.forEach(function (m) {
      if (m.lab && (hit(m.lab.title) || hit(m.lab.goal))) {
        out.push({ kind: 'lab', id: m.id, title: 'Lab: ' + m.lab.title, sub: m.title });
      }
    });
    course.interview.forEach(function (x) {
      if (hit(x.q) || hit(x.cat)) out.push({ kind: 'interview', id: x.id, title: x.q, sub: x.cat });
    });
    course.scenarios.forEach(function (x) {
      if (hit(x.title) || hit(x.situation)) out.push({ kind: 'scenario', id: x.id, title: x.title, sub: 'Practical scenario' });
    });
    course.projects.forEach(function (x) {
      if (hit(x.title) || hit(x.goal)) out.push({ kind: 'project', id: x.id, title: x.title, sub: 'Practical project' });
    });
    course.templates.forEach(function (x) {
      if (hit(x.title) || hit(x.purpose)) out.push({ kind: 'template', id: x.id, title: x.title, sub: 'Starter template' });
    });
    return out.slice(0, 60);
  }

  /* Deterministic module quiz from the lessons' quick checks. */
  function moduleQuiz(module, seed) {
    if (!module) return [];
    var items = module.lessons.map(function (l) {
      return { lessonId: l.id, q: l.check.q, options: l.check.options.slice(),
        answer: l.check.answer, explain: l.check.explain };
    });
    var s = 0;
    str(seed || module.id).split('').forEach(function (c) { s = (s * 31 + c.charCodeAt(0)) >>> 0; });
    for (var i = items.length - 1; i > 0; i--) {
      s = (s * 1103515245 + 12345) >>> 0;
      var j = s % (i + 1);
      var t = items[i]; items[i] = items[j]; items[j] = t;
    }
    return items;
  }

  function diagramSvg(id, selected) {
    var d = DIAGRAMS[id] || DIAGRAMS.roadmap;
    var n = d.stages.length;
    var W = 640, H = d.kind === 'matrix' ? 300 : 150;
    var parts = ['<svg class="pm-diagram-svg" viewBox="0 0 ' + W + ' ' + H +
      '" role="img" aria-label="' + esc(d.title) + '">'];
    var i, x, y, w, h;
    if (d.kind === 'matrix') {
      w = 300; h = 128;
      for (i = 0; i < n; i++) {
        x = 12 + (i % 2) * 316; y = 12 + Math.floor(i / 2) * 140;
        parts.push(stageRect(i, x, y, w, h, selected));
      }
    } else if (d.kind === 'funnel') {
      var fw = W - 24;
      for (i = 0; i < n; i++) {
        w = Math.round(fw * (1 - i * 0.13));
        x = Math.round((W - w) / 2); y = 8 + i * 28;
        parts.push(stageRect(i, x, y, w, 24, selected));
      }
      parts[0] = parts[0].replace('viewBox="0 0 ' + W + ' ' + H + '"',
        'viewBox="0 0 ' + W + ' ' + (16 + n * 28) + '"');
    } else {
      var gap = 8;
      w = Math.floor((W - 24 - gap * (n - 1)) / n);
      for (i = 0; i < n; i++) {
        x = 12 + i * (w + gap); y = 34; h = 72;
        parts.push(stageRect(i, x, y, w, h, selected));
        if (i < n - 1) {
          parts.push('<text class="pm-diagram-arrow" x="' + (x + w + gap / 2) +
            '" y="76" text-anchor="middle">›</text>');
        }
      }
    }
    parts.push('</svg>');
    return parts.join('');

    function stageRect(idx, rx, ry, rw, rh, sel) {
      var label = d.stages[idx][0];
      var words = label.split(' ');
      var lines = [''];
      words.forEach(function (word) {
        if ((lines[lines.length - 1] + ' ' + word).trim().length > 13 && lines.length < 3) lines.push(word);
        else lines[lines.length - 1] = (lines[lines.length - 1] + ' ' + word).trim();
      });
      var text = lines.map(function (line, li) {
        return '<tspan x="' + (rx + rw / 2) + '" dy="' + (li === 0 ? 0 : 15) + '">' + esc(line) + '</tspan>';
      }).join('');
      var ty = ry + rh / 2 - (lines.length - 1) * 7 + 4;
      return '<g class="pm-stage' + (sel === idx ? ' pm-stage-on' : '') +
        '" data-action="diagram-stage" data-idx="' + idx + '" tabindex="0" role="button" aria-pressed="' +
        (sel === idx ? 'true' : 'false') + '" aria-label="' + esc(label) + '">' +
        '<rect x="' + rx + '" y="' + ry + '" width="' + rw + '" height="' + rh + '" rx="12"></rect>' +
        '<text x="' + (rx + rw / 2) + '" y="' + ty + '" text-anchor="middle">' + text + '</text></g>';
    }
  }

  function defaultStorage() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }
  function loadState(storage) {
    var base = { done: {}, bookmarks: {}, quizBest: {}, projectChecks: {},
      labsDone: {}, practised: {} };
    try {
      var raw = storage && storage.getItem(STORAGE_KEY);
      if (!raw) return base;
      var p = JSON.parse(raw);
      if (!isObj(p)) return base;
      ['done', 'bookmarks', 'quizBest', 'projectChecks', 'labsDone', 'practised']
        .forEach(function (k) { if (isObj(p[k])) base[k] = p[k]; });
      return base;
    } catch (e) { return base; }
  }
  /* saveState -> true when written. A failed write (storage
     full/blocked) must never look like saved progress. */
  function saveState(storage, state) {
    if (!storage) return false;
    try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  }

  function mount(container, opts) {
    opts = opts || {};
    var course = normalize(opts.data || global.KSRI_AI_COURSE);
    var storage = opts.storage || defaultStorage();
    var state = loadState(storage);
    var view = { name: 'home' };
    var diagramSel = 0;
    var checkPick = null;
    var quiz = null; /* {moduleId, items, idx, score, picked} */
    var timer = null, timerLeft = 0;
    var reveal = {};
    var searchQ = '';

    var saveWarned = false;
    function save() {
      var ok = saveState(storage, state);
      if (!ok && !saveWarned) {
        saveWarned = true;
        toast('Progress could not be saved on this phone (storage full or blocked) — it may be lost when you leave this course.');
      }
      if (ok) saveWarned = false;
      return ok;
    }
    function toast(msg) { if (opts.toast) opts.toast(msg); }
    function speak(text, label) { if (opts.speak) opts.speak(text, label); }
    function doneCount() {
      var n = 0;
      course.modules.forEach(function (m) {
        m.lessons.forEach(function (l) { if (state.done[l.id]) n++; });
      });
      return n;
    }
    function totalLessons() { return counts(course).lessons; }
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

    function bar(title, sub) {
      return '<div class="pm-bar"><button class="pm-back" data-action="back" aria-label="Back">‹</button>' +
        '<div class="pm-bar-info"><b>' + esc(title) + '</b>' +
        (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div></div>';
    }
    function row(action, id, title, sub, badge) {
      return '<button class="pm-row" data-action="' + action + '"' +
        (id ? ' data-id="' + esc(id) + '"' : '') + '><span class="pm-row-main">' +
        '<b>' + esc(title) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') +
        '</span>' + (badge ? '<span class="pm-badge">' + esc(badge) + '</span>' : '') +
        '<span class="pm-chev">›</span></button>';
    }
    function diagramHtml(id) {
      var d = DIAGRAMS[id] || DIAGRAMS.roadmap;
      var sel = Math.min(diagramSel, d.stages.length - 1);
      return '<div class="pm-card"><div class="micro-label">' + esc(d.title) +
        ' — tap a stage</div>' + diagramSvg(id, sel) +
        '<p class="pm-stage-desc"><b>' + esc(d.stages[sel][0]) + ':</b> ' +
        esc(d.stages[sel][1]) + '</p></div>';
    }
    function videosHtml(moduleId) {
      var vids = course.videos.filter(function (v) { return v.module === moduleId; });
      if (!vids.length) return '';
      return '<div class="micro-label">Watch — free external videos</div>' + vids.map(function (v) {
        return '<button class="pm-row" data-action="video" data-url="' + esc(v.url) + '">' +
          '<span class="pm-row-main"><b>▶ ' + esc(v.title) + '</b><span>' +
          esc(v.channel) + (v.why ? ' · ' + esc(v.why) : '') +
          ' · opens browser, needs internet</span></span><span class="pm-chev">›</span></button>';
      }).join('');
    }

    function homeHtml() {
      var c = counts(course);
      var done = doneCount(), total = totalLessons();
      var pct = total ? Math.round(done / total * 100) : 0;
      var html = '<p class="muted pm-honesty">' + esc(COPY.honesty) + '</p>' +
        '<div class="pm-card pm-progress-card"><b>Your progress</b>' +
        '<div class="learn-progress"><div class="learn-progress-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="muted small">' + done + ' of ' + total + ' lessons complete (' + pct + '%)</span>' +
        (done === total && total ? '<p class="pm-complete">✓ Course complete — see your completion summary below.</p>' : '') +
        '</div>' +
        diagramHtml('roadmap') +
        '<input class="pm-search" type="search" placeholder="' + esc(COPY.searchPlaceholder) +
        '" value="' + esc(searchQ) + '" data-role="search" aria-label="Search the course">';
      if (searchQ.trim()) {
        var hits = searchAll(course, searchQ);
        html += '<div class="micro-label">Search results</div>' + (hits.length ? hits.map(function (h) {
          return row('open-' + h.kind, h.id, h.title, h.sub);
        }).join('') : '<p class="muted">Nothing matches. Try a shorter word.</p>');
        return html;
      }
      html += '<div class="micro-label">Course modules</div>' + course.modules.map(function (m, i) {
        var md = m.lessons.filter(function (l) { return state.done[l.id]; }).length;
        var best = state.quizBest[m.id];
        return row('module', m.id, (i + 1) + '. ' + m.title,
          m.subtitle + ' · ' + md + '/' + m.lessons.length + ' lessons' +
          (typeof best === 'number' ? ' · quiz best ' + best + '/' + m.lessons.length : ''),
          md === m.lessons.length && m.lessons.length ? '✓' : '');
      }).join('') +
      '<div class="micro-label">Interview &amp; practice</div>' +
      row('section', 'interview', 'Interview questions', c.interview + ' questions · frameworks · timed practice') +
      row('section', 'scenarios', 'Practical scenarios', c.scenarios + ' debugging & design situations with model approaches') +
      row('section', 'projects', 'Practical projects', c.projects + ' graded projects — architecture, code skeleton, checklist') +
      '<div class="micro-label">Templates &amp; videos</div>' +
      row('section', 'templates', 'Starter templates', c.templates + ' templates — view, copy or share') +
      row('section', 'videos', 'Video library — roadmap order', c.videos + ' verified free external videos, grouped by module') +
      row('section', 'bookmarks', 'Bookmarks', Object.keys(state.bookmarks).length + ' saved lesson(s)') +
      row('section', 'completion', 'Completion summary', 'Your in-app record — not an accredited certificate');
      return html;
    }

    function moduleHtml(m) {
      var idx = course.modules.indexOf(m);
      return bar((idx + 1) + '. ' + m.title, m.subtitle) + diagramHtml(m.diagram) +
        '<div class="micro-label">Lessons</div>' + m.lessons.map(function (l, i) {
          return row('lesson', l.id, (i + 1) + '. ' + l.title,
            state.done[l.id] ? 'Complete ✓' : 'Tap to learn', state.done[l.id] ? '✓' : '');
        }).join('') +
        (m.lab && m.lab.title ? '<div class="micro-label">Hands-on lab</div>' +
          row('lab', m.id, '🧪 ' + m.lab.title,
            state.labsDone[m.id] ? 'Lab complete ✓' : m.lab.goal.slice(0, 90),
            state.labsDone[m.id] ? '✓' : '') : '') +
        '<button class="btn-primary pm-wide" data-action="quiz" data-id="' + esc(m.id) +
        '">Module quiz (' + m.lessons.length + ' questions)</button>' +
        videosHtml(m.id);
    }

    function lessonHtml(found) {
      var m = found.module, l = found.lesson;
      var next = m.lessons[found.index + 1];
      var marked = !!state.bookmarks[l.id];
      var html = bar(l.title, m.title) +
        '<div class="pm-actions">' +
        '<button class="btn-outline" data-action="listen">🔊 Listen</button>' +
        '<button class="btn-outline" data-action="bookmark">' + (marked ? '★ Bookmarked' : '☆ Bookmark') + '</button></div>' +
        '<div class="pm-card"><div class="micro-label">Concept</div><p>' + esc(l.concept) + '</p>' +
        '<div class="micro-label">Key points</div><ul class="pm-list">' +
        l.keyPoints.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul>' +
        '<div class="micro-label">Real-world example</div><p>' + esc(l.example) + '</p>' +
        '<div class="micro-label">Common mistake</div><p>' + esc(l.mistake) + '</p></div>' +
        diagramHtml(m.diagram) +
        '<div class="pm-card"><div class="micro-label">Quick check</div><p><b>' + esc(l.check.q) + '</b></p>' +
        l.check.options.map(function (o, i) {
          var cls = 'pm-option';
          if (checkPick != null) {
            if (i === l.check.answer) cls += ' pm-option-right';
            else if (i === checkPick) cls += ' pm-option-wrong';
          }
          return '<button class="' + cls + '" data-action="check" data-idx="' + i + '">' + esc(o) + '</button>';
        }).join('') +
        (checkPick != null
          ? '<p class="pm-feedback">' + (checkPick === l.check.answer ? '✓ Correct. ' : 'Not quite. ') +
            esc(l.check.explain) + '</p>' : '') + '</div>' +
        '<button class="btn-primary pm-wide" data-action="done">' +
        (state.done[l.id] ? '✓ Completed — tap to undo' : 'Mark lesson complete') + '</button>' +
        (next ? '<button class="btn-outline pm-wide" data-action="lesson" data-id="' + esc(next.id) +
          '">Next: ' + esc(next.title) + ' ›</button>' : '');
      return html;
    }

    function quizHtml() {
      var m = findModule(course, quiz.moduleId);
      if (quiz.idx >= quiz.items.length) {
        return bar('Module quiz — result', m ? m.title : '') +
          '<div class="pm-card pm-result"><b>' + quiz.score + ' / ' + quiz.items.length + '</b>' +
          '<p>' + (quiz.score === quiz.items.length ? 'Perfect score. ' :
            quiz.score >= Math.ceil(quiz.items.length * 0.7) ? 'Strong — review the misses in the lessons. ' :
            'Good start — revisit the lessons and try again. ') +
          'Best score is saved on this phone.</p></div>' +
          '<button class="btn-primary pm-wide" data-action="quiz" data-id="' + esc(quiz.moduleId) + '">Retake quiz</button>' +
          '<button class="btn-outline pm-wide" data-action="module" data-id="' + esc(quiz.moduleId) + '">Back to module</button>';
      }
      var item = quiz.items[quiz.idx];
      return bar('Module quiz', (m ? m.title : '') + ' · question ' + (quiz.idx + 1) + ' of ' + quiz.items.length) +
        '<div class="pm-card"><p><b>' + esc(item.q) + '</b></p>' +
        item.options.map(function (o, i) {
          var cls = 'pm-option';
          if (quiz.picked != null) {
            if (i === item.answer) cls += ' pm-option-right';
            else if (i === quiz.picked) cls += ' pm-option-wrong';
          }
          return '<button class="' + cls + '" data-action="quiz-pick" data-idx="' + i + '">' + esc(o) + '</button>';
        }).join('') +
        (quiz.picked != null
          ? '<p class="pm-feedback">' + (quiz.picked === item.answer ? '✓ Correct. ' : 'Not quite. ') +
            esc(item.explain) + '</p>' +
            '<button class="btn-primary pm-wide" data-action="quiz-next">' +
            (quiz.idx + 1 >= quiz.items.length ? 'See result' : 'Next question') + '</button>'
          : '') + '</div>';
    }

    function interviewHtml() {
      var cats = [];
      course.interview.forEach(function (q) { if (cats.indexOf(q.cat) < 0) cats.push(q.cat); });
      var html = bar('Interview questions', course.interview.length + ' questions · frameworks · timed practice') +
        '<div class="micro-label">Answer frameworks</div>' + course.frameworks.map(function (f, i) {
          var open = reveal['fw' + i];
          return '<div class="pm-card"><button class="pm-card-head" data-action="reveal" data-id="fw' + i + '">' +
            '<b>' + esc(f.name) + '</b><span>' + (open ? '−' : '+') + '</span></button>' +
            (f.when ? '<p class="muted small">' + esc(f.when) + '</p>' : '') +
            (open ? '<ol class="pm-list">' + f.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' : '') +
            '</div>';
        }).join('');
      cats.forEach(function (cat) {
        var qs = course.interview.filter(function (q) { return q.cat === cat; });
        html += '<div class="micro-label">' + esc(cat) + ' (' + qs.length + ')</div>' + qs.map(function (q) {
          return row('open-interview', q.id, q.q,
            state.practised[q.id] ? 'Practised ✓' : q.framework, state.practised[q.id] ? '✓' : '');
        }).join('');
      });
      return html;
    }

    function timerLabel() {
      var mm = Math.floor(timerLeft / 60), ss = ('0' + (timerLeft % 60)).slice(-2);
      return timer ? '⏱ ' + mm + ':' + ss + ' — tap to stop'
        : '⏱ Start 2-minute practice';
    }
    function interviewDetailHtml(q) {
      var open = reveal[q.id];
      return bar('Interview practice', q.cat) +
        '<div class="pm-card"><p class="pm-question"><b>' + esc(q.q) + '</b></p>' +
        '<p class="muted small">Framework: ' + esc(q.framework) + '</p>' +
        '<div class="pm-actions"><button class="btn-outline" data-action="listen-q">🔊 Listen</button>' +
        '<button class="btn-outline" data-action="timer" data-role="timer-btn">' +
        timerLabel() + '</button></div>' +
        '<p class="muted small">Say your answer out loud, then reveal the outline and score yourself: ' +
        'correctness, structure, trade-offs, cost/safety, clarity.</p>' +
        '<button class="btn-primary pm-wide" data-action="reveal" data-id="' + esc(q.id) + '">' +
        (open ? 'Hide strong-answer outline' : 'Reveal strong-answer outline') + '</button>' +
        (open ? '<p class="pm-outline">' + esc(q.outline) + '</p>' +
          '<button class="btn-outline pm-wide" data-action="practised" data-id="' + esc(q.id) + '">' +
          (state.practised[q.id] ? '✓ Practised' : 'Mark as practised') + '</button>' : '') +
        '</div>';
    }

    function listHtml(kind) {
      if (kind === 'scenarios') {
        return bar('Practical scenarios', 'Decide your approach, then reveal the model') +
          course.scenarios.map(function (s) { return row('open-scenario', s.id, s.title, s.situation.slice(0, 90) + '…'); }).join('');
      }
      if (kind === 'projects') {
        return bar('Practical projects', 'Hands-on work with deliverable checklists') +
          course.projects.map(function (p) {
            var checks = state.projectChecks[p.id] || {};
            var n = p.deliverables.filter(function (_, i) { return checks[i]; }).length;
            return row('open-project', p.id, p.title, p.goal.slice(0, 90) + '…',
              n ? n + '/' + p.deliverables.length : '');
          }).join('');
      }
      if (kind === 'templates') {
        return bar('Starter templates', 'View, copy or share — fill in the prompts') +
          course.templates.map(function (t) { return row('open-template', t.id, t.title, t.purpose); }).join('');
      }
      if (kind === 'videos') {
        var html = bar('Video library — roadmap order', 'Verified free external videos by module — open in browser, internet needed');
        course.modules.forEach(function (m) {
          var vids = course.videos.filter(function (v) { return v.module === m.id; });
          if (!vids.length) return;
          html += '<div class="micro-label">' + esc(m.title) + '</div>' + vids.map(function (v) {
            return '<button class="pm-row" data-action="video" data-url="' + esc(v.url) + '">' +
              '<span class="pm-row-main"><b>▶ ' + esc(v.title) + '</b><span>' + esc(v.channel) +
              (v.why ? ' · ' + esc(v.why) : '') + '</span></span><span class="pm-chev">›</span></button>';
          }).join('');
        });
        return html;
      }
      if (kind === 'bookmarks') {
        var ids = Object.keys(state.bookmarks);
        return bar('Bookmarks', ids.length + ' saved lesson(s)') + (ids.length ? ids.map(function (id) {
          var f = findLesson(course, id);
          return f ? row('lesson', id, f.lesson.title, f.module.title) : '';
        }).join('') : '<p class="muted">No bookmarks yet. Tap ☆ Bookmark inside any lesson.</p>');
      }
      if (kind === 'completion') {
        var done = doneCount(), total = totalLessons();
        var quizLine = course.modules.map(function (m) {
          var b = state.quizBest[m.id];
          return '<li>' + esc(m.title) + ': ' +
            (typeof b === 'number' ? 'quiz best ' + b + '/' + m.lessons.length : 'quiz not taken') + '</li>';
        }).join('');
        return bar('Completion summary', 'In-app record only — not an accredited certificate') +
          '<div class="pm-card pm-result"><b>' + done + ' / ' + total + ' lessons</b>' +
          '<p>' + (done === total && total
            ? '✓ You finished every lesson in the AI Agents & GenAI course. Now ship the capstone project!'
            : 'Keep going — finish all ' + total + ' lessons to complete the course.') + '</p>' +
          '<ul class="pm-list">' + quizLine + '</ul>' +
          '<p class="muted small">Labs complete: ' + Object.keys(state.labsDone).length +
          ' of ' + counts(course).labs + ' · Projects started: ' +
          Object.keys(state.projectChecks).length + ' of ' + course.projects.length + '.</p>' +
          '<p class="muted small">Interview questions practised: ' +
          Object.keys(state.practised).length + ' of ' + course.interview.length + '.</p></div>';
      }
      return homeHtml();
    }

    function detailHtml(kind, id) {
      var item = null;
      var pool = kind === 'scenario' ? course.scenarios
        : kind === 'project' ? course.projects : course.templates;
      pool.forEach(function (x) { if (x.id === id) item = x; });
      if (!item) return homeHtml();
      if (kind === 'scenario') {
        var open = reveal[id];
        return bar(item.title, 'Practical scenario') +
          '<div class="pm-card"><div class="micro-label">Situation</div><p>' + esc(item.situation) + '</p>' +
          '<div class="micro-label">Work through it</div><ol class="pm-list">' +
          item.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
          '<button class="btn-primary pm-wide" data-action="reveal" data-id="' + esc(id) + '">' +
          (open ? 'Hide model approach' : 'Reveal model approach') + '</button>' +
          (open ? '<p class="pm-outline">' + esc(item.model) + '</p>' : '') + '</div>';
      }
      if (kind === 'project') {
        var checks = state.projectChecks[id] || {};
        return bar(item.title, 'Practical project' + (item.level ? ' · ' + item.level : '')) +
          '<div class="pm-card"><div class="micro-label">Goal</div><p>' + esc(item.goal) + '</p>' +
          (item.architecture ? '<div class="micro-label">Architecture</div><p>' + esc(item.architecture) + '</p>' : '') +
          '</div>' + (item.diagram ? diagramHtml(item.diagram) : '') +
          '<div class="pm-card"><div class="micro-label">Build steps</div><ol class="pm-list">' +
          item.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
          (item.code ? '<div class="micro-label">Code skeleton — copy &amp; run</div>' +
            '<pre class="pm-template ai-code">' + esc(item.code) + '</pre>' +
            '<div class="pm-actions"><button class="btn-primary" data-action="copy-code" data-id="' + esc(id) + '">Copy code</button>' +
            '<button class="btn-outline" data-action="share-code" data-id="' + esc(id) + '">Share code</button></div>' : '') +
          '<div class="micro-label">Deliverable checklist</div>' +
          item.deliverables.map(function (d, i) {
            return '<button class="pm-check-row" data-action="project-check" data-id="' + esc(id) +
              '" data-idx="' + i + '"><span>' + (checks[i] ? '☑' : '☐') + '</span>' + esc(d) + '</button>';
          }).join('') +
          (item.stretch.length ? '<div class="micro-label">Stretch goals</div><ul class="pm-list">' +
            item.stretch.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
          (item.evaluate ? '<div class="micro-label">How to evaluate it</div><p>' + esc(item.evaluate) + '</p>' : '') +
          '</div>';
      }
      return bar(item.title, 'Starter template') +
        '<div class="pm-card"><p class="muted">' + esc(item.purpose) + '</p>' +
        '<pre class="pm-template">' + esc(item.body) + '</pre>' +
        '<div class="pm-actions"><button class="btn-primary" data-action="copy-template" data-id="' + esc(id) + '">Copy template</button>' +
        '<button class="btn-outline" data-action="share-template" data-id="' + esc(id) + '">Share</button></div></div>';
    }

    function labHtml(m) {
      var lab = m.lab;
      return bar('Lab: ' + lab.title, m.title) +
        '<div class="pm-card"><div class="micro-label">Goal</div><p>' + esc(lab.goal) + '</p>' +
        '<div class="micro-label">Steps — do them on your computer</div><ol class="pm-list">' +
        lab.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' +
        '<div class="micro-label">Code — copy &amp; run</div>' +
        '<pre class="pm-template ai-code">' + esc(lab.code) + '</pre>' +
        '<div class="pm-actions"><button class="btn-primary" data-action="copy-lab" data-id="' + esc(m.id) + '">Copy code</button>' +
        '<button class="btn-outline" data-action="share-lab" data-id="' + esc(m.id) + '">Share code</button></div>' +
        '<div class="micro-label">Expected output</div><p>' + esc(lab.expected) + '</p></div>' +
        '<div class="pm-card"><div class="micro-label">Try it — check yourself</div><p><b>' + esc(lab.tryIt.q) + '</b></p>' +
        lab.tryIt.options.map(function (o, i) {
          var cls = 'pm-option';
          if (checkPick != null) {
            if (i === lab.tryIt.answer) cls += ' pm-option-right';
            else if (i === checkPick) cls += ' pm-option-wrong';
          }
          return '<button class="' + cls + '" data-action="check" data-idx="' + i + '">' + esc(o) + '</button>';
        }).join('') +
        (checkPick != null ? '<p class="pm-feedback">' +
          (checkPick === lab.tryIt.answer ? '✓ Correct. ' : 'Not quite. ') +
          esc(lab.tryIt.explain) + '</p>' : '') + '</div>' +
        '<button class="btn-primary pm-wide" data-action="lab-done" data-id="' + esc(m.id) + '">' +
        (state.labsDone[m.id] ? '✓ Lab completed — tap to undo' : 'Mark lab complete') + '</button>';
    }

    function render() {
      var html;
      if (view.name === 'home') html = homeHtml();
      else if (view.name === 'module') {
        var m = findModule(course, view.id);
        html = m ? moduleHtml(m) : homeHtml();
      } else if (view.name === 'lesson') {
        var f = findLesson(course, view.id);
        html = f ? lessonHtml(f) : homeHtml();
      } else if (view.name === 'lab') {
        var lm = findModule(course, view.id);
        html = lm && lm.lab.title ? labHtml(lm) : homeHtml();
      } else if (view.name === 'quiz') html = quizHtml();
      else if (view.name === 'interview') html = interviewHtml();
      else if (view.name === 'interview-detail') {
        var q = null;
        course.interview.forEach(function (x) { if (x.id === view.id) q = x; });
        html = q ? interviewDetailHtml(q) : interviewHtml();
      } else if (view.name === 'section') html = listHtml(view.id);
      else if (view.name === 'detail') html = detailHtml(view.kind, view.id);
      else html = homeHtml();
      /* Keep the search caret where it was (editing mid-word
         used to jump it to the end, and clearing the box lost
         focus entirely). */
      var prevSearch = null, caretStart = null, caretEnd = null;
      try {
        prevSearch = container.querySelector('[data-role="search"]');
        if (prevSearch && typeof document !== 'undefined' &&
            document.activeElement === prevSearch) {
          caretStart = prevSearch.selectionStart;
          caretEnd = prevSearch.selectionEnd;
        } else prevSearch = null;
      } catch (e) { prevSearch = null; }
      container.innerHTML = '<div class="pm-wrap">' + html + '</div>';
      var search = container.querySelector('[data-role="search"]');
      if (search && prevSearch) {
        search.focus();
        try {
          var len = search.value.length;
          search.setSelectionRange(
            caretStart == null ? len : Math.min(caretStart, len),
            caretEnd == null ? len : Math.min(caretEnd, len));
        } catch (e) { /* ignore */ }
      }
    }

    function go(next) { stopTimer(); view = next; render(); container.scrollTop = 0; }

    function copyText(text, doneMsg) {
      function fallback() {
        try {
          var ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          document.execCommand('copy'); document.body.removeChild(ta);
          toast(doneMsg);
        } catch (e) { toast('Copy did not work on this phone — long-press the text to copy it.'); }
      }
      if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast(doneMsg); }, fallback);
      } else fallback();
    }

    function onClick(ev) {
      var el = ev.target;
      while (el && el !== container && !(el.getAttribute && el.getAttribute('data-action'))) el = el.parentNode;
      if (!el || el === container) return;
      var action = el.getAttribute('data-action');
      var id = el.getAttribute('data-id');
      var idx = parseInt(el.getAttribute('data-idx'), 10);
      if (action === 'back') { api.back(); return; }
      if (action === 'module') { diagramSel = 0; go({ name: 'module', id: id }); return; }
      if (action === 'lesson') { checkPick = null; diagramSel = 0; go({ name: 'lesson', id: id }); return; }
      if (action === 'lab') { checkPick = null; go({ name: 'lab', id: id }); return; }
      if (action === 'lab-done') {
        if (state.labsDone[id]) delete state.labsDone[id];
        else { state.labsDone[id] = true; toast('Lab complete ✓'); }
        save(); render(); return;
      }
      if (action === 'section') {
        if (id === 'interview') go({ name: 'interview' });
        else go({ name: 'section', id: id });
        return;
      }
      if (action.indexOf('open-') === 0) {
        var kind = action.slice(5);
        if (kind === 'lesson') { checkPick = null; go({ name: 'lesson', id: id }); }
        else if (kind === 'lab') { checkPick = null; go({ name: 'lab', id: id }); }
        else if (kind === 'interview') go({ name: 'interview-detail', id: id });
        else go({ name: 'detail', kind: kind, id: id });
        return;
      }
      if (action === 'diagram-stage') { diagramSel = idx; render(); return; }
      if (action === 'check') { if (checkPick == null) { checkPick = idx; render(); } return; }
      if (action === 'done') {
        if (state.done[view.id]) delete state.done[view.id];
        else { state.done[view.id] = true; toast('Lesson complete ✓'); }
        save(); render(); return;
      }
      if (action === 'bookmark') {
        if (state.bookmarks[view.id]) delete state.bookmarks[view.id];
        else { state.bookmarks[view.id] = true; toast('Bookmarked ★'); }
        save(); render(); return;
      }
      if (action === 'listen') {
        var f = findLesson(course, view.id);
        if (f) speak(f.lesson.title + '. ' + f.lesson.concept + ' Key points: ' +
          f.lesson.keyPoints.join('. ') + '. Example: ' + f.lesson.example, f.lesson.title);
        return;
      }
      if (action === 'listen-q') {
        var q = null;
        course.interview.forEach(function (x) { if (x.id === view.id) q = x; });
        if (q) speak(q.q, 'Interview question');
        return;
      }
      if (action === 'quiz') {
        var m = findModule(course, id);
        quiz = { moduleId: id, items: moduleQuiz(m), idx: 0, score: 0, picked: null };
        go({ name: 'quiz' }); return;
      }
      if (action === 'quiz-pick') {
        if (quiz.picked != null) return;
        quiz.picked = idx;
        if (idx === quiz.items[quiz.idx].answer) quiz.score++;
        render(); return;
      }
      if (action === 'quiz-next') {
        quiz.idx++; quiz.picked = null;
        if (quiz.idx >= quiz.items.length) {
          var prev = state.quizBest[quiz.moduleId];
          if (typeof prev !== 'number' || quiz.score > prev) {
            state.quizBest[quiz.moduleId] = quiz.score; save();
          }
        }
        render(); return;
      }
      if (action === 'reveal') { reveal[id] = !reveal[id]; render(); return; }
      if (action === 'practised') { state.practised[id] = true; save(); render(); return; }
      if (action === 'timer') {
        if (timer) { stopTimer(); render(); return; }
        timerLeft = 120;
        timer = setInterval(function () {
          timerLeft--;
          if (timerLeft <= 0) { stopTimer(); timerLeft = 0; toast('Time up — reveal the outline and score yourself.'); }
          /* Update only the clock button — a full re-render every
             second churns the whole screen and steals focus. */
          var btn = null;
          try { btn = container.querySelector('[data-role="timer-btn"]'); } catch (e) { /* ignore */ }
          if (btn) btn.textContent = timerLabel();
          else render();
        }, 1000);
        render(); return;
      }
      if (action === 'project-check') {
        if (!state.projectChecks[id]) state.projectChecks[id] = {};
        if (state.projectChecks[id][idx]) delete state.projectChecks[id][idx];
        else state.projectChecks[id][idx] = true;
        save(); render(); return;
      }
      if (action === 'copy-code' || action === 'share-code' ||
          action === 'copy-lab' || action === 'share-lab') {
        var codeText = '', codeTitle = 'Code';
        if (action.indexOf('lab') >= 0) {
          var cm = findModule(course, id);
          if (cm) { codeText = cm.lab.code; codeTitle = cm.lab.title; }
        } else {
          course.projects.forEach(function (x) { if (x.id === id) { codeText = x.code; codeTitle = x.title; } });
        }
        if (!codeText) return;
        if (action.indexOf('share') === 0 && global.navigator && navigator.share) {
          navigator.share({ title: codeTitle, text: codeText }).catch(function () { /* cancelled */ });
        } else copyText(codeText, 'Code copied — paste it into your editor.');
        return;
      }
      if (action === 'copy-template' || action === 'share-template') {
        var t = null;
        course.templates.forEach(function (x) { if (x.id === id) t = x; });
        if (!t) return;
        if (action === 'share-template' && global.navigator && navigator.share) {
          navigator.share({ title: t.title, text: t.body }).catch(function () { /* cancelled */ });
        } else copyText(t.body, 'Template copied — paste it anywhere.');
        return;
      }
      if (action === 'video') {
        var url = el.getAttribute('data-url');
        if (opts.openLink) opts.openLink(url);
        else if (global.open) global.open(url, '_blank');
        return;
      }
    }
    function onInput(ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-role') === 'search') {
        searchQ = ev.target.value;
        render();
      }
    }

    /* Diagram stages are SVG <g role="button">, not buttons:
       Enter/Space selects the focused stage, and focus returns
       to that stage after the re-render. */
    function onKeydown(ev) {
      if (!ev || (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar')) return;
      var el = ev.target;
      while (el && el !== container && !(el.getAttribute && el.getAttribute('data-action') === 'diagram-stage')) el = el.parentNode;
      if (!el || el === container) return;
      ev.preventDefault();
      diagramSel = parseInt(el.getAttribute('data-idx'), 10);
      render();
      try {
        var again = container.querySelector('[data-action="diagram-stage"][data-idx="' + diagramSel + '"]');
        if (again && again.focus) again.focus();
      } catch (e) { /* ignore */ }
    }

    container.addEventListener('click', onClick);
    container.addEventListener('input', onInput);
    container.addEventListener('keydown', onKeydown);
    render();

    var api = {
      back: function () {
        stopTimer();
        if (view.name === 'lesson') {
          var f = findLesson(course, view.id);
          go(f ? { name: 'module', id: f.module.id } : { name: 'home' });
          return true;
        }
        if (view.name === 'lab') { go({ name: 'module', id: view.id }); return true; }
        if (view.name === 'quiz') { go({ name: 'module', id: quiz.moduleId }); return true; }
        if (view.name === 'interview-detail') { go({ name: 'interview' }); return true; }
        if (view.name === 'detail') {
          go({ name: 'section', id: view.kind + 's' });
          return true;
        }
        if (view.name !== 'home') { go({ name: 'home' }); return true; }
        return false;
      },
      destroy: function () {
        stopTimer();
        container.removeEventListener('click', onClick);
        container.removeEventListener('input', onInput);
        container.removeEventListener('keydown', onKeydown);
        container.innerHTML = '';
      },
      _state: function () { return state; },
      _view: function () { return view; }
    };
    return api;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY, COPY: COPY, DIAGRAMS: DIAGRAMS,
    normalize: normalize, counts: counts, searchAll: searchAll,
    moduleQuiz: moduleQuiz, diagramSvg: diagramSvg,
    findModule: findModule, findLesson: findLesson,
    loadState: loadState, saveState: saveState, mount: mount
  };
  global.KsriAiCourse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
