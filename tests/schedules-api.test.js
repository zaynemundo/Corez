// Scheduled reminders + notification inbox, end to end over the real Worker
// entrypoint and a real SQLite D1. The delivery test drives the actual cron
// handler, so "exactly one notification per due reminder" is proven rather
// than assumed.
import { describe, it, expect, beforeEach } from "vitest";
import worker from "../worker/entry.js";
import { createSqliteD1 } from "./helpers/sqliteD1.js";
import { createJWT, SESSION_COOKIE } from "../worker/auth.js";
import { ensureDbSchema } from "../worker/dbSchema.js";

const SECRET = "test-secret-reminders";
const BASE = "https://corez.test";

async function cookieFor(uid) {
  const token = await createJWT(
    { uid, email: `${uid}@test.dev`, exp: Math.floor(Date.now() / 1000) + 3600 },
    SECRET,
  );
  return `${SESSION_COOKIE}=${token}`;
}

async function seedUsers(db, ids) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT,
        provider TEXT DEFAULT 'local', google_id TEXT, created_at INTEGER NOT NULL,
        plan TEXT DEFAULT 'free', password_changed_at INTEGER DEFAULT 0
      )`,
    )
    .run();
  for (const id of ids) {
    await db
      .prepare("INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?,?,?)")
      .bind(id, `${id}@test.dev`, Date.now())
      .run();
  }
}

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

describe("scheduled reminders", () => {
  let db;
  let env;
  let alice;
  let bob;

  beforeEach(async () => {
    db = createSqliteD1();
    env = { AUTH_SECRET: SECRET, DB: db, ENVIRONMENT: "development" };
    await seedUsers(db, ["alice", "bob"]);
    await ensureDbSchema(env);
    alice = await cookieFor("alice");
    bob = await cookieFor("bob");
  });

  const call = (path, { method = "GET", cookie = null, body = null } = {}) =>
    worker.fetch(
      new Request(BASE + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );

  async function createReminder(cookie, body) {
    const response = await call("/api/schedules", {
      method: "POST",
      cookie,
      body,
    });
    return { response, body: await response.json() };
  }

  it("requires a signed-in session", async () => {
    const response = await call("/api/schedules");
    expect(response.status).toBe(401);
  });

  it("creates a reminder and lists it soonest first", async () => {
    const first = await createReminder(alice, {
      title: "Check pricing",
      dueAt: new Date(Date.now() + 7_200_000).toISOString(),
    });
    expect(first.response.status).toBe(201);
    expect(first.body.schedule).toMatchObject({
      title: "Check pricing",
      status: "pending",
      source: "manual",
    });

    await createReminder(alice, {
      title: "Call the client",
      dueAt: inAnHour(),
      source: "assistant",
    });

    const list = await call("/api/schedules", { cookie: alice });
    const payload = await list.json();
    expect(payload.counts.pending).toBe(2);
    expect(payload.schedules.map((entry) => entry.title)).toEqual([
      "Call the client",
      "Check pricing",
    ]);
    expect(payload.schedules[0].source).toBe("assistant");
  });

  it("rejects a missing title and a past time", async () => {
    const noTitle = await createReminder(alice, { dueAt: inAnHour() });
    expect(noTitle.response.status).toBe(400);

    const past = await createReminder(alice, {
      title: "Too late",
      dueAt: new Date(Date.now() - 3_600_000).toISOString(),
    });
    expect(past.response.status).toBe(400);
  });

  it("re-checks project ownership on create", async () => {
    const projectResponse = await call("/api/projects", {
      method: "POST",
      cookie: bob,
      body: { name: "Bob's project" },
    });
    const project = await projectResponse.json();

    const response = await createReminder(alice, {
      title: "Steal scope",
      dueAt: inAnHour(),
      projectId: project.id,
    });
    expect(response.response.status).toBe(403);
  });

  it("never exposes another account's reminders", async () => {
    const created = await createReminder(alice, {
      title: "Private note",
      dueAt: inAnHour(),
    });
    const id = created.body.schedule.id;

    const list = await call("/api/schedules", { cookie: bob });
    expect((await list.json()).schedules).toEqual([]);

    const patch = await call(`/api/schedules/${id}`, {
      method: "PATCH",
      cookie: bob,
      body: { status: "canceled" },
    });
    expect(patch.status).toBe(404);

    const remove = await call(`/api/schedules/${id}`, {
      method: "DELETE",
      cookie: bob,
    });
    expect(remove.status).toBe(404);
  });

  it("completes, cancels and deletes a reminder", async () => {
    const created = await createReminder(alice, {
      title: "Ship the report",
      dueAt: inAnHour(),
    });
    const id = created.body.schedule.id;

    const completed = await call(`/api/schedules/${id}`, {
      method: "PATCH",
      cookie: alice,
      body: { status: "completed" },
    });
    expect(completed.status).toBe(200);
    expect((await completed.json()).schedule.status).toBe("completed");

    const pending = await call("/api/schedules", { cookie: alice });
    expect((await pending.json()).schedules).toEqual([]);

    const removed = await call(`/api/schedules/${id}`, {
      method: "DELETE",
      cookie: alice,
    });
    expect(removed.status).toBe(200);

    const gone = await call(`/api/schedules/${id}`, {
      method: "PATCH",
      cookie: alice,
      body: { status: "pending" },
    });
    expect(gone.status).toBe(404);
  });

  it("reopens a delivered reminder when its time is edited", async () => {
    const created = await createReminder(alice, {
      title: "Repeat me",
      dueAt: new Date(Date.now() + 1_000).toISOString(),
    });
    const id = created.body.schedule.id;
    await worker.scheduled({ scheduledTime: Date.now() + 5_000 }, env, {});

    const delivered = await call("/api/schedules?status=all", { cookie: alice });
    const rows = (await delivered.json()).schedules;
    expect(rows[0].status).toBe("delivered");

    const reopened = await call(`/api/schedules/${id}`, {
      method: "PATCH",
      cookie: alice,
      body: { dueAt: new Date(Date.now() + 7_200_000).toISOString() },
    });
    expect(reopened.status).toBe(200);
    expect((await reopened.json()).schedule.status).toBe("pending");
  });

  it("delivers a due reminder exactly once through the cron sweep", async () => {
    await createReminder(alice, {
      title: "Due now",
      dueAt: new Date(Date.now() + 500).toISOString(),
    });

    await worker.scheduled({ scheduledTime: Date.now() + 2_000 }, env, {});

    const inbox = await call("/api/notifications", { cookie: alice });
    const first = await inbox.json();
    expect(first.unreadCount).toBe(1);
    expect(first.notifications[0]).toMatchObject({
      kind: "schedule_due",
      title: "Due now",
      link: "/assistant",
    });

    // A second tick must not duplicate the notification.
    await worker.scheduled({ scheduledTime: Date.now() + 4_000 }, env, {});
    const second = await (await call("/api/notifications", { cookie: alice })).json();
    expect(second.notifications).toHaveLength(1);

    const all = await call("/api/schedules?status=all", { cookie: alice });
    expect((await all.json()).schedules[0].status).toBe("delivered");

    // Another account never sees it.
    const bobInbox = await (await call("/api/notifications", { cookie: bob })).json();
    expect(bobInbox.notifications).toEqual([]);
    expect(bobInbox.unreadCount).toBe(0);
  });

  it("delivers on read even between cron ticks", async () => {
    await createReminder(alice, {
      title: "Poll delivery",
      dueAt: new Date(Date.now() + 300).toISOString(),
    });
    await new Promise((resolve) => setTimeout(resolve, 500));

    const inbox = await (await call("/api/notifications", { cookie: alice })).json();
    expect(inbox.unreadCount).toBe(1);
    expect(inbox.notifications[0].title).toBe("Poll delivery");
  });

  it("marks notifications read and clears only read rows", async () => {
    await createReminder(alice, {
      title: "Read me",
      dueAt: new Date(Date.now() + 300).toISOString(),
    });
    await worker.scheduled({ scheduledTime: Date.now() + 2_000 }, env, {});

    const read = await call("/api/notifications/read", {
      method: "POST",
      cookie: alice,
      body: { all: true },
    });
    expect((await read.json()).unreadCount).toBe(0);

    const afterRead = await (await call("/api/notifications", { cookie: alice })).json();
    expect(afterRead.notifications[0].readAt).toBeGreaterThan(0);

    const cleared = await call("/api/notifications", {
      method: "DELETE",
      cookie: alice,
    });
    expect((await cleared.json()).deleted).toBe(1);

    const empty = await (await call("/api/notifications", { cookie: alice })).json();
    expect(empty.notifications).toEqual([]);
  });

  it("shows upcoming reminders to the Assistant context for the same project", async () => {
    const projectResponse = await call("/api/projects", {
      method: "POST",
      cookie: alice,
      body: { name: "Alpha Site" },
    });
    const project = await projectResponse.json();
    await createReminder(alice, {
      title: "Re-check the pricing page",
      dueAt: inAnHour(),
      projectId: project.id,
    });

    const response = await call("/api/assistant/context", {
      method: "POST",
      cookie: alice,
      body: { query: "What is coming up?", projectId: project.id },
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.context).toContain("UPCOMING REMINDERS");
    expect(payload.context).toContain("Re-check the pricing page");
    expect(payload.counts.reminders).toBe(1);
  });
});
