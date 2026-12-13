// Scroll-anchoring decisions for the chat thread.
//
// Kept as pure functions so the cold-load path — where a thread's messages
// arrive after the shell has already painted — can be tested without layout.
//
// Two separate questions:
//   1. should the thread jump to its latest message right now?
//   2. should a newly arrived message pull the reader down?

/**
 * True when a thread that has content and is not yet anchored for this session
 * should land on its latest message.
 *
 * `anchoredSessionId` is the session that has already been anchored; matching it
 * means the reader has had their position established (or has scrolled away on
 * purpose) and must not be moved again.
 */
export function shouldAnchorToLatest({ anchoredSessionId, sessionId, scrollHeight, clientHeight }) {
  if (!sessionId) return false;
  if (anchoredSessionId === sessionId) return false;
  // Nothing to scroll yet: the messages have not painted. The caller keeps
  // observing and calls again when they have.
  if (!(Number(scrollHeight) > Number(clientHeight) + 4)) return false;
  return true;
}

/**
 * True when a new message should follow the bottom, i.e. the reader is already
 * within `threshold` pixels of it. Scrolling back through history must never be
 * yanked away.
 */
export function shouldFollowNewMessage({ scrollHeight, scrollTop, clientHeight, threshold = 120 }) {
  const remaining = Number(scrollHeight) - Number(scrollTop) - Number(clientHeight);
  if (!Number.isFinite(remaining)) return false;
  return remaining < threshold;
}
