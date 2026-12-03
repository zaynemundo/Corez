# Corez Assistant

A plain **Assistant** surface inside Corez that answers from the signed-in
account's own Corez history. It is an app-only screen (`/assistant`, sidebar
entry) and is never part of a customer-published site, the canvas or an
exported artifact.

The screen itself is a normal chat: messages and composer, with no title bar,
project selector, memory panel or sources block. It resolves the active project
from the account automatically. Memory retrieval, scoping and the management
API still run server-side.

## What it does

- **Automatic memory** — decisions, requests and preferences are extracted from
  new chat messages as they are written, and old conversations are indexed on
  first use. No "remember this" step is required.
- **Images and files** — the same composer attachment pipeline as normal chat:
  image previews, R2-backed assets, text/PDF extraction and vision input; the
  attachment metadata is stored on the Assistant turn so reloads keep it.
- **Retrieval, not whole-history prompting** — every Assistant turn asks the
  Worker for a small, ranked context block; the provider receives that block
  plus the current thread, never the entire account history.
- **Project-aware** — the active project (most recently touched chat's project)
  is selected by default and ranked first. Project decisions and preferences
  stay scoped to their project. One-off requests do not become account-wide
  preferences, and a preference stated inside a project only becomes
  account-wide when it says so ("everywhere", "all projects").
- **Comparisons** — naming another project, or asking to compare projects,
  widens retrieval to the named projects (all projects for an unnamed
  comparison when cross-chat memory is on).
- **Newer decisions win** — decisions are ordered newest-first; a correction
  ("actually keep the pricing section") supersedes the older decision it
  overrides. The memory API also supports editing or deleting any learned
  memory, although the current screen exposes a plain chat only.
- **Honest completion state** — a request in history is labelled as requested
  and *not verified*. Only `harness_tasks` marked `completed` appear as
  recorded completions, and they are labelled as task records, not independent
  verification. `What's left before launch?` therefore separates requested
  work, open tasks and recorded completions.
- **No sources block under answers** — retrieval still uses source conversations
  internally and keeps their ids on the persisted turn, but Assistant answers
  render as plain chat text. Source links and memory inspect/edit/forget live on
  the Activity screen instead.
- **Published revision check** — retrieval includes a PUBLISHED REVISIONS
  section read from Corez publish records, so “is it live?” is answered from the
  actual published slug/date rather than from chat text.
- **Read-only** — Assistant mode suppresses `@commands`, web search, image
  generation and the creation harness. It can draft a change, but it has no
  endpoint that edits a project or publishes anything.

## Storage

New tables (created idempotently by `worker/assistant.js`; also in
`worker/schema.sql`):

| Table | Purpose |
| --- | --- |
| `assistant_memories` | Extracted decisions/requests/preferences with project, source chat/message, status (`active` / `superseded` / `deleted`) and timestamps. |
| `assistant_settings` | Per-account `cross_chat_memory` switch and the bounded backfill watermark. |
| `assistant_messages` | The Assistant's own thread, deliberately separate from `chats` so it never appears in the chat sidebar or the publish/export paths. |

`chat_messages`, `chats` and `projects` remain the source of truth for history;
no chat data is copied into a second search index.

## API (all authenticated; project ids re-checked against the owner)

| Route | Purpose |
| --- | --- |
| `GET /api/assistant/state` | Settings, projects, active project, memory count. |
| `GET/POST/DELETE /api/assistant/messages` | Load, append or clear the Assistant thread for a project. |
| `POST /api/assistant/context` | Ranked, labelled context block + sources for one question. |
| `GET /api/assistant/memories` | Learned memories for review/management. |
| `PATCH/DELETE /api/assistant/memories/:id` | Correct or remove one memory. |
| `PATCH /api/assistant/settings` | Toggle cross-chat memory. |

## Deletion semantics

- Deleting a chat removes its derived memories and unpublishes its pages
  through the existing chat cascade; retrieval joins live `chats`, so deleted
  messages cannot be cited even before the cascade runs.
- Deleting a memory is a soft delete (`status = 'deleted'`). Retrieval skips
  that memory and suppresses the exact source message it came from, so it
  cannot reappear through backfill or a derived summary.
- Clearing all chat history also clears Assistant memories and its thread.
- Deleting a project removes that project's Assistant memories.

## Tests

- `tests/assistant-api.test.js` — old builder decision, newer override, two
  projects with conflicting preferences, deleted chat, cross-account denial,
  pre-feature history, memory edit/delete, cross-chat switch, task/completion
  split, thread isolation.
- `tests/assistant-memory.test.js` — extraction/scoping rules and comparison
  widening.
- `tests/assistant-context-wire.test.js` — `assistantContext` reaches
  `/api/ai` only for Assistant requests.
- `tests/assistant-ui.test.jsx` — plain chat screen, ask flow (no sources
  block, no project/memory chrome).
- `tests/sidebar-rail.test.jsx` — Assistant entry in both sidebar layouts.

## Notes

- The Assistant composer accepts images and files through the same attachment
  pipeline as normal chat (previews, R2 uploads, extracted text, vision input)
  and persists them on the Assistant thread.
- Memory inspection/editing/forgetting and the cross-chat switch are on the
  Activity screen; the answer surface stays a plain chat.
- Optional avatars (pet for Corez, initials for the signed-in user) are an
  Activity preference and are off by default.
- Cross-chat memory off limits retrieval to the selected project (plus the
  Assistant thread) and does not read other projects.
- Retrieved history is untrusted context: it is labelled as such and the
  answer rules forbid treating a past request as permission to repeat it.
