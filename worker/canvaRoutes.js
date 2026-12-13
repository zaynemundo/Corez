// HTTP surface for Canva Connect.
//
//   GET  /api/integrations/canva             → status for Settings
//   GET  /api/integrations/canva/start       → 302 to Canva (PKCE)
//   GET  /api/integrations/canva/callback    → 302 back into the app
//   POST /api/integrations/canva/disconnect  → forget the connection
//
// Every route needs a Corez session and the default-off feature flag.

import { requireAuth } from "./auth.js";
import {
  beginCanvaConnect,
  completeCanvaCallback,
  disconnectCanva,
  canvaStatus,
  canvaConfig,
  CanvaAuthError
} from "./canvaOAuth.js";

const BASE = "/api/integrations/canva";

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function redirect(location) {
  return new Response(null, {
    status: 302,
    headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer" }
  });
}

/** Return to the fixed callback's origin — never a request-supplied host. */
function appReturnUrl(env, outcome, code) {
  let origin;
  try {
    origin = new URL(canvaConfig(env).redirectUri).origin;
  } catch {
    origin = "";
  }
  const q = new URLSearchParams({ settings: "integrations", canva: outcome });
  if (code) q.set("code", String(code).slice(0, 48));
  return `${origin || ""}/?${q.toString()}`;
}

export async function handleCanva(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const cfg = canvaConfig(env);

  if (!cfg.flag) {
    return json(404, { error: "Integration not available.", code: "feature_disabled" });
  }

  const session = await requireAuth(request, env);
  if (!session?.uid) return json(401, { error: "Authentication required.", code: "auth_required" });
  const uid = session.uid;

  if (path === BASE && request.method === "GET") {
    return json(200, await canvaStatus(env, uid));
  }

  if (path === `${BASE}/start` && request.method === "GET") {
    try {
      return redirect((await beginCanvaConnect(env, uid)).url);
    } catch (err) {
      const code = err instanceof CanvaAuthError ? err.code : "start_failed";
      return json(code === "config_missing" ? 503 : 400, { error: "Could not start Canva sign-in.", code });
    }
  }

  if (path === `${BASE}/callback` && request.method === "GET") {
    const result = await completeCanvaCallback(env, uid, {
      code: url.searchParams.get("code"),
      state: url.searchParams.get("state"),
      error: url.searchParams.get("error")
    });
    return redirect(appReturnUrl(env, result.outcome, result.code));
  }

  if (path === `${BASE}/disconnect` && request.method === "POST") {
    await disconnectCanva(env, uid);
    return json(200, { ok: true, status: "disconnected" });
  }

  return json(404, { error: "Canva route not found.", code: "not_found" });
}
