# Background creation builds

Creation briefs (`@website`, `@game`, `@app`, `@motion`, or "build/create/make …
website/page/app/game/tool/dashboard…") now run in a detached turn so the app
shell stays interactive while Corez builds.

## Behaviour

- The prompt is sent from a new or existing chat as usual, but the generation
  runs in a `BackgroundTurnRunner` hook instance with its own abort controller
  and streaming buffers. The foreground chat never sets the global "thinking"
  state.
- The chat that owns the build shows a small pulsing dot in the sidebar (the
  ChatGPT-style working indicator) and, when open, a status line:
  “Corez is building this in the background — you can switch chats and keep
  talking.”
- While that build runs, the user can open another chat and send normal
  messages. Those turns use the normal foreground path, so they are not blocked
  by the build. Multiple builds can run in different chats at once.
- The build chat's composer shows its stop control; stopping aborts that build
  only. Other chats are unaffected.
- A durable `assistant_activity` row is written before the build starts,
  updated while it runs, and marked completed/failed/canceled. The Activity
  screen (sidebar → Activity) lists it with a Resume action after a refresh.
- When the build finishes, the assistant message is appended through the same
  session state/persistence path as a normal turn (including the chat title
  refresh), the status line disappears and the sidebar dot clears.
- New chats are created before the detached turn starts, so the first build in
  a fresh conversation is backgrounded too.

## Deliberate limits

- Non-creation chat turns still use the single foreground stream; the app does
  not run two foreground streams in parallel. Background builds are the
  parallel lane.
- Background jobs live in the page. A refresh resumes only the foreground
  pending turn (`corez_pending_request`); detached builds are not resumed after
  a reload.
- Background builds do not auto-open the canvas; the finished message carries
  the normal “Open Canvas Preview” action.
- Conversation mode keeps its existing serialized behaviour.

## Files

- `src/components/BackgroundTurnRunner.jsx` — detached hook instance + one-shot start.
- `src/hooks/useChatTurnExecution.js` — `isCreationPrompt` and the
  `persistPendingRequest` opt-out so detached turns cannot overwrite the
  foreground refresh checkpoint.
- `src/App.jsx` — creation routing, background job registry, stop handling,
  sidebar `workingSessionIds`, status line.
- `src/components/Sidebar.jsx` / `src/index.css` — working dot + status styles.
- `tests/background-intent.test.js`, `tests/background-builds.test.jsx` —
  prompt classification, dot visibility and detached-runner wiring.
