# AI Agents & GenAI — Complete Hands-on Course

Added 2026-12-27 at hadhvik's request, from two screenshots:
"Learn AI Agents in 2026 — 7 video roadmap" (LLM fundamentals,
building effective agents, RAG, LangGraph & orchestration, MCP,
end-to-end agentic AI, agent evaluation) and a GenAI career
roadmap (Python/Pandas/data visualisation/ML/DL basics, neural
networks/RNN/LSTM/model training, transformers/LLMs/how ChatGPT
works, LangChain/OpenAI/Hugging Face/chatbots/RAG, build and
deploy your own AI projects with Streamlit/GitHub). His words:
"Prepare a complete hands on course with pratical project. Add
under learning hub" and "Keep video links as well".

## What is in it

- Learning hub row "AI Agents & GenAI — Complete Hands-on
  Course" under a new "AI & GenAI" heading (lazy-loaded
  `www/ai-course.js` + `www/ai-course-data.js`, ~287 KB data;
  cold start unaffected, offline except external videos).
- 12 modules / 72 lessons merging both roadmaps in order:
  1 Python & Tools for AI, 2 Data with Pandas & Visualisation,
  3 ML & Deep Learning Basics, 4 Neural Networks, Transformers
  & LLMs, 5 Prompt Engineering & LLM APIs, 6 Embeddings, Vector
  Databases & RAG, 7 Building Effective Agents, 8 LangChain in
  Practice, 9 LangGraph & Orchestration, 10 MCP & Multi-Agent
  Systems, 11 Agent Evaluation, Guardrails & Safety,
  12 Deployment, End-to-End & Career. Each lesson: concept,
  key points, real-world example, common mistake, quick check
  with feedback, Listen (shared Pause/Resume/Stop bar),
  bookmark, mark complete.
- 12 hands-on code labs (one per module): goal, step-by-step
  instructions to run on his own computer, copy/share Python
  code, expected output, try-it check, mark lab complete.
  Early labs run with no API key (stdlib/Pandas/mock fallbacks);
  API labs read the key from an environment variable with a
  mock fallback so they still run without one.
- 15 tappable SVG diagrams/flow charts (7-step roadmap on the
  course home, one per module, plus multi-agent patterns and
  guardrail layers in projects) — tap a stage to read it.
- 12 practical projects graded Beginner → Advanced: CLI
  chatbot with memory, structured extractor, RAG over own
  documents, research agent, code assistant, data analyst
  agent, LangGraph workflow agent, multi-agent supervisor,
  MCP tool server, eval harness + guardrails, deployed
  Streamlit app, capstone end-to-end agentic product. Each:
  brief, architecture (words + diagram where useful), build
  steps, copy/share code skeleton, deliverable checklist,
  stretch goals, evaluation criteria.
- Interview bank: 96 interview questions (16 each: LLM
  fundamentals, RAG & data, Agents & tools,
  LangChain/LangGraph/MCP, Evaluation & safety, System design
  & career) with 6 answer frameworks, strong-answer outlines,
  2-minute timed practice and practised tracking.
- Practical scenarios: 24 debugging/design situations with
  structured steps and a model approach reveal.
- Starter templates (8): agent spec, RAG checklist, eval
  golden-set sheet, prompt template, MCP server README,
  project README, deployment checklist, interview sheet —
  view, copy or share.
- Video library: 24 verified free external videos, 2 per
  module, grouped by module in roadmap order so they can be
  watched in sequence (freeCodeCamp, Andrej Karpathy,
  3Blue1Brown, StatQuest, Anthropic, DeepLearning.AI, IBM
  Technology, AI Engineer, LangChain, Sequoia Capital,
  Nipun Batra). Every URL was verified live via YouTube
  oEmbed (title/author match) on 2026-12-27. Clearly labelled
  external; open in the system browser, need internet, not
  hosted by Ksri, may move or be removed by their owners.
- Progress, module quizzes with saved best scores, bookmarks,
  search across lessons/labs/questions/scenarios/projects/
  templates, completion summary. Elder-mode larger targets;
  code blocks scroll sideways.
- State in `ksri_ai_course_v1`, included in complete-backup
  stores (merge unions progress/labs, quiz best never
  lowered), with save-failure warning.

## Honest limits

- All lessons, labs, questions, scenarios, projects and
  templates were authored for Ksri in plain words — nothing is
  copied from the reels, any publication or any paid course.
  Framework/tool names are used generically. This course is not accredited; the completion summary is an in-app
  record only.
- The course teaches building AI apps on his own computer and
  cloud accounts. Ksri itself contains no on-device AI
  (removed 2026-12-06 on his order) and this course adds none.
- Labs/projects that call LLM APIs need his own API key.
  Provider free tiers and prices change — check the provider
  before spending. Never paste a real API key into chat, code
  that is shared, or GitHub; use environment variables.
- Library APIs (LangChain, LangGraph, MCP SDKs) evolve
  quickly; code skeletons show the pattern and may need small
  adjustments against current docs. That is stated in lessons.
- Phone proof pending: open the course from Learn, read a
  lesson + Listen pause/stop, open a lab and copy code, module
  quiz, a project checklist, search "MCP", open a video link,
  elder mode and dark mode.
