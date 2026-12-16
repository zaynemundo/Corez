# New-Corez

## Commands

Type a command (`@`) at the start of any chat message for an explicit, unambiguous intent — the command token is stripped before the prompt reaches any model, so the AI is never confused by it:

- **`@website <description>`** — creates a website or web page (forces the app/website creation path with Awwwards design inspiration).
- **`@game <description>`** — creates a game (forces the game creation path).
- **`@research <topic>`** — runs a full research pipeline: searches the web (DuckDuckGo + Wikipedia through the worker), writes a comprehensive report grounded in the real results with cited sources, and delivers it as a downloadable PDF in the preview canvas (`Download .pdf` / `Print / Save as PDF`). The PDF is printed by Browser Run (`POST /api/pdf/report`) so Arabic, CJK, Cyrillic and emoji text survives; a client-side ASCII PDF is the offline fallback when rendering is unavailable. If no reliable results come back, CoreZ reports honestly instead of inventing content.
- **`@image <prompt>`** — generates an AI image or artwork from the description using the configured image generation model (e.g. FLUX), supporting optional reference images from attachments or conversation history.
- **`@motion <brief>`** — directs a short motion film in the preview canvas. The brief is routed to one of eight art worlds (Noir Editorial, Editorial Warmth, Kinetic Pop, Signal Grid, Organic Calm, Brutalist Signal, Riso Print, Chrome Future), each with its own palette, typography, scene rhythm and transition. The script is written around the subject rather than a fixed template, cuts land on the BPM grid, and a WebAudio score is generated for the film. **Export .webm** records video + audio, and **Publish** shares the playable film page. The same brief always directs the same film; a new brief directs a new one. See [docs/MOTION.md](docs/MOTION.md).

## Hosted AI routing

Corez deploys the Vite application and its AI endpoints together as a Cloudflare Worker. Public users call `/api/ai` for text and multimodal conversations and `/api/image` for image generation. Model selection is controlled server-side and cannot be overridden by the browser.

### Text and multimodal requests

When `OPENCODE_GO_API_KEY` (or `OPENCODE_API_KEY`) is configured, `/api/ai` routes exclusively through the **OpenCode Go API**, with DeepSeek V4.1 Flash Fast as the primary model and DeepSeek V4.1 Flash plus Muse Spark 1.3 Contributor available only as explicit rollbacks. There is no OpenRouter text fallback — `/api/ai` uses `OPENCODE_GO_API_KEY` only:

1. **OpenCode Go** — `OPENCODE_GO_API_KEY` / `OPENCODE_API_KEY`, endpoint `OPENCODE_ENDPOINT` (default `https://opencode.ai/zen/go/v1/responses`), model `OPENCODE_MODEL` (default `deepseek-v4.1-flash-fast`).

All chat, coding, app & swarm requests use `deepseek-v4.1-flash-fast` unless overridden. The model list is server-controlled: client-supplied `body.model` is never trusted. The chat provider can be disabled with `OPENCODE_GO_DISABLED` (any truthy value). The provider key never leaves the worker, and the content returned to users is provider-neutral. Image generation (`/api/image`) still uses `OPENROUTER_API_KEY` separately when configured.

