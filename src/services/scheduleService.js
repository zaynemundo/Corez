// Client for scheduled reminders and the notification inbox.
//
// Both surfaces are owner-scoped and same-origin: the session cookie is the
// only credential, and every error carries the HTTP status so the UI can show
// an honest message instead of crashing.
const SCHEDULES_API = "/api/schedules";
const NOTIFICATIONS_API = "/api/notifications";

export class ReminderApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ReminderApiError";
    this.status = status;
    this.data = data;
  }
}

function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

async function request(path, { method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  const init = { method, credentials: "same-origin", headers, signal };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(path, init);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ReminderApiError(
      (data && typeof data.error === "string" && data.error) ||
        `Reminder request failed (${response.status})`,
      response.status,
      data,
    );
  }
  return data || {};
}

/** GET /api/notifications — inbox plus the unread count for the badge. */
export function fetchNotifications({ limit = 50, signal } = {}) {
  return request(`${NOTIFICATIONS_API}${queryString({ limit })}`, { signal });
}

/** POST /api/notifications/read — one id, many ids, or every unread row. */
export function markNotificationsRead({ ids, all = false } = {}, { signal } = {}) {
  return request(`${NOTIFICATIONS_API}/read`, {
    method: "POST",
    body: all ? { all: true } : { ids },
    signal,
  });
}

/** DELETE /api/notifications — removes read rows (all: true removes everything). */
export function clearReadNotifications({ all = false } = {}, { signal } = {}) {
  return request(`${NOTIFICATIONS_API}${all ? "?all=1" : ""}`, {
    method: "DELETE",
    signal,
  });
}

/** GET /api/schedules — pending reminders by default, soonest first. */
export function fetchSchedules({ status = "pending", limit = 50, signal } = {}) {
  return request(`${SCHEDULES_API}${queryString({ status, limit })}`, { signal });
}

/** POST /api/schedules — dueAt is an ISO string or epoch milliseconds. */
export function createSchedule(
  { title, dueAt, note = null, projectId = null, chatId = null, source = "manual" },
  { signal } = {},
) {
  return request(SCHEDULES_API, {
    method: "POST",
    body: { title, dueAt, note, projectId, chatId, source },
    signal,
  });
}

/** PATCH /api/schedules/:id — edit text/time or complete/cancel. */
export function updateSchedule(id, patch, { signal } = {}) {
  return request(`${SCHEDULES_API}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
    signal,
  });
}

/** DELETE /api/schedules/:id — remove a reminder. */
export function deleteSchedule(id, { signal } = {}) {
  return request(`${SCHEDULES_API}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    signal,
  });
}

/**
 * Tell any mounted notification surface that a reminder changed, so the bell
 * refreshes without waiting for its 60-second poll.
 */
export function notifyRemindersChanged() {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent("corez:reminders-changed"));
  } catch {
    // CustomEvent is unavailable in very old environments; polling still works.
  }
}
