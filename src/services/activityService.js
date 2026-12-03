// Client for durable Activity records. Activity is app-only: never part of a
// published site or an exported artifact.

const API_BASE = "/api/activity";

async function request(path, { method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  const init = { method, credentials: "same-origin", headers, signal };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${API_BASE}${path}`, init);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(
      (data && typeof data.error === "string" && data.error) ||
        `Activity request failed (${response.status})`,
    );
    error.status = response.status;
    throw error;
  }
  return data || {};
}

export function fetchActivity({ status = null, chatId = null, limit = 50, signal } = {}) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (chatId) params.set("chatId", chatId);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return request(query ? `?${query}` : "", { signal });
}

export function createActivity(activity, { signal } = {}) {
  return request("", { method: "POST", body: activity, signal });
}

export function updateActivity(id, patch, { signal } = {}) {
  return request(`/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
    signal,
  });
}