Transient failures (408, 429, 5xx, network) are retried with adaptive exponential backoff (750 ms base, doubling, jittered, honouring the provider's `Retry-After`, single sleeps capped at 30 s) until the provider recovers, the client disconnects, or the failure is classified permanent (401/403/400/unsupported model — never retried). Reasoning-only replies get one continuation nudge. When the provider cannot recover within one request's practical window, the retry schedule is persisted (`retry/<provider>/<task>` records) and the request answers `200 { taskId, status: "retry-scheduled", retryAfterSeconds }`; resending the same messages resumes the exact task, so no work is restarted. Clients can poll `GET /api/task/<taskId>` for the exact eligibility time (`retryAfterSeconds` / `nextEligibleAt`) while the schedule is persisted — a missing record means the task is no longer deferred. Permanent failure of the provider ends in an honest `502`. Cloudflare Workers AI is not used for chat.

Generations run as long as the model needs: no timeouts and no output token caps (`max_tokens` is never sent to any provider). The only abort is the client disconnecting (Stop button).

### The live "Thinking" panel

The chat UI renders the model's reasoning as a collapsible "Thinking" panel while it works. On the Responses API the request carries `reasoning: { effort, summary: 'auto' }` plus `store: true` and `include: ['reasoning.encrypted_content']` — the transport fields the gateway needs to emit summaries. A gateway that rejects those fields answers `400`, and the request is retried once without them so the answer still streams. Set `OPENCODE_RESPONSES_STORE=false` when responses must not be stored; the panel then records an honest "no live reasoning summary was returned" state instead of inventing one. Reasoning is redacted before it reaches the client (provider names never appear) and is never mixed into the answer; when the answer starts, the panel collapses only once there is reasoning to hide, so it cannot silently disappear before the model has streamed any.

Conversation history is sent in full below the platform body guard; only when a request approaches the guard are older redundant turns compacted with a real generated summary and persisted retrievable records (exact code, errors, requirements and the latest user turn are always preserved verbatim).

### Publishing creations

The canvas preview's **Publish** button shares the current creation as a short public link (`corez.pro/asyag23-123`). Publishing is available on every plan: Free publications carry a small "Made with Corez" badge injected server-side, while Standard and Premium publish badge-free and can customize the slug. The worker stores the formatted preview document in R2 under `publish/<slug>.json` and serves it at the bare root path to anyone, sandboxed with the same CSP as the in-app preview. Publishing again updates the same link: identical content, a revised version from the same chat session, and multi-page sub-pages all republish under the existing slug rather than creating duplicates.

Only the app document itself is published: conversation history, session IDs, and prompts are never sent to `/api/publish` (the endpoint ignores them even if a client sends them), and the shared page contains nothing but the app.

### Image generation

`/api/image` generates images through OpenRouter when `OPENROUTER_API_KEY` is configured. The worker uses Google Nano Banana 2 lite (`google/gemini-3.1-flash-lite-image`) for image generation. `OPENROUTER_IMAGE_MODEL` overrides the model with a single model. The image is stored in R2 when `ASSET_BUCKET` is available and returned as a public `/api/assets/...` URL; otherwise the provider's image URL is returned directly. Client disconnects abort generation. Without `OPENROUTER_API_KEY` the endpoint returns an honest `503` — no image provider is configured and text providers are never used as fake image providers.

`OPENCODE_GO_API_KEY` (or `OPENCODE_API_KEY`) is the only required Worker secret for text AI; `OPENROUTER_API_KEY` is optional for image generation only.

### Design references

`/api/inspiration` returns real award-winning site references (title, live URL, design notes) that are injected into app/website build prompts. The scrape costs one Awwwards category page plus up to three site-detail pages, so the parsed result is cached per category in the `INSPIRATION_CACHE` KV namespace (`corez-inspiration-cache`): a fresh entry is served with no network call at all, older entries are refreshed, and a failed refresh falls back to the stale copy instead of returning nothing. The binding is optional — without it the endpoint behaves exactly as before, uncached. The response reports which path served it in `meta.cache` (`fresh`, `refreshed`, `stale`, `miss`).

Repository-agent mode (`mode: "repository-agent"`) is disabled on deployments without a bound workspace. If a `WORKSPACE_BINDING` is ever configured, requests must present a matching `WORKSPACE_OPERATOR_KEY` bearer token; without that secret configured the mode is never executed.

### Online multiplayer

Generated games can request real online multiplayer via the COREZ game protocol. A Cloudflare Durable Object (`GameRoom`) is the authoritative server for each room; clients connect over WebSocket at `wss://<host>/api/game/ws/<roomId>` where `<roomId>` is a short lowercase id (e.g. `dm-123`).

Client → server messages (JSON):

- `{"type":"join","name":"PlayerOne"}` — join the room (up to 8 players)
- `{"type":"input","keys":{"up":true,"down":false,"left":false,"right":true}}` — movement input
- `{"type":"shoot","dx":1,"dy":0.2}` — fire toward the direction vector

Server → client messages (JSON):

- `{"type":"welcome","playerId":"a1b2c3d4","roomId":"dm-123","players":[...]}` — on join
- `{"type":"state","tick":42,"players":[{"id","name","x","y","color","score"}],"bullets":[{"x","y","ownerId"}]}` — ~20 Hz authoritative state in normalized 0..1 arena coordinates
- `{"type":"kill","killerId","victimId","killerName","victimName"}`
- `{"type":"player_joined","player":{...}}` / `{"type":"player_left","playerId","name"}`
- `{"type":"error","message":"Room is full."}`

The server simulates movement and bullet hits authoritatively; clients render the received state and map 0..1 coordinates onto their canvas. The system prompt instructs the model to use this protocol instead of inventing a backend.

## Security notes

- AI-generated apps and games render inside sandboxed iframes (`allow-scripts`, no same-origin, no modals/popups). Generated code cannot read the page, cookies, or local storage, and it cannot navigate the parent.
- `/api/apps` and `/api/memory` are anonymous: the `sessionId`/`userId` string is the only access credential, so choose unguessable values — anyone who knows one can read or delete that data. All storage key segments are validated (`[A-Za-z0-9._-]`, no slashes, no leading dots) on every R2-backed endpoint.
- Provider requests abort when the client disconnects (Stop button), so no tokens are spent on abandoned generations.
- Authentication fails closed: `wrangler.jsonc` declares `ENVIRONMENT=production`, and a production deployment without `AUTH_SECRET` refuses protected `/api/*` routes with a retryable 503 (`code: auth_not_configured`) instead of granting the development identity. The dev bypass exists only on non-production hosts (localhost, `*.test`) or when an environment explicitly declares itself development.
- Password recovery is single-use and revokes sessions: the reset token is claimed with a conditional update in the same batch as the password write (two simultaneous uses cannot both succeed), the reset bumps `users.password_changed_at`, and every session JWT issued before it carries an older `pwd_at` claim and stops verifying. Reset links are never written to logs when no email provider is configured.
- One Ziina checkout can never erase another's ownership: activating a plan marks other live pending checkouts as superseded (kept as attribution) instead of deleting them, so a late-completing payment can still be verified and settled for the right account.

## Local Intent Training & Classification

Corez routes public user prompts using a deterministic local text classifier trained on a synthetic, reviewed dataset. This classifier operates entirely in-browser and requires no network calls, API keys, or external npm dependencies.

### Intent Taxonomy

Corez uses six canonical runtime intent labels:

- `app`: Interactive web tools, applications, games, calculators, prototypes, and dashboards.
- `code-help`: Code diagnosis, explanation, fixing, testing, and refactoring.
- `writing`: Drafting, rewriting, summarising, and polishing prose.
- `explanation`: Plain-language explanations and comparisons.
- `general`: Greetings, advice, ambiguity, and requests without a specialist deliverable.
- `swarm`: Complex requests that explicitly require multi-agent orchestration or planning.

The trained classifier covers the five deliverable labels (`app`, `code-help`, `writing`, `explanation`, and `general`). The deterministic rule fallback can additionally emit `swarm`. Unsupported or retired client intent values are normalised to `general` by the Worker.

### Training & Evaluation Commands

- **Train Model**: `npm run train:intents`
  Validates `data/intents-dataset.json`, trains the deterministic multinomial Naive Bayes classifier, evaluates its metric gates, verifies byte-for-byte determinism, and updates `src/data/intent-classifier-model.json`.
- **Offline Evaluation**: `npm run evaluate:intents`
  Evaluates the committed classifier against its held-out examples without modifying the model artifact.
- **Hosted Quality Evaluation**: `npm run evaluate:ai -- https://<deployed-worker-host>`
  Evaluates the public `/api/ai` endpoint against the live intent suite.

### Runtime and fallback behaviour

`analyzePublicUserIntent(prompt)` uses the trained model when its confidence and out-of-vocabulary gates are satisfied. Otherwise, Corez uses deterministic pattern rules for novel or ambiguous prompts. The Worker independently validates the supplied intent label before adding adaptive instructions to the system prompt.

## Live web search

Requests that need current information ("latest news", "search the web", "what happened in 2026", live weather/scores/prices) route to `POST /api/search` before the general AI route. The Worker searches with a provider chain that requires **no API keys**:

- **DuckDuckGo Instant Answer** first.
- **Wikipedia** as the second provider.

The browser never receives provider credentials. The hosted AI answers using the real results as grounding and cites its sources; when the hosted AI is unavailable the user is shown the actual sources (title + URL) instead of fabricated facts. If every provider returns nothing, CoreZ reports honestly — it never invents search results.

## Awwwards design inspiration

App and site requests are enriched with real award-winning site references from **Awwwards**. CoreZ fetches the matching Awwwards category page (`/api/inspiration`), extracts the actual award-site slugs from the server-rendered HTML, and injects `{ title, url }` references into the design prompt — so the model has concrete visual direction (layout, typography, colour, interaction quality) instead of only generic design tokens. Game requests do not use web-design references; they derive art direction from the requested genre, setting, mechanics, and any explicit style. Category detection covers e-commerce, portfolio, agency, SaaS, editorial, architecture, art, fashion, food, travel, music, mobile, web3, education, events, and wellness.

The client-computed execution prompt (with the Awwwards design principles) now also reaches the model via `/api/ai`. Inspiration is strictly best-effort: an unreachable Awwwards page yields an empty reference list and the request continues with static design tokens — CoreZ never fabricates inspiration sites.

## Cloudflare Worker deployment

Corez deploys the Vite SPA, `/api/ai`, and `/api/image` together as the `chat` Cloudflare Worker. Local Wrangler commands require Node.js 22 or later.

```text
Build command: npm run build
Deploy command: npx wrangler deploy
Root directory: /
Production branch: main
```

### Durable task execution

`POST /api/tasks` never runs model work inside the HTTP invocation. The task
document is persisted first (D1 when the `DB` binding exists, R2 otherwise),
then execution is handed to the `TASKS_QUEUE` Cloudflare Queue consumer. The
consumer runs the same `AgentHarness` with `executeTask(taskId)`, which is
idempotent: terminal tasks are skipped, an atomic lease blocks duplicates, and
provider retry schedules become queue redeliveries. An HTTP disconnect or an
evicted isolate therefore cannot cancel or duplicate a task — only an explicit
`POST /api/tasks/:id/cancel` does.

Create the queue once before the first deploy that uses it (the versioned
deploy pipeline in CI does not create queues itself):

```text
npx wrangler queues create corez-tasks
```

A failed queue send never downgrades to inline execution. The dispatcher
writes the intent to the D1 dispatch outbox (`harness_task_dispatches`) before
every send; if the send throws, the accepted response is `dispatch:
"deferred"` and a sweeper re-sends the record — from the Worker scheduled
handler (cron `*/2 * * * *`, deployed with `npx wrangler triggers deploy`) and
from every queue batch. When neither the queue nor a durable record is
available the API answers a retryable `503` instead of accepting work it
cannot dispatch. Inline execution happens only with an explicit
`TASK_INLINE_FALLBACK=true` opt-in; attached to `ctx.waitUntil` it extends the
invocation for up to 30 seconds after the response — enough for tests and
local development, not a durability guarantee for long jobs.

Task ownership (leases) and event ordering live in SQLite-backed D1 tables
(`harness_tasks`, `harness_task_events`, `harness_task_leases`,
`harness_task_dispatches`); R2 keeps the larger session-log artifacts under
`tasks/<taskId>.session.json`.
