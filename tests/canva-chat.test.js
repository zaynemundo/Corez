import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createSqliteD1 } from "./helpers/sqliteD1.js";
import { saveConnection, CANVA_SCOPE } from "../worker/canvaOAuth.js";
import { detectCanvaIntent, extractQuery, buildCanvaChatContext, formatDesignBlock } from "../worker/canvaChat.js";
import { verifiedViewUrl } from "../worker/canvaApi.js";

const VIEW = "https://www.canva.com/design/DAFabc123/view";

function makeEnv(overrides = {}) {
  return {
    DB: createSqliteD1(),
    AUTH_SECRET: "unit-test-secret-value-not-real-000000",
    CANVA_INTEGRATION: "true",
    CANVA_CLIENT_ID: "test-client-id",
    CANVA_CLIENT_SECRET: "test-client-secret",
    CANVA_REDIRECT_URI: "https://corez.pro/api/integrations/canva/callback",
    ...overrides
  };
}

const liveTokens = {
  access_token: "canva-access-SECRET",
  refresh_token: "canva-refresh-SECRET",
  token_type: "Bearer",
  scope: "design:meta:read",
  expires_at: Date.now() + 3600_000
};

function designsResponse() {
  return Response.json({
    designs: [
      {
        id: "DAFabc123",
        title: "Kite poster",
        urls: { view_url: VIEW, edit_url: "https://www.canva.com/design/DAFabc123/edit" }
      },
      {
        id: "DAFdef456",
        title: "Ceramic studio identity",
        urls: { view_url: "https://evil.example/design/nope/view" }
      }
    ]
  });
}

function mockFetch(handler) {
  const fn = vi.fn(async (input, init) => handler(new URL(String(input)), init || {}));
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("intent gate", () => {
  it("matches a design lookup", () => {
    expect(detectCanvaIntent("find my Canva design called Kite poster").matched).toBe(true);
    expect(detectCanvaIntent("show me my designs in Canva").matched).toBe(true);
    expect(detectCanvaIntent("where is my Canva design for the launch deck?").matched).toBe(true);
  });

  it("does not match ordinary mentions of Canva", () => {
    expect(detectCanvaIntent("what is Canva?").matched).toBe(false);
    expect(detectCanvaIntent("can I use canva for this?").matched).toBe(false);
    expect(detectCanvaIntent("write a haiku about rain").matched).toBe(false);
    expect(detectCanvaIntent("").matched).toBe(false);
  });

  it("extracts a quoted or named title", () => {
    expect(extractQuery('find my Canva design "Kite poster"')).toBe("Kite poster");
    expect(extractQuery("open my Canva design called Ceramic studio identity")).toBe("Ceramic studio identity");
  });
});

describe("view link verification", () => {
  it("accepts only https canva.com /design/ links", () => {
    expect(verifiedViewUrl(VIEW)).toBe(VIEW);
    expect(verifiedViewUrl("http://www.canva.com/design/x/view")).toBeNull();
    expect(verifiedViewUrl("https://evil.example/design/x/view")).toBeNull();
    expect(verifiedViewUrl("https://www.canva.com.evil.example/design/x/view")).toBeNull();
    expect(verifiedViewUrl("https://www.canva.com/folder/abc")).toBeNull();
  });
});

describe("chat context", () => {
  it("returns null and makes no request when not asked", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: liveTokens, scopes: CANVA_SCOPE });
    const fetchMock = mockFetch(() => designsResponse());
    const ctx = await buildCanvaChatContext(env, "user-a", "Write a haiku about rain");
    expect(ctx).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when the flag is off", async () => {
    const env = makeEnv({ CANVA_INTEGRATION: "false" });
    const fetchMock = mockFetch(() => designsResponse());
    expect(await buildCanvaChatContext(env, "user-a", "find my Canva design")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns real designs with a verified view link and drops edit links", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: liveTokens, scopes: CANVA_SCOPE });
    mockFetch(() => designsResponse());
    const ctx = await buildCanvaChatContext(env, "user-a", "find my Canva design called Kite poster");
    expect(ctx.untrusted).toBe(true);
    expect(ctx.text).toContain("Kite poster");
    expect(ctx.text).toContain(VIEW);
    expect(ctx.text).not.toContain("/edit");
    expect(ctx.text).not.toContain("evil.example");
    expect(ctx.text).toMatch(/no verified view link/i);
    expect(ctx.text).toContain("untrusted");
  });

  it("tells the model the account is not connected", async () => {
    const env = makeEnv();
    mockFetch(() => designsResponse());
    const ctx = await buildCanvaChatContext(env, "user-a", "find my Canva design");
    expect(ctx.text).toMatch(/not connected/i);
    expect(ctx.text).not.toContain(VIEW);
  });

  it("asks for a reconnect on an expired authorisation", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: { ...liveTokens, expires_at: Date.now() - 1000 }, scopes: CANVA_SCOPE });
    mockFetch(() => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    const ctx = await buildCanvaChatContext(env, "user-a", "find my Canva design");
    expect(ctx.text).toMatch(/reconnect/i);
  });

  it("never leaks the access token into the block", async () => {
    const env = makeEnv();
    await saveConnection(env, { uid: "user-a", tokens: liveTokens, scopes: CANVA_SCOPE });
    mockFetch(() => designsResponse());
    const ctx = await buildCanvaChatContext(env, "user-a", "find my Canva design");
    expect(ctx.text).not.toContain("canva-access-SECRET");
    expect(JSON.stringify(ctx)).not.toContain("canva-refresh-SECRET");
  });

  it("formats a read-only block with the capability limit stated", () => {
    const text = formatDesignBlock([{ title: "Kite poster", viewUrl: VIEW }], { query: "kite" });
    expect(text).toMatch(/read-only/i);
    expect(text).toMatch(/cannot create, edit, upload, export, share or delete/i);
  });
});

