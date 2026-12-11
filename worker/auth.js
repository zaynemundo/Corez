// Auth module for Corez — D1 + JWT + PBKDF2 + Google OAuth + Invite Code
import { jsonResponse, safeErrorDetail, createRateLimiter } from "./utils.js";
import { AUTH_SCHEMA } from "./dbSchema.js";

export const SESSION_COOKIE = "corez_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

// Per-IP rate limiter for authentication routes (10 requests per minute)
const authRateLimiter = createRateLimiter({ windowMs: 60_000, limit: 10 });
const forgotRateLimiter = createRateLimiter({ windowMs: 60_000, limit: 5 });

// ---------- helpers ----------
export function b64urlEncode(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(str) {
  str = str.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hmacSign(data, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(data),
  );
  return b64urlEncode(sig);
}

export async function hmacVerify(data, sig, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  try {
    return await crypto.subtle.verify(
      "HMAC",
      key,
      b64urlDecode(sig),
      new TextEncoder().encode(data),
    );
  } catch {
    return false;
  }
}

export function createJWT(payload, secret) {
  const header = b64urlEncode(
    new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })),
  );
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const data = header + "." + body;
  return hmacSign(data, secret).then((sig) => data + "." + sig);
}

export async function verifyJWT(token, secret) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [h, b, s] = parts;
  const data = h + "." + b;
  if (!(await hmacVerify(data, s, secret))) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(b)));
    if (payload.exp && Date.now() / 1000 > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getCookie(request, name) {
  const c = request.headers.get("Cookie") || "";
  for (const part of c.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function setCookieHeader(token) {
  return (
    SESSION_COOKIE +
    "=" +
    encodeURIComponent(token) +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
    SESSION_MAX_AGE
  );
}

export function clearCookieHeader() {
  return (
    SESSION_COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
  );
}

// ---------- native (React Native) sessions ----------
//
// The web authenticates with the HttpOnly `corez_session` cookie. The native
// app runs on `https://localhost` (or a bundler origin), which is cross-site to
// corez.pro, so a SameSite=Lax cookie is not sent and the WebView's cookie jar
// is not shared with React Native's fetch. The same signed JWT therefore
// travels in `Authorization: Bearer` for native clients. Token issuance is
// limited to requests that declare themselves native and carry no browser
// Origin, so a browser fetch cannot read a token out of the JSON body.
export const NATIVE_CLIENT_HEADER = "X-Corez-Client";

export function getBearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/**
 * The session token a request presents: bearer first (native), then cookie
 * (web). Both carry the same claims and the same revocation rules.
 */
export function getSessionToken(request) {
  return getBearerToken(request) || getCookie(request, SESSION_COOKIE);
}

/**
 * True for a first-party native client: it opts in with the header and sends
 * no browser Origin. A browser cannot set this combination without CORS
 * preflight approval, and even a same-origin browser request only receives a
 * token for the session it already holds.
 */
export function isNativeClientRequest(request) {
  return (
    request.headers.get(NATIVE_CLIENT_HEADER) === "native" &&
    !request.headers.get("Origin")
  );
}

function sessionResponse(request, payload, token) {
  const body = isNativeClientRequest(request)
    ? { ...payload, token }
    : payload;
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": setCookieHeader(token),
    },
  });
}

export function randomId() {
  return crypto.randomUUID();
}

// PBKDF2 password hashing - WebCrypto, no external deps
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256,
  );
  return b64urlEncode(salt) + "." + b64urlEncode(bits);
}

export async function verifyPassword(password, stored) {
  const [saltB64, hashB64] = String(stored).split(".");
  if (!saltB64 || !hashB64) return false;
  const salt = b64urlDecode(saltB64);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256,
  );
  const a = b64urlEncode(bits);
  // constant-time compare
  if (a.length !== hashB64.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a.charCodeAt(i) ^ hashB64.charCodeAt(i);
  return diff === 0;
}

export function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

// D1 helpers
//
// Setup is idempotent, but it used to run on every auth request: fourteen
// sequential D1 round-trips before the handler even looked at the request,
// which made an anonymous GET /api/auth/me - a 401 with no database work to do
// - take seconds. The work is now memoised per D1 binding and issued in
// parallel, and the read-only session check does not trigger it at all.
const tablesReady = new WeakMap();

