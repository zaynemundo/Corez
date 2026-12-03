# Reminders and Notifications

Scheduled reminders are a first-class, app-only surface next to the Assistant:
the user schedules one, Corez delivers a notification when it is due, and the
in-app inbox keeps the record. No reminder ever becomes part of a published
site, an export or a chat in the sidebar.

## Scheduling from the Assistant

Two phrasings are recognised in the Assistant composer:

```
/remind tomorrow 9:00 check the pricing page
remind me in 2 hours to stretch
```

The parser is deterministic (no model call): the time is resolved in the
browser's timezone and the title is the remaining text. Supported forms:

| Form | Example |
| --- | --- |
| Relative | `in 30 minutes`, `in 2 hours`, `in 3 days` |
| Day word + time | `tomorrow 9am`, `friday 17:00`, `monday at 9` |
| Day word alone | `tomorrow` (09:00), `tonight` (20:00) |
| Absolute | `2026-12-05 14:30`, `2026-12-05` (09:00) |
| Bare clock time | `at 9pm` — today, or tomorrow when that time has passed |

A weekday that already passed rolls forward seven days. A message with no time
is answered with a request for one; a time in the past is refused. Both the
question and the confirmation are saved to the Assistant thread, and the
reminder is created with `source = 'assistant'`.

The Reminders panel also supports cancelling an upcoming reminder, and the API
supports creating one without the Assistant.

## Delivery

| Path | When |
| --- | --- |
| Cron sweep (`*/2 * * * *`) | Backstop: due reminders become notifications even when no app is open |
| Inbox poll (`GET /api/notifications`) | Opportunistic: an open app sees a due reminder on its next poll |

Delivery is idempotent: the notification row is inserted with a partial unique
index on `schedule_id`, then the reminder moves `pending → delivered` only if it
is still pending. Running the sweep twice never produces two notifications.

The client polls once a minute and arms a local timer for the next due time, so
a reminder due in ten minutes alerts then, not at the next poll. When the tab is
in the background and the user granted permission, the browser shows a desktop
notification; otherwise the bell badge updates. Desktop alerts while Corez is
open need no push keys or service worker.

## API

All routes require a session and re-check project/chat ownership on write.

| Route | Purpose |
| --- | --- |
| `GET /api/schedules?status=pending\|all&limit=` | Pending reminders (soonest first) or history, plus the pending count |
| `POST /api/schedules` | Create — `{ title, dueAt, note?, projectId?, chatId?, source? }` |
| `PATCH /api/schedules/:id` | Edit text/time, complete or cancel; editing the time reopens a delivered reminder |
| `DELETE /api/schedules/:id` | Remove a reminder |
| `GET /api/notifications?limit=` | Inbox and unread count (delivers that user's due reminders first) |
| `POST /api/notifications/read` | `{ all: true }` or `{ ids: [...] }` |
| `DELETE /api/notifications` | Removes read rows; `?all=1` removes everything |

Limits: title 160 chars, note 500, 200 pending reminders per account, due time
up to two years ahead, 120 requests/minute per client.

## Storage

| Table | Purpose |
| --- | --- |
| `assistant_schedules` | Reminder text, due time, project/chat scope, status (`pending` / `delivered` / `completed` / `canceled`), source and timestamps. |
| `assistant_notifications` | Inbox rows (`kind = 'schedule_due'`), the read receipt and a link back to the Assistant. |

Read notifications age out after 90 days (cron, 03:00 UTC). Unread ones stay
until the owner sees them. Deleting a chat or a project does not delete a
reminder: it is the user's own note, not data derived from the chat.

## Assistant context

`POST /api/assistant/context` includes an `UPCOMING REMINDERS` block scoped like
tasks (the active project, plus named projects when cross-chat memory is on), so
"what is coming up?" and "plan my next steps" can use real scheduled items.
The block is labelled as user-scheduled notes, never as proof that work was
done.

## Tests

- `tests/reminder-parser.test.js` — exact instants for every supported form,
  missing/past times, ordinary conversation.
- `tests/schedules-api.test.js` — auth, ownership, validation, complete/cancel/
  delete, cron delivery exactly once, opportunistic delivery, read/clear,
  Assistant context inclusion.
- `tests/reminder-ui.test.jsx` — the composer schedules without calling the
  model, asks for a missing time, and leaves ordinary questions on the model path.
- `tests/notifications-ui.test.jsx` — unread badge, panel contents, mark-all-read,
  cancelling a reminder.
