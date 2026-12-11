// POST /api/auth/change-password against the real Worker entrypoint and a real
// in-memory SQLite D1.
//
// The endpoint is the only place a signed-in account can rotate its own
// password, so the tests pin the part that matters: the CURRENT password is
// re-verified, a wrong one writes nothing, and a successful change rotates the
// session instead of leaving the caller signed out.
import { describe, it, expect } from "vitest";
import worker from "../worker/entry.js";
import { createSqliteD1 } from "./helpers/sqliteD1.js";
import {
  SESSION_COOKIE,
  createSessionToken,
  ensureTables,
  hashPassword,
  verifyPassword,
} from "../worker/auth.js";

// The auth routes share a per-IP limiter, so every request gets its own address:
// a loop of requests from one IP would hit 429 and mask what is being tested.
let ipCounter = 0;
function nextIp() {
  ipCounter += 1;
  return "203.0.113." + (ipCounter % 250);
}

async function createEnv() {
  const db = createSqliteD1();
  const env = {
    DB: db,
    AUTH_SECRET: "change-password-contract-secret",
    ENVIRONMENT: "production",
  };
  await ensureTables(env);
  return env;
}

// Wraps the SQLite adapter so the guarded password write reports "no rows" the
// way D1 does when a concurrent change already replaced the hash. Reads still
// go to the real database.
function dbWithLostUpdateRace(db) {
  return {
    ...db,
    prepare(sql) {
      if (/^UPDATE users SET password_hash=/.test(sql.trim())) {
        return {
          bind() {
            return this;
          },
          async run() {
            return { success: true, meta: { changes: 0, last_row_id: 0 } };
          },
          async first() {
            return null;
          },
          async all() {
            return { success: true, results: [], meta: {} };
          },
        };
      }
      return db.prepare(sql);
    },
  };
}