export async function ensureTables(env) {
  if (!env?.DB) return;
  const cached = tablesReady.get(env.DB);
  if (cached) return cached;

  const ready = (async () => {
    try {
      // Table, index and column text lives in worker/dbSchema.js (AUTH_SCHEMA);
      // this wrapper keeps its historical control flow: parallel creates,
      // parallel indexes, best-effort columns, silent retry on failure.
      await Promise.all(AUTH_SCHEMA.tables.map((sql) => env.DB.prepare(sql).run()));
      await Promise.all(AUTH_SCHEMA.indexes.map((sql) => env.DB.prepare(sql).run()));
      // Columns added after the first release: migrations of old users tables,
      // plus the consent evidence (which version of the Terms/Privacy Policy an
      // account accepted, when, and whether product email was opted into),
      // the password-change revocation timestamp (sessions carry a `pwd_at`
      // claim copied from it at login; a reset bumps it so old tokens fail),
      // and the reset-token owner column (a token is consumed for the account
      // it was created for). Each ALTER fails harmlessly once the column
      // exists, so they settle together instead of costing a round-trip apiece.
      await Promise.allSettled(
        AUTH_SCHEMA.columns.map((sql) => env.DB.prepare(sql).run()),
      );
      // Invite codes are now optional (kept for backward compat, not required
      // for signup). No seeding needed for new installs - free signup is open.
    } catch (e) {
      // Setup must never fail the request: forget the result so the next
      // request tries again, and leave a trace of why.
      tablesReady.delete(env.DB);
      console.warn("ensureTables failed:", safeErrorDetail(e));
    }
  })();

  tablesReady.set(env.DB, ready);
  return ready;
}

export async function findUserByEmail(env, email) {
  if (!env?.DB) return null;
  return await env.DB.prepare("SELECT * FROM users WHERE lower(email)=lower(?)")
    .bind(email)
    .first();
}

export async function findUserById(env, id) {
  if (!env?.DB) return null;
  return await env.DB.prepare("SELECT * FROM users WHERE id=?")
    .bind(id)
    .first();
}

// ---------- session ----------

// Hosts that are unambiguously local development, never a production
// deployment. `*.test` covers the contract-test harness; localhost/127.0.0.1
// cover `wrangler dev`.
const NON_PRODUCTION_HOST =
  /^(localhost|127\.0\.0\.1|\[::1\]|.*\.test)$/i;

// The dev identity exists for local development and contract tests only. A
// production deployment whose AUTH_SECRET is missing must fail closed instead
// of silently accepting bearer-less requests as this identity: the bypass is
// granted only when the request targets a non-production host AND the
// environment does not declare itself production. Production (or an explicit
// production marker) without a secret returns null, so every protected route
// answers 401.
export function isProductionRequest(request, env = {}) {
  const declared = String(
    env?.ENVIRONMENT || env?.COREZ_ENV || "",
  ).toLowerCase();
  // An explicit environment declaration wins over the request host: a
  // deployment can mark itself production even on a workers.dev hostname, and
  // development/test harnesses can mark themselves non-production.
  if (["production", "prod"].includes(declared)) return true;
  if (["development", "dev", "local", "test", "testing"].includes(declared)) {
    return false;
  }
  try {
    const host = new URL(request.url).hostname;
    return !NON_PRODUCTION_HOST.test(host);
  } catch {
    return true; // unparseable target: fail closed
  }
}

export async function verifySession(request, env) {
  const secret = env?.AUTH_SECRET;
  if (!secret) return null; // no secret: nothing can be verified
  // Bearer first: the native app has no cookie to send. The claims and the
  // revocation checks below are identical for both transports.
  const token = getSessionToken(request);
  if (!token) return null;
  const payload = await verifyJWT(token, secret);
  if (!payload || !payload.uid) return null;
  // optionally verify user still exists
  if (env?.DB) {
    const u = await findUserById(env, payload.uid);
    if (!u) return null;
    // Password-change revocation: a session issued before the stored
    // `password_changed_at` is no longer valid. Tokens that predate the
    // column (no `pwd_at` claim) stay valid until the next password change.
    const changedAt = Number(u.password_changed_at);
    if (Number.isFinite(changedAt) && changedAt > 0) {
      const claim = Number(payload.pwd_at);
      if (!Number.isFinite(claim) || claim < changedAt) return null;
    }
  }
  return payload;
}

export async function requireAuth(request, env) {
  const sess = await verifySession(request, env);
  if (sess) return sess;
  // Development bypass: explicit local/dev environment only.
  if (!env?.AUTH_SECRET && !isProductionRequest(request, env)) {
    return { uid: "dev", email: "dev@corez.pro" };
  }
  return null;
}

