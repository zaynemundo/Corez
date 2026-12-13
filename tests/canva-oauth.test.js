import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createSqliteD1 } from "./helpers/sqliteD1.js";
import {
  canvaConfig,
  createPkcePair,
  encryptPayload,
  decryptPayload,
  beginCanvaConnect,
  consumeState,
  completeCanvaCallback,
  disconnectCanva,
  getValidAccessToken,
  loadConnection,
  canvaStatus,
  saveConnection,
  CANVA_SCOPE
} from "../worker/canvaOAuth.js";
import { handleCanva } from "../worker/canvaRoutes.js";

const REDIRECT = "https://corez.pro/api/integrations/canva/callback";

function makeEnv(overrides = {}) {
  return {
    DB: createSqliteD1(),
    AUTH_SECRET: "unit-test-secret-value-not-real-000000",
    CANVA_INTEGRATION: "true",
    CANVA_CLIENT_ID: "test-client-id",
    CANVA_CLIENT_SECRET: "test-client-secret",
    CANVA_REDIRECT_URI: REDIRECT,
    ...overrides
  };
}

function mockFetch(handler) {
  const fn = vi.fn(async (input, init) => handler(new URL(String(input)), init || {}));
  vi.stubGlobal("fetch", fn);
  return fn;
}

function tokenPayload(extra = {}) {
  return {
    access_token: "canva-access-SECRET",
    refresh_token: "canva-refresh-SECRET",
    token_type: "Bearer",
    expires_in: 14_400,
    scope: "design:meta:read",
    ...extra
  };
}

const liveTokens = { ...tokenPayload(), expires_at: Date.now() + 3600_000 };

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("configuration", () => {
  it("is off by default", () => {
    const cfg = canvaConfig({});
    expect(cfg.flag).toBe(false);
    expect(cfg.enabled).toBe(false);
    expect(cfg.missing).toEqual(expect.arrayContaining(["CANVA_CLIENT_ID", "CANVA_CLIENT_SECRET", "CANVA_REDIRECT_URI", "AUTH_SECRET"]));
  });

  it("requests only design:meta:read", () => {
    expect(CANVA_SCOPE).toBe("design:meta:read");
    expect(CANVA_SCOPE).not.toMatch(/write|export|share|upload/i);
  });

  it("rejects a non-https redirect", () => {
    const cfg = canvaConfig(makeEnv({ CANVA_REDIRECT_URI: "http://evil.example/cb" }));
    expect(cfg.enabled).toBe(false);
  });
});

describe("PKCE and encryption", () => {
  it("derives an S256 challenge", async () => {
    const { verifier, challenge } = await createPkcePair();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]+$/);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const expected = Buffer.from(new Uint8Array(digest)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(challenge).toBe(expected);
  });

  it("never stores tokens in clear text", async () => {
    const blob = await encryptPayload("secret", tokenPayload());
    expect(blob).not.toContain("canva-access-SECRET");
    expect(blob).not.toContain("canva-refresh-SECRET");
    await expect(decryptPayload("secret", blob)).resolves.toMatchObject({ access_token: "canva-access-SECRET" });
  });

  it("fails closed with the wrong key", async () => {
    const blob = await encryptPayload("a", { access_token: "x" });
    await expect(decryptPayload("b", blob)).rejects.toMatchObject({ code: "token_unreadable" });
  });
});

describe("authorize", () => {
  it("builds the Canva URL with PKCE and the fixed redirect", async () => {
    const env = makeEnv();
    const { url, state } = await beginCanvaConnect(env, "user-1");
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe("https://www.canva.com/api/oauth/authorize");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
    expect(parsed.searchParams.get("response_type")).toBe("code");
    expect(parsed.searchParams.get("scope")).toBe("design:meta:read");
    expect(parsed.searchParams.get("redirect_uri")).toBe(REDIRECT);
    expect(parsed.searchParams.get("client_id")).toBe("test-client-id");
    expect(parsed.searchParams.get("state")).toBe(state);
  });

  it("refuses when the flag is off", async () => {
    await expect(beginCanvaConnect(makeEnv({ CANVA_INTEGRATION: "false" }), "user-1")).rejects.toMatchObject({ code: "feature_disabled" });
  });
});

describe("state", () => {
  it("is single use", async () => {
    const env = makeEnv();
    const { state } = await beginCanvaConnect(env, "user-1");
    expect(await consumeState(env, { state, uid: "user-1" })).not.toBeNull();
    expect(await consumeState(env, { state, uid: "user-1" })).toBeNull();
  });

  it("is bound to the Corez user", async () => {
    const env = makeEnv();
    const { state } = await beginCanvaConnect(env, "user-1");
    expect(await consumeState(env, { state, uid: "user-2" })).toBeNull();
  });

  it("expires", async () => {
    const env = makeEnv();
    const { state } = await beginCanvaConnect(env, "user-1");
    await env.DB.prepare("UPDATE canva_oauth_states SET expires_at = ? WHERE state = ?").bind(Date.now() - 1, state).run();
    expect(await consumeState(env, { state, uid: "user-1" })).toBeNull();
  });
});

