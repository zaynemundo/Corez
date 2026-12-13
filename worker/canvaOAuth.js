// Canva Connect OAuth — authorization code + PKCE (public/private app).
//
// Minimum capability: `design:meta:read` only. There is no code path that
// creates, edits, uploads, exports, shares or deletes a design.
//
// Canva docs used:
//   authorize  https://www.canva.com/api/oauth/authorize  (PKCE S256, state)
//   token      https://api.canva.com/rest/v1/oauth/token  (Basic client auth)
//   designs    https://api.canva.com/rest/v1/designs      (design:meta:read)
//   https://www.canva.dev/docs/apps/rest-apis/authentication/
//
// Access tokens currently live ~4 hours; refresh returns a new refresh token,
// so the rotated value is persisted on every refresh.

const AUTHORIZE_URL = "https://www.canva.com/api/oauth/authorize";
const TOKEN_URL = "https://api.canva.com/rest/v1/oauth/token";

export const CANVA_SCOPE = "design:meta:read";
const ALLOWED_SCOPES = new Set(["design:meta:read"]);

const STATE_TTL_MS = 10 * 60 * 1000;

export class CanvaAuthError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = "CanvaAuthError";
    this.code = code;
  }
}

/* ---------------- configuration ---------------- */

export function canvaConfig(env = {}) {
  const flag = String(env?.CANVA_INTEGRATION || "").toLowerCase() === "true";
  const clientId = String(env?.CANVA_CLIENT_ID || "").trim();
  const clientSecret = String(env?.CANVA_CLIENT_SECRET || "").trim();
  const redirectUri = String(env?.CANVA_REDIRECT_URI || "").trim();
  const secret = String(env?.AUTH_SECRET || "");
  const missing = [];
  if (!clientId) missing.push("CANVA_CLIENT_ID");
  if (!clientSecret) missing.push("CANVA_CLIENT_SECRET");
  if (!redirectUri) missing.push("CANVA_REDIRECT_URI");
  if (!secret) missing.push("AUTH_SECRET");
  const redirectOk =
    /^https:\/\/[^\s]+$/i.test(redirectUri) || /^http:\/\/localhost(:\d+)?\//i.test(redirectUri);
  if (redirectUri && !redirectOk) missing.push("CANVA_REDIRECT_URI (must be https)");
  return {
    flag,
    enabled: flag && missing.length === 0,
    configured: missing.length === 0,
    missing,
    clientId,
    clientSecret,
    redirectUri,
    secret
  };
}

/* ---------------- crypto ---------------- */

export function b64url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64url(str) {
  const pad = str.length % 4 ? "=".repeat(4 - (str.length % 4)) : "";
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return b64url(buf);
}

export async function createPkcePair() {
  const verifier = randomToken(48);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(digest) };
}

async function encryptionKey(secret) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: new TextEncoder().encode("corez-canva-tokens-v1")
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptPayload(secret, value) {
  if (!secret) throw new CanvaAuthError("config_missing", "AUTH_SECRET is required");
  const key = await encryptionKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value))
  );
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(ct))}`;
}

export async function decryptPayload(secret, blob) {
  if (!secret) throw new CanvaAuthError("config_missing", "AUTH_SECRET is required");
  const parts = String(blob || "").split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new CanvaAuthError("token_unreadable");
  const key = await encryptionKey(secret);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64url(parts[1]) },
      key,
      unb64url(parts[2])
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new CanvaAuthError("token_unreadable");
  }
}

/* ---------------- storage ---------------- */

export async function ensureCanvaTables(env) {
  if (!env?.DB) throw new CanvaAuthError("db_missing", "D1 binding missing");
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS canva_oauth_states (
       state TEXT PRIMARY KEY,
       user_id TEXT NOT NULL,
       code_verifier TEXT NOT NULL,
       created_at INTEGER NOT NULL,
       expires_at INTEGER NOT NULL,
       used INTEGER NOT NULL DEFAULT 0
     )`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS canva_accounts (
       user_id TEXT PRIMARY KEY,
       tokens TEXT NOT NULL,
       scopes TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT 'connected',
       last_error TEXT,
       connected_at INTEGER NOT NULL,
       updated_at INTEGER NOT NULL
     )`
  ).run();
}

export async function saveState(env, { state, uid, verifier }) {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO canva_oauth_states (state, user_id, code_verifier, created_at, expires_at, used)
     VALUES (?,?,?,?,?,0)`
  ).bind(state, uid, verifier, now, now + STATE_TTL_MS).run();
}