/**
 * The caller's uid for a route that owns its own 401.
 *
 * A verified session wins. Without a secret the request is the development
 * identity, but only when the deployment has not declared itself production —
 * the same fail-closed rule `requireAuth` applies, expressed as "uid or null" so
 * a handler can answer in its own error shape.
 */
export async function sessionUid(request, env) {
  const sess = await verifySession(request, env);
  if (sess?.uid) return sess.uid;
  if (!env?.AUTH_SECRET && !isProductionRequest(request, env)) return "dev";
  return null;
}

/**
 * Mint a session token for an account.
 *
 * EVERY entry point that signs a user in goes through here — password login,
 * signup and the Google callback. The token must carry the account's current
 * revocation value, because `verifySession` refuses a session whose `pwd_at`
 * claim does not match a positive `password_changed_at`. Google login used to
 * mint its own token without the claim, so for any account that had ever reset
 * its password the callback set a cookie that the verifier rejected on the very
 * next request: a successful Google login that left the user signed out.
 *
 * A missing `password_changed_at` (a new local or Google account) is 0, which
 * the verifier treats as "never changed".
 */
export async function createSessionToken(env, user) {
  const plan = (user?.plan && String(user.plan).trim().toLowerCase()) || "free";
  return createJWT(
    {
      uid: user.id,
      email: user.email,
      plan,
      pwd_at: Number(user?.password_changed_at) || 0,
      exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE,
    },
    env.AUTH_SECRET,
  );
}

