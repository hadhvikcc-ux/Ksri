# AI Engineer Mastery — 8 Areas, 160 Concepts

Added 2026-12-28 from hadhvik's screenshots of the
"master these 8 things / 160 concepts" AI-engineer roadmap
plus the 12 LLM inference concepts infographic:
"Add these courses to AI section with deep understanding
and animated concepts, hands on knowledge".

Learning hub → AI & GenAI → **AI Engineer Mastery**.
Lazy-loaded (`www/ai-engineer.js` + `www/ai-engineer-data.js`
load only on first open; cold start unaffected), offline
except external videos.

## Structure — 8 areas in roadmap order, 20 concepts each

1. **Backend** — HTTP/REST, API design, JWT/OAuth, Postgres,
   indexes, transactions, Redis, rate limiting, queues,
   background jobs, webhooks, idempotency, retries/backoff,
   timeouts, WebSockets/SSE, Docker, CI/CD, logging, metrics,
   load balancing. Build: URL shortener + rate limiter + job queue.
2. **LLM** — tokenization, transformers, self-attention,
   context window, KV cache, temperature/top-p, system
   prompts, few-shot, structured outputs, function calling,
   reasoning models, prompt caching, token pricing,
   hallucinations, multimodal, streaming, fine-tune vs prompt,
   LoRA, quantization, distillation. Build: streaming CLI
   chatbot + token counter.
3. **RAG** — embeddings, cosine similarity, chunking, vector
   databases, pgvector, HNSW, metadata filters, BM25, hybrid
   search, reranking, query rewriting, HyDE, contextual
   retrieval, parent-child chunks, document parsing, citations,
   GraphRAG, agentic RAG, Recall@k, MRR & nDCG.
   Build: chat with your PDFs, with citations.
4. **AI Agents** — tool calling, agent loop, ReAct, planning,
   reflection, short/long-term memory, MCP servers/clients,
   context engineering/compaction, handoffs, orchestrator-worker,
   state & checkpoints, human in the loop, stop conditions,
   error recovery, frameworks, A2A protocol, computer use.
   Build: calendar agent that books meetings.
5. **Evals** — golden datasets, error analysis, LLM as a judge,
   pairwise comparison, rubric scoring, faithfulness, answer
   relevance, context precision/recall, tool-call accuracy,
   trajectory evals, regression suites, evals in CI, online
   evals, A/B tests, user feedback, tracing, prompt versioning,
   cost & latency evals, red-team evals.
   Build: 50-question eval set for a RAG app.
6. **AI System Design** — model routing, fallbacks, semantic
   and prefix caching, token budgets, streaming replies, time
   to first token, throughput & latency, LLM gateway, provider
   rate limits, batch inference, async pipelines, multi-tenant
   design, RAG vs fine-tuning, context management, queue-based
   agents, idempotent tools, observability, cost per request,
   cost optimization. Build: mini LLM gateway (router + cache
   + fallback).
7. **AI Security** — prompt/indirect injection, jailbreaks,
   OWASP LLM Top 10, input guardrails, output validation, PII
   redaction, data leakage, least-privilege tools, tool
   sandboxing, secrets management, agent authorization, human
   approval, RAG access control, MCP server trust, data
   poisoning, content moderation, audit logs, rate-limit abuse,
   red teaming. Build: break your agent, then guard it
   (defensive framing; test only systems you own).
8. **Deployment** — API vs self-hosting, vLLM, continuous
   batching, PagedAttention, INT8 & 4-bit quantization, GGUF &
   local models, GPU types & memory, GPU vs API cost,
   autoscaling, cold starts, serverless inference, speculative
   decoding, model versioning, canary releases, shadow traffic,
   drift monitoring, latency SLOs, multi-region serving,
   fallback providers, cost dashboards.
   Build: serve an open model, measure cost per 1K requests.

The 12 inference concepts (prefill, decode, KV cache,
streaming, continuous batching, paged attention, prefix
caching, quantization, speculative decoding, mixture of
experts, tensor parallelism, pipeline parallelism) are woven
into areas 2/6/8 and the animated explainers.

## Counts (verified by tests)

- 8 areas, **160 concepts** (20 per area) with a mastery
  tracker (0/160); each concept card: intuition, how it works
  (math where relevant), trade-off, failure mode, interview angle.
- **48 deep lessons** (6 per area) with key points, example,
  common mistake, quick check, Listen (Pause/Resume/Stop),
  bookmark, mark complete; area quiz from lesson checks.
- **24 animated concept explainers** (schematic SVG, labelled
  as such): tokenization, self-attention, KV cache,
  prefill/decode, streaming, continuous batching, paged
  attention, prefix caching, quantization, speculative
  decoding, MoE routing, tensor/pipeline parallelism,
  embeddings & cosine, chunking, HNSW, hybrid search +
  reranking, agent loop/ReAct, context compaction, eval
  pipeline, model routing/gateway, prompt-injection defence,
  vLLM serving, autoscaling/cold starts, canary/shadow.
  Play/pause, prev/next, tap a stage, 0.5–2× speed, captions,
  Listen; reduced-motion removes the pulse and nothing
  auto-plays.
- **8 hands-on labs** (one per area): steps to run on his own
  computer, copy/share Python code, expected output, try-it check.
- **8 graded build projects** (one per area, the roadmap's
  "build karo" lines): brief, architecture, build steps, code
  skeleton, deliverable checklist, stretch goals, evaluation.
- **5 interactive calculators**: token cost, KV cache memory,
  GPU memory for weights, self-host cost per 1K requests,
  concurrency (Little's law). Approximate — prices/specs change.
- **96 interview questions** (12 per area) with frameworks and
  answer outlines, **24 system-design scenarios** with model
  answers, **8 templates/checklists**.
- **24 verified free external video links** (3 per area, in
  roadmap order), oEmbed-verified when added; open in the
  system browser, need internet.
- Search across concepts, lessons, labs, projects, animations
  and interview questions; progress/bookmarks/quiz bests/
  mastered concepts in `ksri_ai_engineer_v1`, included in
  complete-backup stores, with save-failure warning.

## Honesty and limits

Authored for Ksri in plain words — concept names are standard
engineering terms; no text or art copied from any reel,
infographic or paid course. Not accredited; the completion
summary says the portfolio projects are the proof. Prices,
GPU specs and provider limits are approximate and change —
check before spending. Labs/projects that call LLM APIs need
his own API key; never paste a real key into chat, shared
code or GitHub. This teaches building AI systems on his own
computer/cloud accounts; Ksri itself has no on-device AI
(removed 2026-12-06) and this course adds none. It is the
deeper engineering track next to AI Agents & GenAI (first AI
apps); the two cross-link instead of repeating. Animations
are schematics, not to scale, and no animation runs a real
model. Phone proof pending.
