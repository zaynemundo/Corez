// Canva Connect — read-only design metadata.
//
// One operation exists: list designs (with an optional title/query filter).
// There is no create, update, upload, export, share or delete call, and the
// edit URL is deliberately dropped: only a verified view URL is ever exposed.

const API_BASE = "https://api.canva.com/rest/v1";

export const RESULT_LIMIT_MAX = 5;

export class CanvaApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = "CanvaApiError";
    this.code = code;
    this.status = status;
  }
}

function clean(value, limit) {
  let s = String(value ?? "");
  s = Array.from(s)
    .filter((ch) => {
      const code = ch.codePointAt(0);
      return !(code < 9 || (code > 13 && code < 32) || code === 127);
    })
    .join("");
  s = s.replace(/\s+/g, " ").trim();
  if (s.length > limit) s = s.slice(0, limit - 1).trimEnd() + "…";
  return s;
}

/**
 * Only a Canva-hosted view URL is accepted. Anything else (including the edit
 * URL) is dropped rather than passed to a model or rendered.
 */
export function verifiedViewUrl(candidate) {
  if (!candidate || typeof candidate !== "string") return null;
  let url;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.hostname !== "canva.com" && url.hostname !== "www.canva.com") return null;
  if (!url.pathname.startsWith("/design/")) return null;
  return url.toString();
}

function normaliseDesign(raw) {
  const viewUrl = verifiedViewUrl(raw?.urls?.view_url);
  return {
    id: clean(raw?.id, 200),
    title: clean(raw?.title, 200) || "(untitled design)",
    viewUrl
  };
}

export async function searchDesigns(accessToken, { query, limit } = {}) {
  const top = Math.min(RESULT_LIMIT_MAX, Math.max(1, Number(limit) || RESULT_LIMIT_MAX));
  const params = new URLSearchParams({ limit: String(top), ownership: "any" });
  const q = clean(query, 255);
  if (q) params.set("query", q);
  let res;
  try {
    res = await fetch(`${API_BASE}/designs?${params.toString()}`, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" }
    });
  } catch {
    throw new CanvaApiError("network_error");
  }
  if (res.status === 401) throw new CanvaApiError("auth_expired", 401);
  if (res.status === 403) throw new CanvaApiError("forbidden", 403);
  if (res.status === 429) throw new CanvaApiError("rate_limited", 429);
  if (!res.ok) throw new CanvaApiError("canva_error", res.status);
  let body;
  try {
    body = await res.json();
  } catch {
    throw new CanvaApiError("canva_unreadable");
  }
  const rows = Array.isArray(body?.designs) ? body.designs : [];
  return rows.slice(0, top).map(normaliseDesign);
}