/** Single use, unexpired, and owned by this Corez user. */
export async function consumeState(env, { state, uid }) {
  if (!state) return null;
  await ensureCanvaTables(env);
  const row = await env.DB.prepare(
    `SELECT state, user_id, code_verifier, expires_at, used FROM canva_oauth_states WHERE state = ?`
  ).bind(state).first();
  if (!row) return null;
  if (Number(row.used) !== 0) return null;
  if (row.user_id !== uid) return null;
  if (Number(row.expires_at) < Date.now()) return null;
  const claimed = await env.DB.prepare(
    `UPDATE canva_oauth_states SET used = 1 WHERE state = ? AND used = 0`
  ).bind(state).run();
  if (Number(claimed?.meta?.changes) !== 1) return null;
  return row;
}

export async function saveConnection(env, { uid, tokens, scopes }) {
  await ensureCanvaTables(env);
  const now = Date.now();
  const blob = await encryptPayload(canvaConfig(env).secret, tokens);
  const safeScopes = String(scopes || CANVA_SCOPE)
    .split(/\s+/)
    .filter((s) => ALLOWED_SCOPES.has(s.toLowerCase()))
    .join(" ") || CANVA_SCOPE;
  await env.DB.prepare(
    `INSERT INTO canva_accounts (user_id, tokens, scopes, status, last_error, connected_at, updated_at)
     VALUES (?,?,?,'connected',NULL,?,?)
     ON CONFLICT(user_id) DO UPDATE SET
       tokens = excluded.tokens,
       scopes = excluded.scopes,
       status = 'connected',
       last_error = NULL,
       updated_at = excluded.updated_at`
  ).bind(uid, blob, safeScopes, now, now).run();
}

export async function loadConnection(env, uid) {
  if (!env?.DB) return null;
  await ensureCanvaTables(env);
  return (
    (await env.DB.prepare(
      `SELECT user_id, tokens, scopes, status, last_error, connected_at, updated_at
       FROM canva_accounts WHERE user_id = ?`
    ).bind(uid).first()) || null
  );
}

export async function markNeedsReconnect(env, uid, code) {
  await env.DB.prepare(
    `UPDATE canva_accounts SET status = 'needs_reconnect', tokens = '', last_error = ?, updated_at = ?
     WHERE user_id = ?`
  ).bind(String(code || "auth_expired").slice(0, 64), Date.now(), uid).run();
}

export async function disconnectCanva(env, uid) {
  await ensureCanvaTables(env);
  await env.DB.prepare(`DELETE FROM canva_accounts WHERE user_id = ?`).bind(uid).run();
  await env.DB.prepare(`DELETE FROM canva_oauth_states WHERE user_id = ?`).bind(uid).run();
}

/* ---------------- authorize ---------------- */

export function authorizeUrl(env, { state, challenge }) {
  const cfg = canvaConfig(env);
  const params = new URLSearchParams({
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: CANVA_SCOPE,
    response_type: "code",
    client_id: cfg.clientId,
    state,
    redirect_uri: cfg.redirectUri
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export async function beginCanvaConnect(env, uid) {
  const cfg = canvaConfig(env);
  if (!cfg.enabled) throw new CanvaAuthError(cfg.flag ? "config_missing" : "feature_disabled");
  await ensureCanvaTables(env);
  const state = randomToken(32);
  const { verifier, challenge } = await createPkcePair();
  await saveState(env, { state, uid, verifier });
  return { url: authorizeUrl(env, { state, challenge }), state };
}

/* ---------------- token endpoint ---------------- */

function basicAuth(cfg) {
  // btoa on a Latin-1 string; client credentials are ASCII in practice.
  return "Basic " + btoa(`${cfg.clientId}:${cfg.clientSecret}`);
}

function mapTokenError(code) {
  if (code === "invalid_grant") return "auth_expired";
  if (code === "invalid_client") return "client_rejected";
  if (code === "invalid_scope") return "scope_rejected";
  if (code === "unauthorized_client") return "client_rejected";
  return "token_exchange_failed";
}

async function tokenRequest(env, params) {
  const cfg = canvaConfig(env);
  let res;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        authorization: basicAuth(cfg),
        "content-type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams(params).toString()
    });
  } catch {
    throw new CanvaAuthError("network_error");
  }
  let body;
  try {
    body = await res.json();
  } catch {
    body = {};
  }
  if (!res.ok) throw new CanvaAuthError(mapTokenError(body?.error));
  if (!body?.access_token) throw new CanvaAuthError("token_exchange_failed");
  return body;
}