async function seedUser(db, { email, password, provider = "local", plan = "free" }) {
  const id = crypto.randomUUID();
  const hash = password ? await hashPassword(password) : null;
  await db
    .prepare(
      "INSERT INTO users (id, email, password_hash, provider, created_at, plan) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id, email, hash, provider, Date.now(), plan)
    .run();
  return { id, email, plan };
}

async function cookieFor(env, user) {
  return SESSION_COOKIE + "=" + (await createSessionToken(env, user));
}

function request(env, path, { method = "GET", body, cookie, ip } = {}) {
  const headers = { "CF-Connecting-IP": ip || nextIp() };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return worker.fetch(
    new Request("https://corez.pro" + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}

async function storedPassword(env, userId) {
  return env.DB.prepare(
    "SELECT password_hash, password_changed_at FROM users WHERE id=?",
  )
    .bind(userId)
    .first();
}

describe("POST /api/auth/change-password", () => {
  it("refuses an anonymous caller", async () => {
    const env = await createEnv();
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      body: { current_password: "Oldpass#1", new_password: "Newpass#2" },
    });
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("not_authenticated");
  });

  it("refuses a wrong current password and writes nothing", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "wrong-current@corez.pro",
      password: "Oldpass#1",
    });
    const before = await storedPassword(env, user.id);

    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "NotMyPassword#1", new_password: "Newpass#2" },
    });
    // 400, not 401: the request is authenticated, the field is wrong.
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("invalid_current_password");

    const after = await storedPassword(env, user.id);
    expect(after.password_hash).toBe(before.password_hash);
    expect(after.password_changed_at ?? 0).toBe(before.password_changed_at ?? 0);
    expect(await verifyPassword("Oldpass#1", after.password_hash)).toBe(true);
  });

  it("refuses a new password below the 8 character floor", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "too-short@corez.pro",
      password: "Oldpass#1",
    });
    const before = await storedPassword(env, user.id);

    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "Oldpass#1", new_password: "short" },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("password_too_short");
    expect((await storedPassword(env, user.id)).password_hash).toBe(
      before.password_hash,
    );
  });

  it("refuses reusing the current password", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "same-password@corez.pro",
      password: "Oldpass#1",
    });
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "Oldpass#1", new_password: "Oldpass#1" },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("password_unchanged");
  });

  it("refuses an account that signs in with Google only", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "google-only@corez.pro",
      provider: "google",
      password: null,
    });
    const before = await storedPassword(env, user.id);
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "anything#1", new_password: "Newpass#2" },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("no_password");
    // Nothing was written to an account that has no password.
    expect((await storedPassword(env, user.id)).password_hash).toBe(
      before.password_hash,
    );
    expect(before.password_hash).toBeNull();
  });

  it("requires the current password field, not only the new one", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "missing-current@corez.pro",
      password: "Oldpass#1",
    });
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { new_password: "Newpass#2" },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("password_fields_required");
  });

  it("requires both password fields", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "missing-fields@corez.pro",
      password: "Oldpass#1",
    });
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "Oldpass#1" },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("password_fields_required");
  });

  it("answers a JSON body that is not an object with a 400, not a crash", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "null-body@corez.pro",
      password: "Oldpass#1",
    });
    // JSON.stringify(null) is the literal `null`, which JSON.parse accepts.
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: null,
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("password_fields_required");
  });

  it("changes the password, keeps the caller signed in and revokes the old session", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "rotate@corez.pro",
      password: "Oldpass#1",
    });
    const oldCookie = await cookieFor(env, user);

    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: oldCookie,
      body: { current_password: "Oldpass#1", new_password: "Newpass#2" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.user).toMatchObject({ email: "rotate@corez.pro" });
    // The browser transport never puts the token in the body; the rotated
    // session arrives as a cookie instead.
    expect(body.token).toBeUndefined();

    const stored = await storedPassword(env, user.id);
    expect(await verifyPassword("Newpass#2", stored.password_hash)).toBe(true);
    expect(await verifyPassword("Oldpass#1", stored.password_hash)).toBe(false);
    expect(Number(stored.password_changed_at)).toBeGreaterThan(0);

    const setCookie = res.headers.get("Set-Cookie") || "";
    expect(setCookie).toContain(SESSION_COOKIE + "=");
    const freshCookie = setCookie.split(";")[0];

    const me = await request(env, "/api/auth/me", { cookie: freshCookie });
    expect(me.status).toBe(200);
    expect((await me.json()).user.email).toBe("rotate@corez.pro");

    // password_changed_at is the revocation clock: the session that made the
    // change is dead, which is what signs every other device out.
    const revoked = await request(env, "/api/auth/me", { cookie: oldCookie });
    expect(revoked.status).toBe(401);
  });

  it("refuses a write whose verified hash was replaced mid-flight", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "lost-race@corez.pro",
      password: "Oldpass#1",
    });
    // The guarded UPDATE matches nothing, exactly as when another request
    // committed a new hash between this request's read and its write.
    const raced = { ...env, DB: dbWithLostUpdateRace(env.DB) };

    const res = await request(raced, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "Oldpass#1", new_password: "Newpass#2" },
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("password_changed_elsewhere");
    // The loser of the race must not hand out a session for a password it never
    // stored, and must not have written anything.
    expect(res.headers.get("Set-Cookie")).toBeNull();
    const after = await storedPassword(env, user.id);
    expect(await verifyPassword("Oldpass#1", after.password_hash)).toBe(true);
    expect(await verifyPassword("Newpass#2", after.password_hash)).toBe(false);
  });

  it("throttles repeated guesses from one client", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "throttle@corez.pro",
      password: "Oldpass#1",
    });
    const cookie = await cookieFor(env, user);
    // One client: the limiter is per CF-Connecting-IP, so a fixed address is the
    // only way to reach the 429 branch. The shared bucket is 10 requests/min.
    const statuses = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const res = await request(env, "/api/auth/change-password", {
        method: "POST",
        cookie,
        ip: "198.18.0.7",
        body: { current_password: `Guess#${attempt}`, new_password: "Newpass#2" },
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(400));
    expect(statuses[10]).toBe(429);
  });

  it("signs in with the new password and rejects the old one", async () => {
    const env = await createEnv();
    const user = await seedUser(env.DB, {
      email: "signin@corez.pro",
      password: "Oldpass#1",
    });
    const res = await request(env, "/api/auth/change-password", {
      method: "POST",
      cookie: await cookieFor(env, user),
      body: { current_password: "Oldpass#1", new_password: "Newpass#2" },
    });
    expect(res.status).toBe(200);

    const withNew = await request(env, "/api/auth/login", {
      method: "POST",
      body: { email: "signin@corez.pro", password: "Newpass#2" },
    });
    expect(withNew.status).toBe(200);

    const withOld = await request(env, "/api/auth/login", {
      method: "POST",
      body: { email: "signin@corez.pro", password: "Oldpass#1" },
    });
    expect(withOld.status).toBe(401);
  });
});
