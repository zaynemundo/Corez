// Durable Activity records over the real Worker entrypoint and SQLite D1.
import { describe, it, expect, beforeEach } from 'vitest';
import worker from '../worker/entry.js';
import { createSqliteD1 } from './helpers/sqliteD1.js';
import { createJWT, SESSION_COOKIE } from '../worker/auth.js';
import { ensureDbSchema } from '../worker/dbSchema.js';

const SECRET = 'test-secret-activity';
const BASE = 'https://corez.test';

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
      .prepare('INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?,?,?)')
      .bind(id, `${id}@test.dev`, Date.now())
      .run();
  }
}

describe('Activity API', () => {
  let db;
  let env;
  let alice;
  let bob;
  let chat;
  let project;

  beforeEach(async () => {
    db = createSqliteD1();
    env = { AUTH_SECRET: SECRET, DB: db, ENVIRONMENT: 'development' };
    await seedUsers(db, ['alice', 'bob']);
    await ensureDbSchema(env);
    alice = await cookieFor('alice');
    bob = await cookieFor('bob');

    const projectRes = await worker.fetch(
      new Request(`${BASE}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: alice },
        body: JSON.stringify({ name: 'Launch Site' }),
      }),
      env,
    );
    project = await projectRes.json();
    const chatRes = await worker.fetch(
      new Request(`${BASE}/api/chats`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: alice },
        body: JSON.stringify({ title: 'Coffee build' }),
      }),
      env,
    );
    chat = await chatRes.json();
    await worker.fetch(
      new Request(`${BASE}/api/projects/${project.id}/chats`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: alice },
        body: JSON.stringify({ chatId: chat.id }),
      }),
      env,
    );
  });

  const call = (path, { method = 'GET', cookie = null, body = null } = {}) =>
    worker.fetch(
      new Request(BASE + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );

  async function createActivity(cookie = alice) {
    const response = await call('/api/activity', {
      method: 'POST',
      cookie,
      body: {
        chatId: chat.id,
        projectId: project.id,
        kind: 'build',
        title: 'Coffee landing page',
        status: 'running',
        metadata: { prompt: 'Build a coffee landing page' },
      },
    });
    expect(response.status).toBe(201);
    return (await response.json()).activity;
  }

  it('requires a signed-in session', async () => {
    const response = await call('/api/activity');
    expect(response.status).toBe(401);
  });

  it('records requested → running → completed and keeps timestamps', async () => {
    const created = await createActivity();
    expect(created.id).toMatch(/^act_/);
    expect(created.status).toBe('running');
    expect(created.chatId).toBe(chat.id);
    expect(created.projectId).toBe(project.id);
    expect(created.metadata.prompt).toContain('coffee');
    expect(created.startedAt).toBeGreaterThan(0);

    const detail = await call(`/api/activity/${created.id}`, {
      method: 'PATCH',
      cookie: alice,
      body: { detail: 'Writing the hero section' },
    });
    expect(detail.status).toBe(200);
    expect((await detail.json()).activity.detail).toBe('Writing the hero section');

    const completed = await call(`/api/activity/${created.id}`, {
      method: 'PATCH',
      cookie: alice,
      body: { status: 'completed', resultSummary: 'Landing page drafted' },
    });
    expect(completed.status).toBe(200);
    const done = (await completed.json()).activity;
    expect(done.status).toBe('completed');
    expect(done.resultSummary).toBe('Landing page drafted');
    expect(done.finishedAt).toBeGreaterThan(0);

    const list = await call('/api/activity', { cookie: alice });
    const body = await list.json();
    expect(body.activities).toHaveLength(1);
    expect(body.activities[0].id).toBe(created.id);
  });

  it('supports needs_approval and canceled states', async () => {
    const created = await createActivity();
    const approval = await call(`/api/activity/${created.id}`, {
      method: 'PATCH',
      cookie: alice,
      body: { status: 'needs_approval', detail: 'Ready to apply the change' },
    });
    expect((await approval.json()).activity.status).toBe('needs_approval');

    const canceled = await call(`/api/activity/${created.id}`, {
      method: 'PATCH',
      cookie: alice,
      body: { status: 'canceled', error: 'Stopped by the user' },
    });
    expect((await canceled.json()).activity.status).toBe('canceled');
  });

  it('rejects foreign chats and unknown statuses', async () => {
    const foreign = await call('/api/activity', {
      method: 'POST',
      cookie: bob,
      body: { chatId: chat.id, title: 'steal' },
    });
    expect(foreign.status).toBe(403);

    const created = await createActivity();
    const bad = await call(`/api/activity/${created.id}`, {
      method: 'PATCH',
      cookie: alice,
      body: { status: 'shadow-complete' },
    });
    expect(bad.status).toBe(400);
  });

  it('never lets another account read or update the record', async () => {
    const created = await createActivity();
    const list = await call('/api/activity', { cookie: bob });
    expect((await list.json()).activities).toEqual([]);

    const read = await call(`/api/activity/${created.id}`, { cookie: bob });
    expect(read.status).toBe(404);

    const update = await call(`/api/activity/${created.id}`, {
      method: 'PATCH',
      cookie: bob,
      body: { status: 'completed' },
    });
    expect(update.status).toBe(404);
  });

  it('deletes records with their chat', async () => {
    const created = await createActivity();
    const deleted = await call(`/api/chats/${chat.id}`, {
      method: 'DELETE',
      cookie: alice,
    });
    expect(deleted.status).toBe(200);
    const list = await call('/api/activity', { cookie: alice });
    expect((await list.json()).activities).toEqual([]);
    expect(created.id).toBeTruthy();
  });
});