export function normaliseTokens(body) {
  const expiresIn = Number(body.expires_in) || 14_400;
  return {
    access_token: String(body.access_token),
    refresh_token: body.refresh_token ? String(body.refresh_token) : null,
    token_type: String(body.token_type || "Bearer"),
    scope: String(body.scope || CANVA_SCOPE),
    // Refresh a minute early so an in-flight call cannot expire mid-request.
    expires_at: Date.now() + Math.max(60, expiresIn - 60) * 1000
  };
}

export async function exchangeCode(env, { code, verifier }) {
  const cfg = canvaConfig(env);
  const body = await tokenRequest(env, {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri: cfg.redirectUri
  });
  return normaliseTokens(body);
}

export async function refreshAccessToken(env, refreshToken) {
  const body = await tokenRequest(env, {
    grant_type: "refresh_token",
    refresh_token: refreshToken
  });
  return normaliseTokens(body);
}

/* ---------------- callback ---------------- */

export async function completeCanvaCallback(env, uid, { code, state, error }) {
  if (error) {
    await consumeState(env, { state, uid }).catch(() => null);
    return {
      outcome: error === "access_denied" ? "denied" : "error",
      code: error === "access_denied" ? "consent_denied" : "authorize_failed"
    };
  }
  const row = await consumeState(env, { state, uid });
  if (!row) return { outcome: "error", code: "state_invalid" };
  if (!code) return { outcome: "error", code: "code_missing" };
  try {
    const tokens = await exchangeCode(env, { code, verifier: row.code_verifier });
    await saveConnection(env, { uid, tokens, scopes: tokens.scope });
    return { outcome: "connected" };
  } catch (err) {
    return { outcome: "error", code: err?.code || "connect_failed" };
  }
}

/* ---------------- access token ---------------- */

export async function getValidAccessToken(env, uid) {
  const row = await loadConnection(env, uid);
  if (!row) throw new CanvaAuthError("not_connected");
  if (row.status !== "connected" || !row.tokens) throw new CanvaAuthError("needs_reconnect");
  const cfg = canvaConfig(env);
  let tokens;
  try {
    tokens = await decryptPayload(cfg.secret, row.tokens);
  } catch {
    await markNeedsReconnect(env, uid, "token_unreadable");
    throw new CanvaAuthError("needs_reconnect");
  }
  if (Number(tokens.expires_at) > Date.now()) {
    return { accessToken: tokens.access_token, tokens };
  }
  if (!tokens.refresh_token) {
    await markNeedsReconnect(env, uid, "no_refresh_token");
    throw new CanvaAuthError("needs_reconnect");
  }
  try {
    const refreshed = await refreshAccessToken(env, tokens.refresh_token);
    // Canva rotates the refresh token: keep the new one when present.
    const merged = {
      ...tokens,
      ...refreshed,
      refresh_token: refreshed.refresh_token || tokens.refresh_token
    };
    await saveConnection(env, { uid, tokens: merged, scopes: merged.scope });
    return { accessToken: merged.access_token, tokens: merged };
  } catch (err) {
    if (err?.code === "auth_expired" || err?.code === "client_rejected") {
      await markNeedsReconnect(env, uid, err.code);
      throw new CanvaAuthError("needs_reconnect");
    }
    throw err;
  }
}

/* ---------------- status ---------------- */

export async function canvaStatus(env, uid) {
  const cfg = canvaConfig(env);
  const base = { enabled: cfg.enabled, configured: cfg.configured, missing: cfg.missing };
  if (!cfg.configured) return { ...base, connected: false, status: "unavailable" };
  let row;
  try {
    row = await loadConnection(env, uid);
  } catch {
    return { ...base, connected: false, status: "error" };
  }
  if (!row) return { ...base, connected: false, status: "disconnected" };
  return {
    ...base,
    connected: row.status === "connected",
    status: row.status === "connected" ? "connected" : "needs_reconnect",
    connectedAt: row.connected_at ? new Date(Number(row.connected_at)).toISOString() : null,
    scopes: row.scopes || ""
  };
}
