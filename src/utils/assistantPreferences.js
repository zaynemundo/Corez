// Small, local display preference for the Assistant chat. Stored on this
// device only; avatars are opt-in so the default remains a plain chat.

const KEY = "corez_assistant_avatars";
const EVENT = "corez:assistant-avatars";

export function getAssistantAvatars() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setAssistantAvatars(value) {
  try {
    localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    /* private mode: use for this render only */
  }
  try {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: Boolean(value) }));
  } catch {
    /* ignore */
  }
}

export function onAssistantAvatarsChange(listener) {
  const handler = (event) => listener(Boolean(event.detail));
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