// ---------- route handler ----------
export async function handleAuth(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  // CORS for auth endpoints
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": request.headers.get("Origin") || "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Allow-Credentials": "true",
      },
    });
  }

  // GET /api/auth/me
  if (path === "/api/auth/me" && request.method === "GET") {
    const sess = await verifySession(request, env);
    if (!sess) return jsonResponse(401, { error: "Not authenticated" });
    // Only a signed-in reader touches the database (for the plan), so this is
    // the one branch of the session check that has to ensure setup first.
    await ensureTables(env);
    // Prefer DB plan (source of truth), fallback to JWT
    let plan = sess.plan || "free";
    try {
      const u = await findUserById(env, sess.uid);
      if (u && typeof u.plan === "string" && u.plan)
        plan = String(u.plan).toLowerCase();
    } catch {}
    return jsonResponse(200, {
      user: { id: sess.uid, email: sess.email, plan },
    });
  }

  // Every remaining route writes, so the tables must exist first. This costs
  // one round of setup per isolate - ensureTables memoises the work.
  await ensureTables(env);

  // Rate limiting for auth mutations (login & signup)
  if (
    (path === "/api/auth/login" || path === "/api/auth/signup") &&
    request.method === "POST"
  ) {
    const retryAfter = authRateLimiter(request);
    if (retryAfter !== null) {
      return jsonResponse(
        429,
        {
          error:
            "Too many authentication attempts. Please wait a moment and try again.",
        },
        { "Retry-After": String(retryAfter) },
      );
    }
  }

  // POST /api/auth/logout
  if (path === "/api/auth/logout" && request.method === "POST") {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": clearCookieHeader(),
      },
    });
  }

  // POST /api/auth/refresh — native clients renew their bearer token before it
  // expires. The presented token must still be valid, so a stolen or revoked
  // session cannot extend itself; the password-changed revocation claim is
  // enforced by verifySession exactly as for every other request.
  if (path === "/api/auth/refresh" && request.method === "POST") {
    if (!isNativeClientRequest(request)) {
      return jsonResponse(403, {
        error: "Token refresh is only available to the CoreZ mobile app.",
        code: "native_only",
      });
    }
    const sess = await verifySession(request, env);
    if (!sess) {
      return jsonResponse(401, {
        error: "Session expired. Please sign in again.",
        code: "session_expired",
      });
    }
    const user = await findUserById(env, sess.uid);
    // With D1 configured the account must still exist (a deleted account must
    // not be able to refresh its way back in). Without D1 the verified JWT
    // claims are all there is, and verifySession already accepted them.
    if (env?.DB && !user) {
      return jsonResponse(401, {
        error: "Session expired. Please sign in again.",
        code: "session_expired",
      });
    }
    const account = user || {
      id: sess.uid,
      email: sess.email,
      plan: sess.plan,
    };
    const plan =
      (account.plan && String(account.plan).trim().toLowerCase()) || "free";
    const token = await createSessionToken(env, {
      id: account.id,
      email: account.email,
      plan,
      password_changed_at: account.password_changed_at,
    });
    return jsonResponse(200, {
      token,
      user: { id: account.id, email: account.email, plan },
    });
  }

  // POST /api/auth/signup — invite code no longer required, 3 plans: free / standard / premium
  if (path === "/api/auth/signup" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(400, { error: "Invalid JSON" });
    }
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");
    // Public signup ALWAYS creates a free account. The caller cannot choose a
    // plan: a paid plan is granted only by the verified payment flow (the Ziina
    // webhook and reconcilePendingSubscriptions both confirm the payment with
    // Ziina before activating). Accepting `body.plan` here meant an anonymous
    // request could self-provision permanent premium for free.
    const plan = "free";
    // Kept only to report an unusable value back to old clients; it never
    // influences the account that gets created.
    const requestedPlan = String(
      body.plan || body.tier || body.product || "",
    )
      .trim()
      .toLowerCase();

    if (!validEmail(email))
      return jsonResponse(400, { error: "Valid email required" });
    if (password.length < 8)
      return jsonResponse(400, {
        error: "Password must be at least 8 characters",
      });
    if (requestedPlan && requestedPlan !== "free") {
      // Explicitly refuse instead of silently downgrading, so a client that
      // expected a paid account learns it must complete checkout.
      return jsonResponse(400, {
        error:
          "Accounts are created on the free plan. Choose Standard or Premium on the pricing page to pay for it after signing up.",
        code: "plan_requires_payment",
      });
    }
    if (!env?.DB)
      return jsonResponse(500, { error: "Auth database not configured" });
    if (!env?.AUTH_SECRET)
      return jsonResponse(500, { error: "AUTH_SECRET not configured" });

    const existing = await findUserByEmail(env, email);
    if (existing)
      return jsonResponse(409, { error: "Email already registered" });

    const hash = await hashPassword(password);
    const id = randomId();
    // Try insert with plan, fallback to without plan for old schema
    try {
      await env.DB.prepare(
        "INSERT INTO users (id, email, password_hash, provider, created_at, plan) VALUES (?,?,?,?,?,?)",
      )
        .bind(id, email, hash, "local", Date.now(), plan)
        .run();
    } catch {
      await env.DB.prepare(
        "INSERT INTO users (id, email, password_hash, provider, created_at) VALUES (?,?,?,?,?)",
      )
        .bind(id, email, hash, "local", Date.now())
        .run();
      try {
        await env.DB.prepare("UPDATE users SET plan=? WHERE id=?")
          .bind(plan, id)
          .run();
      } catch {}
    }

    // Best-effort consent evidence. A failure here never blocks account
    // creation; the acceptance is still recorded client-side in the visitor's
    // own consent record.
    const termsVersion =
      typeof body.terms_version === "string" && body.terms_version
        ? body.terms_version.slice(0, 32)
        : null;
    const termsAcceptedAt = Number(body.terms_accepted_at);
    const marketingConsent = body.marketing_consent === true ? 1 : 0;
    if (termsVersion || Number.isFinite(termsAcceptedAt)) {
      try {
        await env.DB.prepare(
          "UPDATE users SET terms_version=?, terms_accepted_at=?, marketing_consent=? WHERE id=?",
        )
          .bind(
            termsVersion,
            Number.isFinite(termsAcceptedAt) ? termsAcceptedAt : Date.now(),
            marketingConsent,
            id,
          )
          .run();
      } catch {}
    }

    const token = await createSessionToken(env, { id, email, plan });
    return sessionResponse(request, { ok: true, user: { id, email, plan } }, token);
  }

  // POST /api/auth/login
  if (path === "/api/auth/login" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(400, { error: "Invalid JSON" });
    }
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");

    if (!validEmail(email) || !password)
      return jsonResponse(400, { error: "Email and password required" });
    if (!env?.DB)
      return jsonResponse(500, { error: "Auth database not configured" });
    if (!env?.AUTH_SECRET)
      return jsonResponse(500, { error: "AUTH_SECRET not configured" });

    const user = await findUserByEmail(env, email);
    if (!user || !user.password_hash)
      return jsonResponse(401, { error: "Invalid email or password" });
    if (!(await verifyPassword(password, user.password_hash)))
      return jsonResponse(401, { error: "Invalid email or password" });

    const plan =
      (user.plan && String(user.plan).trim().toLowerCase()) || "free";
    const token = await createSessionToken(env, {
      id: user.id,
      email: user.email,
      plan,
      password_changed_at: user.password_changed_at,
    });
    return sessionResponse(
      request,
      { ok: true, user: { id: user.id, email: user.email, plan } },
      token,
    );
  }

  // POST /api/auth/change-password — a signed-in account replaces its own
  // password. The current password is re-verified here, not just the session: a
  // stolen cookie (or a borrowed unlocked laptop) must not be enough to take the
  // account over. Because that check is an online guessing surface, the route
  // shares the login rate limiter; a wrong guess costs the same budget as a
  // wrong login.
  if (path === "/api/auth/change-password" && request.method === "POST") {
    const sess = await verifySession(request, env);
    if (!sess) {
      return jsonResponse(401, {
        error: "Not authenticated",
        code: "not_authenticated",
      });
    }

    // Charged AFTER authentication: an anonymous flood must not spend the
    // caller's per-IP budget, and the check being protected is the password
    // guess, which only exists for a signed-in request.
    const retryAfter = authRateLimiter(request);
    if (retryAfter !== null) {
      return jsonResponse(
        429,
        {
          error: "Too many attempts. Please wait a moment and try again.",
          code: "rate_limited",
        },
        { "Retry-After": String(retryAfter) },
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(400, { error: "Invalid JSON" });
    }
    // `JSON.parse` accepts `null`, numbers and arrays; reading a field off those
    // would throw a TypeError and surface as an unhandled 500.
    const payload = body && typeof body === "object" ? body : {};
    const currentPassword = String(
      payload.current_password ?? payload.currentPassword ?? "",
    );
    const newPassword = String(
      payload.new_password ?? payload.newPassword ?? "",
    );

    if (!currentPassword || !newPassword) {
      return jsonResponse(400, {
        error: "Current and new password are required",
        code: "password_fields_required",
      });
    }
    // Same floor as signup and reset: 8 characters, no upper bound.
    if (newPassword.length < 8) {
      return jsonResponse(400, {
        error: "Password must be at least 8 characters",
        code: "password_too_short",
      });
    }
    if (!env?.DB)
      return jsonResponse(500, { error: "Auth database not configured" });

    const user = await findUserById(env, sess.uid);
    if (!user) {
      return jsonResponse(401, {
        error: "Not authenticated",
        code: "not_authenticated",
      });
    }
    // Google-only accounts have no password to verify, so there is nothing this
    // endpoint could check the caller against.
    if (!user.password_hash) {
      return jsonResponse(400, {
        error:
          "This account signs in with Google, so it has no password to change.",
        code: "no_password",
      });
    }
    if (!(await verifyPassword(currentPassword, user.password_hash))) {
      // 400, not 401: the caller IS authenticated, their body is wrong. A 401
      // here would read as "signed out" to any client that redirects on session
      // expiry, which is exactly the wrong reaction to a typo.
      return jsonResponse(400, {
        error: "Current password is incorrect",
        code: "invalid_current_password",
      });
    }
    // A no-op change would still revoke every other session, which reads as a
    // lockout with no benefit. Refuse it instead of silently signing people out.
    if (await verifyPassword(newPassword, user.password_hash)) {
      return jsonResponse(400, {
        error: "New password must be different from the current password",
        code: "password_unchanged",
      });
    }

    const now = Date.now();
    const hash = await hashPassword(newPassword);
    // Compare-and-swap on the hash that was just verified: two concurrent
    // changes must not both commit, and the loser must not overwrite a password
    // the user never saw. A guarded UPDATE that matches no rows is still a
    // successful statement, so the row count is what decides.
    let result;
    try {
      result = await env.DB.prepare(
        "UPDATE users SET password_hash=?, password_changed_at=? WHERE id=? AND password_hash=?",
      )
        .bind(hash, now, user.id, user.password_hash)
        .run();
    } catch (e) {
      console.warn("Password change failed:", safeErrorDetail(e));
      return jsonResponse(500, {
        error: "Could not update your password. Try again.",
      });
    }
    if (!(Number(result?.meta?.changes) > 0)) {
      return jsonResponse(409, {
        error: "Your password was changed elsewhere. Sign in again and retry.",
        code: "password_changed_elsewhere",
      });
    }

    // `password_changed_at` is the revocation clock, so the write above has just
    // invalidated every session issued before now — the caller's included. Mint
    // a replacement so the device that proved the old password stays signed in,
    // and so the native client gets a bearer token carrying the new claim.
    const plan =
      (user.plan && String(user.plan).trim().toLowerCase()) || "free";
    const token = await createSessionToken(env, {
      id: user.id,
      email: user.email,
      plan,
      password_changed_at: now,
    });
    return sessionResponse(
      request,
      { ok: true, user: { id: user.id, email: user.email, plan } },
      token,
    );
  }

  // GET /api/auth/google - redirect to Google OAuth
  if (path === "/api/auth/google" && request.method === "GET") {
    const clientId = env?.GOOGLE_CLIENT_ID;
    if (!clientId)
      return jsonResponse(500, { error: "Google OAuth not configured" });
    const redirectUri = url.origin + "/api/auth/google/callback";
    const state = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)));
    const authUrl =
      "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        access_type: "offline",
        prompt: "consent",
      }).toString();
    return new Response(null, {
      status: 302,
      headers: {
        Location: authUrl,
        "Set-Cookie":
          "oauth_state=" +
          state +
          "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600",
      },
    });
  }

  // GET /api/auth/google/callback
  if (path === "/api/auth/google/callback" && request.method === "GET") {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const cookieState = getCookie(request, "oauth_state");
    if (!code) return jsonResponse(400, { error: "Missing code" });
    if (!state || !cookieState || state !== cookieState)
      return jsonResponse(400, { error: "Invalid state" });
    const clientId = env?.GOOGLE_CLIENT_ID;
    const clientSecret = env?.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret)
      return jsonResponse(500, { error: "Google OAuth not configured" });
    if (!env?.AUTH_SECRET)
      return jsonResponse(500, { error: "AUTH_SECRET not configured" });
    const redirectUri = url.origin + "/api/auth/google/callback";

    let tokenData;
    try {
      const r = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }).toString(),
      });
      tokenData = await r.json();
    } catch (e) {
      return jsonResponse(502, {
        error: "Google token exchange failed: " + safeErrorDetail(e),
      });
    }

    const idToken = tokenData?.id_token;
    if (!idToken)
      return jsonResponse(502, { error: "No id_token from Google" });

    let googlePayload;
    try {
      const parts = idToken.split(".");
      googlePayload = JSON.parse(
        new TextDecoder().decode(b64urlDecode(parts[1])),
      );
    } catch {
      return jsonResponse(502, { error: "Invalid id_token" });
    }

    const email = String(googlePayload?.email || "").toLowerCase();
    const googleId = String(googlePayload?.sub || "");
    if (!validEmail(email))
      return jsonResponse(400, { error: "Google account has no email" });
    if (!env?.DB)
      return jsonResponse(500, { error: "Auth database not configured" });

    await ensureTables(env);
    let user = await findUserByEmail(env, email);
    if (!user) {
      const id = randomId();
      try {
        await env.DB.prepare(
          "INSERT INTO users (id, email, password_hash, provider, google_id, created_at, plan) VALUES (?,?,?,?,?,?,?)",
        )
          .bind(id, email, null, "google", googleId, Date.now(), "free")
          .run();
      } catch {
        await env.DB.prepare(
          "INSERT INTO users (id, email, password_hash, provider, google_id, created_at) VALUES (?,?,?,?,?,?)",
        )
          .bind(id, email, null, "google", googleId, Date.now())
          .run();
      }
      user = { id, email, plan: "free" };
    }
    const plan =
      (user.plan && String(user.plan).trim().toLowerCase()) || "free";
    // Shared factory: carries the account's revocation value, so a Google
    // sign-in for an account that has reset its password is not rejected the
    // moment it is issued.
    const token = await createSessionToken(env, {
      id: user.id,
      email: user.email,
      plan,
      password_changed_at: user.password_changed_at,
    });

    const headers = new Headers();
    headers.set("Location", "/");
    headers.append("Set-Cookie", setCookieHeader(token));
    headers.append(
      "Set-Cookie",
      "oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
    );
    return new Response(null, { status: 302, headers });
  }

  // POST /api/auth/forgot - request password reset email
  if (path === "/api/auth/forgot" && request.method === "POST") {
    const retryAfter = forgotRateLimiter(request);
    if (retryAfter !== null) {
      return jsonResponse(
        429,
        { error: "Too many reset attempts. Please wait." },
        { "Retry-After": String(retryAfter) },
      );
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(400, { error: "Invalid JSON" });
    }
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    if (!validEmail(email))
      return jsonResponse(400, { error: "Valid email required" });
    if (!env?.DB)
      return jsonResponse(500, { error: "Auth database not configured" });

    const user = await findUserByEmail(env, email);
    // Always return ok to not leak existence, but only create token if user exists and is local
    if (user && user.password_hash) {
      const token = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
      const id = randomId();
      const expiresAt = Date.now() + 60 * 60 * 1000; // 1 hour
      try {
        await env.DB.prepare(
          "INSERT INTO password_resets (id, email, token, expires_at, created_at, user_id) VALUES (?,?,?,?,?,?)",
        )
          .bind(id, email, token, expiresAt, Date.now(), user.id)
          .run();
        const resetUrl = `${url.origin}/login?token=${encodeURIComponent(token)}`;
        // Try to send via Resend if configured, otherwise log
        const resendKey = env?.RESEND_API_KEY;
        if (resendKey) {
          try {
            const from = env?.RESEND_FROM || "CoreZ <onboarding@resend.dev>";
            if (!env?.RESEND_FROM) {
              console.warn(
                "RESEND_FROM is not configured; Resend's sandbox sender can only deliver to the Resend account owner.",
              );
            }
            const resendResponse = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${resendKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from,
                to: email,
                subject: "Reset your CoreZ password",
                html: `<!doctype html><html><body style="margin:0;padding:0;background:#f4f4f5;">
<div style="background:#f4f4f5;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4e4e7;box-shadow:0 4px 24px rgba(0,0,0,0.06);">
    <div style="padding:28px 32px 20px;text-align:center;border-bottom:1px solid #e4e4e7;">
      <div style="font-size:22px;font-weight:800;letter-spacing:0.14em;color:#09090b;">COREZ</div>
      <div style="margin-top:6px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#71717a;font-weight:600;">Turn ideas into products</div>
    </div>
    <div style="padding:32px 32px 28px;">
      <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#18181b;line-height:1.3;">Reset your password</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3f3f46;">Hi there — you requested a password reset for <strong style="color:#18181b;">${email}</strong>.</p>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#3f3f46;">Click the button below to set a new password. This link <strong>expires in 1 hour</strong> and can only be used once.</p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${resetUrl}" style="display:inline-block;padding:13px 30px;background:#09090b;color:#ffffff;text-decoration:none;border-radius:9px;font-size:14px;font-weight:700;letter-spacing:0.02em;">Reset Password</a>
      </div>
      <div style="background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;padding:12px 14px;margin:0 0 18px;">
        <p style="margin:0;font-size:11px;line-height:1.5;color:#71717a;word-break:break-all;">Or copy this link:<br><a href="${resetUrl}" style="color:#09090b;word-break:break-all;">${resetUrl}</a></p>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#71717a;">If you didn't request this, you can safely ignore this email — your password won't change.</p>
    </div>
    <div style="padding:18px 32px;background:#fafafa;border-top:1px solid #e4e4e7;text-align:center;">
      <p style="margin:0;font-size:11px;line-height:1.5;color:#a1a1aa;">© ${new Date().getFullYear()} CoreZ • Sent from no-support@corez.pro • Automated message, please don't reply.</p>
    </div>
  </div>
  <p style="max-width:560px;margin:16px auto 0;text-align:center;font-size:11px;color:#a1a1aa;line-height:1.5;">Mercury • CoreZ auth</p>
</div>
</body></html>`,
              }),
            });
            if (!resendResponse?.ok) {
              let detail = "";
              try {
                detail = String(await resendResponse.text()).slice(0, 300);
              } catch {
                /* ignore an unreadable error body */
              }
              console.warn(
                "Resend rejected the reset email:",
                resendResponse?.status,
                detail,
              );
            }
          } catch (e) {
            console.warn("Resend failed:", safeErrorDetail(e));
          }
        } else {
          // No email provider: never write the reset secret to the logs. The
          // reset URL is a bearer credential — an operator reading logs could
          // otherwise take over any account that requested a reset. Log only
          // that a token was created, for whom, and when it expires.
          console.warn(
            `Password reset requested for ${email}: email provider (RESEND_API_KEY) is not configured; the reset link was not delivered and the token was not logged. Expires at ${new Date(expiresAt).toISOString()}.`,
          );
        }
        // Dev escape hatch only: printing the token in the HTTP response would
        // let anyone who knows an email take over the account when no email
        // provider is configured. A deployment must opt in explicitly
        // (AUTH_RESET_TOKEN_IN_RESPONSE=1) to include it in the response.
        if (
          !resendKey &&
          (env.AUTH_RESET_TOKEN_IN_RESPONSE === "1" ||
            env.ENVIRONMENT === "development")
        ) {
          return jsonResponse(200, {
            ok: true,
            message: "If that email exists, a reset link has been sent.",
            token,
            resetUrl,
          });
        }
      } catch (e) {
        console.warn("Failed to create reset token:", safeErrorDetail(e));
      }
    }
    return jsonResponse(200, {
      ok: true,
      message: "If that email exists, a reset link has been sent.",
    });
  }

  // POST /api/auth/reset - reset password with token
  if (path === "/api/auth/reset" && request.method === "POST") {
    const retryAfter = forgotRateLimiter(request);
    if (retryAfter !== null) {
      return jsonResponse(
        429,
        { error: "Too many reset attempts. Please wait." },
        { "Retry-After": String(retryAfter) },
      );
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(400, { error: "Invalid JSON" });
    }
    const token = String(body.token || "").trim();
    const password = String(body.password || "");
    if (!token) return jsonResponse(400, { error: "Reset token required" });
    if (password.length < 8)
      return jsonResponse(400, {
        error: "Password must be at least 8 characters",
      });
    if (!env?.DB)
      return jsonResponse(500, { error: "Auth database not configured" });

    const row = await env.DB.prepare(
      "SELECT * FROM password_resets WHERE token=?",
    )
      .bind(token)
      .first();
    if (!row)
      return jsonResponse(400, { error: "Invalid or expired reset token" });
    if (Number(row.used) === 1)
      return jsonResponse(400, { error: "Reset token already used" });
    if (Date.now() > Number(row.expires_at))
      return jsonResponse(400, { error: "Reset token expired" });

    // The token is bound to the account it was created for. Falling back to
    // email lookup keeps tokens issued before the user_id column existed
    // working for the same account; it can never resolve to a different one.
    const user = row.user_id
      ? await findUserById(env, String(row.user_id))
      : await findUserByEmail(env, String(row.email));
    if (!user) return jsonResponse(400, { error: "User not found" });

    const now = Date.now();
    const hash = await hashPassword(password);
    // The password write is CONDITIONAL on this request still owning a valid,
    // unused reset token, and both writes commit in one transaction.
    //
    // The claim alone is not enough. A guarded UPDATE that matches no rows is a
    // *successful* statement in SQL, so a batch whose claim lost the race still
    // committed the password write that preceded it — the rejected request's
    // password was the one left in the database. Repeating the token guard on
    // the password write means the loser of the race writes nothing at all.
    //
    // Order matters: the guard has to be evaluated while the token still reads
    // `used=0`, so the password write is first and the claim that spends the
    // token is second. The token's expiry and existence were established by the
    // read above; what this transaction has to settle is OWNERSHIP of the
    // single-use claim.
    let passwordResult;
    let claimResult;
    try {
      const results = await env.DB.batch([
        env.DB.prepare(
          `UPDATE users SET password_hash=?, password_changed_at=?
           WHERE id=?
             AND EXISTS (
               SELECT 1 FROM password_resets WHERE id=? AND used=0
             )`,
        ).bind(hash, now, user.id, row.id),
        env.DB.prepare(
          "UPDATE password_resets SET used=1 WHERE id=? AND used=0",
        ).bind(row.id),
      ]);
      passwordResult = results?.[0];
      claimResult = results?.[1];
    } catch (err) {
      // D1 batches are atomic: a failure means neither write happened.
      console.warn("Password reset failed:", safeErrorDetail(err));
      return jsonResponse(500, {
        error: "Password reset failed. Please request a new link.",
      });
    }
    const passwordWritten = Number(passwordResult?.meta?.changes) > 0;
    const claimed = Number(claimResult?.meta?.changes) > 0;
    if (!passwordWritten || !claimed) {
      // The token lost a race or expired between the read and the write.
      // Nothing was stored, so the existing password is untouched.
      return jsonResponse(400, { error: "Reset token already used or expired" });
    }
    // Session revocation is the password_changed_at write above: every token
    // issued before `now` now fails verifySession's comparison, so a stolen
    // session cannot survive the password change.

    return jsonResponse(200, {
      ok: true,
      message: "Password has been reset. You can now login.",
    });
  }

  return null;
}
