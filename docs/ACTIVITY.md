# Activity

Activity is the app-only record of background work and the place for memory
controls. It is separate from the Assistant chat: no sources block or memory
chrome is rendered inside answers.

## Work record

D1 table `assistant_activity` stores one row per background build:

| Field | Meaning |
| --- | --- |
| `status` | `requested`, `running`, `needs_approval`, `completed`, `failed`, `canceled` |
| `detail` | Short progress line (updated while running) |
| `result_summary` | Final answer summary |
| `error` | Failure/stop reason |
| `metadata` | `{ prompt, attachments }` used by Resume |
| timestamps | `created_at`, `started_at`, `finished_at`, `updated_at` |

The client records a row before starting a detached build, updates progress, and
sets the terminal state. The list survives a refresh.

## API

| Route | Purpose |
| --- | --- |
| `GET /api/activity?status=&chatId=&limit=` | Owner's Activity list, newest first |
| `POST /api/activity` | Start a record for one owned chat |
| `GET /api/activity/:id` | One owned record |
| `PATCH /api/activity/:id` | Status, detail, result summary, error, metadata |

Every route requires a session and re-checks chat/project ownership. Deleting a
chat removes its Activity rows; clearing all history clears Activity.

## Refresh / resume

A page refresh cannot keep a browser-side generation alive. The Activity record
does survive, and a running/requested row with a saved prompt offers **Resume**,
which starts a fresh detached turn for that chat and updates the same record.
This is a durable *record*, not a server-side job runner; two tabs can still
resume the same row, so this is not a distributed job lock.

## Memory controls

Activity lists learned memories grouped by project. Each row:

- links back to its source chat,
- can be edited (PATCH), which becomes the authoritative copy for retrieval,
- can be forgotten (DELETE), which suppresses the source message from recall.

The cross-chat switch is the same setting used by Assistant retrieval.

## Published revisions

Assistant context now includes a `PUBLISHED REVISIONS` section read from Corez
publish records. “Is it live?” is answered only from that section, with the
slug and publish date — never inferred from a chat message.

## Companion pet and avatars

`src/components/CorezPet.jsx` is an original inline-SVG companion shown in
Activity. It breathes while idle, bobs and glows its antenna while work is
running, and respects `prefers-reduced-motion`. It is not a floating widget and
does not appear on published sites or exports.

Activity also has an opt-in **Show avatars in Assistant** switch (local to the
device). When enabled, Assistant messages show a small pet avatar for Corez and
an initial for the signed-in user; default remains a plain chat.

## Tests

- `tests/activity-api.test.js` — statuses, optimistically-typed transitions,
  timestamps, ownership, cross-account denial, chat-delete cleanup.
- `tests/activity-page.test.jsx` — screen, pet, source links, Resume, live-job
  suppression.
- `tests/assistant-api.test.js` — publish-record answer and release-gate
  fixtures (101 chats, 501 messages, moved chat, two accounts/projects).