describe("callback", () => {
  it("stores an encrypted connection", async () => {
    const env = makeEnv();
    mockFetch(() => new Response(JSON.stringify(tokenPayload()), { status: 200 }));
    const { state } = await beginCanvaConnect(env, "user-1");
    const result = await completeCanvaCallback(env, "user-1", { code: "auth-code", state });
    expect(result.outcome).toBe("connected");
    const row = await loadConnection(env, "user-1");
    expect(row.status).toBe("connected");
    expect(row.tokens).not.toContain("canva-access-SECRET");
    expect((await decryptPayload(env.AUTH_SECRET, row.tokens)).refresh_token).toBe("canva-refresh-SECRET");
  });

  it("records denied consent and stores nothing", async () => {
    const env = makeEnv();
    const { state } = await beginCanvaConnect(env, "user-1");
    const result = await completeCanvaCallback(env, "user-1", { state, error: "access_denied" });
    expect(result).toEqual({ outcome: "denied", code: "consent_denied" });
    expect(await loadConnection(env, "user-1")).toBeNull();
  });

  it("rejects unknown and cross-user state", async () => {
    const env = makeEnv();
    expect((await completeCanvaCallback(env, "user-1", { code: "x", state: "nope" })).code).toBe("state_invalid");
    const { state } = await beginCanvaConnect(env, "user-1");
    mockFetch(() => new Response("{}", { status: 200 }));
    expect((await completeCanvaCallback(env, "user-2", { code: "x", state })).code).toBe("state_invalid");
  });
});

describe("isolation and lifecycle", () => {
  it("keeps connections separate per Corez user", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: liveTokens, scopes: CANVA_SCOPE });
    expect((await canvaStatus(env, "user-a")).status).toBe("connected");
    expect((await canvaStatus(env, "user-b")).status).toBe("disconnected");
    await expect(getValidAccessToken(env, "user-b")).rejects.toMatchObject({ code: "not_connected" });
  });

  it("disconnect removes only that user", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: liveTokens, scopes: CANVA_SCOPE });
    await saveConnection(env, { uid: "user-b", tokens: liveTokens, scopes: CANVA_SCOPE });
    await disconnectCanva(env, "user-a");
    expect((await canvaStatus(env, "user-a")).status).toBe("disconnected");
    expect((await canvaStatus(env, "user-b")).status).toBe("connected");
  });
});

describe("refresh", () => {
  it("refreshes an expired token and keeps the rotated refresh token", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: { ...liveTokens, expires_at: Date.now() - 1000 }, scopes: CANVA_SCOPE });
    const fetchMock = mockFetch((url, init) => {
      expect(url.href).toBe("https://api.canva.com/rest/v1/oauth/token");
      expect(String(init.headers.authorization)).toMatch(/^Basic /);
      const body = new URLSearchParams(String(init.body));
      expect(body.get("grant_type")).toBe("refresh_token");
      return new Response(JSON.stringify(tokenPayload({ access_token: "new-access", refresh_token: "rotated-refresh" })), { status: 200 });
    });
    const { accessToken } = await getValidAccessToken(env, "user-a");
    expect(accessToken).toBe("new-access");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const row = await loadConnection(env, "user-a");
    expect((await decryptPayload(env.AUTH_SECRET, row.tokens)).refresh_token).toBe("rotated-refresh");
  });

  it("marks needs_reconnect when refresh is rejected", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: { ...liveTokens, expires_at: Date.now() - 1000 }, scopes: CANVA_SCOPE });
    mockFetch(() => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    await expect(getValidAccessToken(env, "user-a")).rejects.toMatchObject({ code: "needs_reconnect" });
    expect((await canvaStatus(env, "user-a")).status).toBe("needs_reconnect");
  });
});

describe("routes", () => {
  it("404s when the flag is off", async () => {
    const res = await handleCanva(new Request("https://corez.pro/api/integrations/canva"), makeEnv({ CANVA_INTEGRATION: "false" }));
    expect(res.status).toBe(404);
  });

  it("401s without a session", async () => {
    const res = await handleCanva(new Request("https://corez.pro/api/integrations/canva"), makeEnv());
    expect(res.status).toBe(401);
  });

  it("starts with a 302 to Canva", async () => {
    const env = makeEnv();
    const headers = { Cookie: "corez_session=" + (await mintSession(env, "user-1")) };
    const res = await handleCanva(new Request("https://corez.pro/api/integrations/canva/start", { headers }), env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/^https:\/\/www\.canva\.com\/api\/oauth\/authorize\?/);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

async function mintSession(env, uid) {
  const { createSessionToken } = await import("../worker/auth.js");
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT, provider TEXT DEFAULT 'local', google_id TEXT, created_at INTEGER NOT NULL, plan TEXT DEFAULT 'free', password_changed_at INTEGER DEFAULT 0)"
  ).run();
  await env.DB.prepare("INSERT OR REPLACE INTO users (id, email, created_at, plan, password_changed_at) VALUES (?,?,?,?,?)")
    .bind(uid, `${uid}@example.com`, Date.now(), "free", 0).run();
  return createSessionToken(env, { id: uid, email: `${uid}@example.com`, plan: "free", password_changed_at: 0 });
}