/* ------------------------------------------------------------------
   The real chat route: worker.entry /api/ai must include the Canva
   block only when the user asks, and must not call Canva otherwise.
   ------------------------------------------------------------------ */
import worker from "../worker/entry.js";

const OPENCODE_URL = "https://opencode.ai/zen/go/v1/responses";

async function mintSession(env, uid) {
  const { createSessionToken } = await import("../worker/auth.js");
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT, provider TEXT DEFAULT 'local', google_id TEXT, created_at INTEGER NOT NULL, plan TEXT DEFAULT 'free', password_changed_at INTEGER DEFAULT 0)"
  ).run();
  await env.DB.prepare("INSERT OR REPLACE INTO users (id, email, created_at, plan, password_changed_at) VALUES (?,?,?,?,?)")
    .bind(uid, `${uid}@example.com`, Date.now(), "free", 0).run();
  return createSessionToken(env, { id: uid, email: `${uid}@example.com`, plan: "free", password_changed_at: 0 });
}

function providerOk() {
  return Response.json({
    choices: [{ message: { content: "Here are your designs.", role: "assistant" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 40 }
  });
}

async function chat(env, token, prompt) {
  return worker.fetch(
    new Request("https://corez.test/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ prompt, messages: [{ role: "user", content: prompt }] })
    }),
    env
  );
}

describe("actual /api/ai chat path", () => {
  it("injects Canva results only when the user asks, and never calls Canva otherwise", async () => {
    const env = {
      DB: createSqliteD1(),
      AUTH_SECRET: "unit-test-secret-value-not-real-000000",
      CANVA_INTEGRATION: "true",
      CANVA_CLIENT_ID: "test-client-id",
      CANVA_CLIENT_SECRET: "test-client-secret",
      CANVA_REDIRECT_URI: "https://corez.pro/api/integrations/canva/callback",
      OPENCODE_GO_API_KEY: "sk-test",
      ENVIRONMENT: "development",
      __COREZ_RETRY_SLEEP_MS: "0"
    };
    await saveConnection(env, { uid: "user-1", tokens: liveTokens, scopes: CANVA_SCOPE });
    const token = await mintSession(env, "user-1");

    const providerBodies = [];
    let canvaCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (input, init) => {
      const url = new URL(String(input));
      if (url.hostname === "api.canva.com") {
        canvaCalls += 1;
        return designsResponse();
      }
      if (String(url.href).startsWith(OPENCODE_URL)) {
        providerBodies.push(String(init?.body ?? ""));
        return providerOk();
      }
      return providerOk();
    }));

    // 1) A prompt that asks for a design.
    const asked = await chat(env, token, "find my Canva design called Kite poster");
    expect(asked.status).toBeLessThan(500);
    expect(canvaCalls).toBe(1);
    const askedBody = providerBodies[0] || "";
    expect(askedBody).toContain("CANVA DESIGNS");
    expect(askedBody).toContain("Kite poster");
    expect(askedBody).toContain(VIEW);
    expect(askedBody).not.toContain("canva-access-SECRET");

    // 2) A prompt that does not ask.
    providerBodies.length = 0;
    const notAsked = await chat(env, token, "Write a haiku about rain");
    expect(notAsked.status).toBeLessThan(500);
    expect(canvaCalls).toBe(1); // unchanged: no Canva request
    expect(providerBodies.join("\n")).not.toContain("CANVA DESIGNS");
  });
});
