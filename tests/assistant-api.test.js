// Corez Assistant — end-to-end backend contract tests over the real Worker
// entrypoint and a real SQLite D1.
//
// These are the acceptance scenarios from the feature brief: an old builder
// decision, a newer overriding decision, two projects with conflicting
// preferences, a deleted chat, and another account trying to read any of it.
// They also pin the memory-correction surface, cross-chat switch, task
// distinction, pre-feature history and the assistant thread isolation.
import { describe, it, expect, beforeEach } from 'vitest';
import worker from '../worker/entry.js';
import { createSqliteD1 } from './helpers/sqliteD1.js';
import { createJWT, SESSION_COOKIE } from '../worker/auth.js';
import { ensureDbSchema } from '../worker/dbSchema.js';

const SECRET = 'test-secret-assistant';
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

describe('Corez Assistant memory API', () => {
  let db;
  let env;
  let alice;
  let bob;

  beforeEach(async () => {
    db = createSqliteD1();
    env = { AUTH_SECRET: SECRET, DB: db, ENVIRONMENT: 'development' };
    await seedUsers(db, ['alice', 'bob']);
    await ensureDbSchema(env);
    alice = await cookieFor('alice');
    bob = await cookieFor('bob');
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

  async function createProject(cookie, name) {
    const response = await call('/api/projects', {
      method: 'POST',
      cookie,
      body: { name },
    });
    expect(response.status).toBe(201);
    return await response.json();
  }

  async function createChat(cookie, title, projectId = null) {
    const response = await call('/api/chats', {
      method: 'POST',
      cookie,
      body: { title },
    });
    expect(response.status).toBe(201);
    const chat = await response.json();
    if (projectId) {
      const moved = await call(`/api/projects/${projectId}/chats`, {
        method: 'PUT',
        cookie,
        body: { chatId: chat.id },
      });
      expect(moved.status).toBe(200);
    }
    return chat;
  }

  async function append(cookie, chatId, content, role = 'user') {
    const response = await call(`/api/chats/${chatId}/messages`, {
      method: 'POST',
      cookie,
      body: { role, content },
    });
    expect(response.status).toBe(201);
    return await response.json();
  }

  async function ask(query, projectId) {
    const response = await call('/api/assistant/context', {
      method: 'POST',
      cookie: alice,
      body: { query, projectId },
    });
    return { response, body: await response.json() };
  }

  it('requires a signed-in session', async () => {
    const response = await call('/api/assistant/context', {
      method: 'POST',
      body: { query: 'What did we decide?' },
    });
    expect(response.status).toBe(401);
  });

  it('finds an old builder-chat request and never presents it as completed work', async () => {
    const project = await createProject(alice, 'Landing Page');
    const chat = await createChat(alice, 'Pricing section build', project.id);
    await append(
      alice,
      chat.id,
      'Please remove the pricing section from the landing page.',
    );

    const { response, body } = await ask(
      'What did we decide about the pricing section?',
      project.id,
    );
    expect(response.status).toBe(200);
    expect(body.context).toContain('remove the pricing section');
    expect(body.context).toMatch(/NOT verified/i);
    expect(body.context).not.toMatch(/RECORDED COMPLETIONS[\s\S]*remove the pricing/i);
    expect(body.context).toContain(`/chat/${chat.id}`);
    expect(body.sources.some((source) => source.chatId === chat.id)).toBe(true);
    expect(body.activeProjectId).toBe(project.id);
  });

  it('answers “is it live?” from the publish record, not from chat text', async () => {
    const project = await createProject(alice, 'Published Project');
    const chat = await createChat(alice, 'Coffee site build', project.id);
    await append(alice, chat.id, 'Build a coffee landing page.');

    env.ASSET_BUCKET = {
      async list({ prefix }) {
        if (prefix === 'users/alice/publish/') {
          return {
            objects: [{ key: 'users/alice/publish/coffee-shop.json' }],
            truncated: false,
          };
        }
        return { objects: [], truncated: false };
      },
      async get(key) {
        if (key !== 'users/alice/publish/coffee-shop.json') return null;
        return {
          async text() {
            return JSON.stringify({
              html: '<!doctype html><html><body>Coffee</body></html>',
              slug: 'coffee-shop',
              sessionId: chat.id,
              ownerUserId: 'alice',
              title: 'Coffee site',
              createdAt: '2026-12-03T10:00:00.000Z',
            });
          },
        };
      },
    };

    const { body } = await ask('Is the coffee site live?', project.id);
    expect(body.context).toContain('PUBLISHED REVISIONS');
    expect(body.context).toContain('/coffee-shop');
    expect(body.context).toContain('only source of truth');
    expect(body.context).not.toMatch(/PUBLISHED REVISIONS[\s\S]*no published page found/i);
  });

  it('finds a decision on the 101st chat, past the sidebar listing cap', async () => {
    const project = await createProject(alice, 'Big History');
    const base = Date.now() - 200 * 86_400_000;
    for (let i = 1; i <= 101; i += 1) {
      const chatId = `bulk_chat_${String(i).padStart(3, '0')}`;
      const createdAt = base + i * 60_000;
      await db
        .prepare(
          'INSERT INTO chats (id, user_id, title, created_at, updated_at, project_id) VALUES (?,?,?,?,?,?)',
        )
        .bind(chatId, 'alice', `Bulk chat ${i}`, createdAt, createdAt, project.id)
        .run();
      await db
        .prepare(
          'INSERT INTO chat_messages (id, chat_id, user_id, role, content, created_at) VALUES (?,?,?,?,?,?)',
        )
        .bind(
          `bulk_msg_${i}`,
          chatId,
          'alice',
          'user',
          i === 101
            ? 'Use the harbour palette for the header.'
            : `Ordinary note number ${i} about layout spacing.`,
          createdAt,
        )
        .run();
    }

    const { body } = await ask(
      'What did we decide about the harbour palette?',
      project.id,
    );
    expect(body.context).toContain('harbour palette');
    expect(body.sources.some((source) => source.chatId === 'bulk_chat_101')).toBe(
      true,
    );
  });

  it('finds and prefers a correction after message 500 in one long thread', async () => {
    const project = await createProject(alice, 'Long Thread');
    const chat = await createChat(alice, 'Long thread', project.id);
    const base = Date.now() - 10_000_000;
    for (let i = 1; i <= 502; i += 1) {
      const content =
        i === 501
          ? 'Use caldera green for the checkout button.'
          : i === 502
            ? 'Actually use basin blue for the checkout button instead.'
            : `Filler message ${i} with no durable decision.`;
      await db
        .prepare(
          'INSERT INTO chat_messages (id, chat_id, user_id, role, content, created_at) VALUES (?,?,?,?,?,?)',
        )
        .bind(
          `long_msg_${String(i).padStart(3, '0')}`,
          chat.id,
          'alice',
          'user',
          content,
          base + i,
        )
        .run();
    }

    const { body } = await ask(
      'What did we decide about the checkout button?',
      project.id,
    );
    expect(body.context).toContain('basin blue');
    expect(body.context).toContain('caldera green');
    const basinAt = body.context.indexOf('basin blue');
    const calderaAt = body.context.indexOf('caldera green');
    expect(basinAt).toBeGreaterThanOrEqual(0);
    expect(calderaAt).toBeGreaterThanOrEqual(0);
    expect(basinAt).toBeLessThan(calderaAt);
  });

  it('moves a learned decision with a chat between projects', async () => {
    const alpha = await createProject(alice, 'Alpha Move');
    const beta = await createProject(alice, 'Beta Move');
    const chat = await createChat(alice, 'Moved build', alpha.id);
    await append(alice, chat.id, 'Use cobalt for the header.');

    const moved = await call(`/api/projects/${beta.id}/chats`, {
      method: 'PUT',
      cookie: alice,
      body: { chatId: chat.id },
    });
    expect(moved.status).toBe(200);

    const { body } = await ask('What colour do we use for the header?', beta.id);
    expect(body.context).toContain('cobalt');
    expect(body.context).toContain('Beta Move');
  });

  it('prefers a newer correction over the older decision it overrides', async () => {
    const project = await createProject(alice, 'Landing Page');
    const chat = await createChat(alice, 'Pricing section build', project.id);
    await append(
      alice,
      chat.id,
      'Please remove the pricing section from the landing page.',
    );
    await new Promise((resolve) => setTimeout(resolve, 12));
    const newer = await append(
      alice,
      chat.id,
      'Actually keep the pricing section but move it below the FAQ.',
    );

    const { body } = await ask(
      'What did we decide about the pricing section?',
      project.id,
    );
    expect(body.context).toContain('keep the pricing section');
    expect(body.context.indexOf('keep the pricing section')).toBeLessThan(
      body.context.indexOf('remove the pricing section') === -1
        ? Number.MAX_SAFE_INTEGER
        : body.context.indexOf('remove the pricing section'),
    );
    expect(body.sources.some((source) => source.messageId === newer.id)).toBe(
      true,
    );

    const memories = await (
      await call(`/api/assistant/memories?projectId=${project.id}`, {
        cookie: alice,
      })
    ).json();
    const activeTexts = memories.memories.map((memory) => memory.text);
    expect(activeTexts.some((text) => text.includes('keep the pricing section'))).toBe(
      true,
    );
    expect(activeTexts.some((text) => text.includes('remove the pricing section'))).toBe(
      false,
    );
  });

  it('includes explicit account memories but not inferred guesses', async () => {
    const project = await createProject(alice, 'Memory Project');
    await db
      .prepare(
        `INSERT INTO user_memories (user_id, key, category, text, tags, metadata, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .bind(
        'alice',
        'preference.tone',
        'preference',
        'I prefer concise answers with a short summary first.',
        '[]',
        '{}',
        new Date().toISOString(),
        new Date().toISOString(),
      )
      .run();
    await db
      .prepare(
        `INSERT INTO user_memories (user_id, key, category, text, tags, metadata, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .bind(
        'alice',
        'interest.design',
        'inference',
        'User appears to work in design',
        '[]',
        '{}',
        new Date().toISOString(),
        new Date().toISOString(),
      )
      .run();

    const { body } = await ask('How should you answer me?', project.id);
    expect(body.context).toContain('concise answers');
    expect(body.context).toContain('SAVED ACCOUNT MEMORIES');
    expect(body.context).not.toContain('appears to work in design');
  });

  it('says the history does not confirm a question when nothing matches', async () => {
    const project = await createProject(alice, 'Empty Project');
    const { body } = await ask('What did we decide about the Mars office?', project.id);
    expect(body.context).toContain("history does not confirm");
    expect(body.sources).toEqual([]);
    expect(body.counts.memories).toBe(0);
    expect(body.counts.messages).toBe(0);
  });

  it('keeps project preferences separate and widens only for a comparison', async () => {
    const alpha = await createProject(alice, 'Alpha Site');
    const beta = await createProject(alice, 'Beta Site');
    const alphaChat = await createChat(alice, 'Alpha brand', alpha.id);
    const betaChat = await createChat(alice, 'Beta brand', beta.id);
    await append(alice, alphaChat.id, 'Use blue as the primary brand color.');
    await append(alice, betaChat.id, 'Use red as the primary brand color.');

    const alphaOnly = await ask('What brand color did we choose?', alpha.id);
    expect(alphaOnly.body.context).toContain('blue');
    expect(alphaOnly.body.context).not.toContain('red');

    const compared = await ask(
      'Compare the brand color decisions across Alpha Site and Beta Site',
      alpha.id,
    );
    expect(compared.body.context).toContain('blue');
    expect(compared.body.context).toContain('red');
    expect(compared.body.context).toContain('Alpha Site');
    expect(compared.body.context).toContain('Beta Site');

    const alphaMemories = await (
      await call(`/api/assistant/memories?projectId=${alpha.id}`, {
        cookie: alice,
      })
    ).json();
    expect(
      alphaMemories.memories.find((memory) => memory.text.includes('blue'))
        ?.projectId,
    ).toBe(alpha.id);
    expect(
      alphaMemories.memories.some((memory) => memory.text.includes('red')),
    ).toBe(false);

    const off = await call('/api/assistant/settings', {
      method: 'PATCH',
      cookie: alice,
      body: { crossChatMemory: false },
    });
    expect(off.status).toBe(200);
    expect((await off.json()).settings.crossChatMemory).toBe(false);

    const offCompare = await ask(
      'Compare the brand color decisions across Alpha Site and Beta Site',
      alpha.id,
    );
    expect(offCompare.body.memoryEnabled).toBe(false);
    expect(offCompare.body.context).toContain('blue');
    expect(offCompare.body.context).not.toContain('red');

    const state = await (
      await call(`/api/assistant/state?projectId=${alpha.id}`, { cookie: alice })
    ).json();
    expect(state.settings.crossChatMemory).toBe(false);
  });

  it('drops a deleted chat and its derived memories from retrieval and the panel', async () => {
    const project = await createProject(alice, 'Careers Redesign');
    const chat = await createChat(alice, 'Careers page build', project.id);
    await append(alice, chat.id, 'Remove the careers page from the site.');

    const before = await ask('What did we decide about the careers page?', project.id);
    expect(before.body.context).toContain('careers page');
    expect(before.body.sources.some((source) => source.chatId === chat.id)).toBe(
      true,
    );

    const deleted = await call(`/api/chats/${chat.id}`, {
      method: 'DELETE',
      cookie: alice,
    });
    expect(deleted.status).toBe(200);

    const after = await ask('What did we decide about the careers page?', project.id);
    expect(after.body.context).not.toContain('careers page');
    expect(after.body.sources.some((source) => source.chatId === chat.id)).toBe(
      false,
    );

    const memories = await (
      await call(`/api/assistant/memories?projectId=${project.id}`, {
        cookie: alice,
      })
    ).json();
    expect(
      memories.memories.some((memory) => memory.text.includes('careers page')),
    ).toBe(false);
  });

  it('never lets another account read, compare, edit or delete the history', async () => {
    const project = await createProject(alice, 'Private Project');
    const chat = await createChat(alice, 'Private build', project.id);
    await append(alice, chat.id, 'Remove the pricing section from the landing page.');

    const contextResponse = await call('/api/assistant/context', {
      method: 'POST',
      cookie: bob,
      body: {
        query: 'What did we decide about the pricing section?',
        projectId: project.id,
      },
    });
    expect(contextResponse.status).toBe(403);

    const bobState = await call('/api/assistant/state', { cookie: bob });
    const bobStateBody = await bobState.json();
    expect(bobStateBody.projects).toEqual([]);

    const bobContext = await call('/api/assistant/context', {
      method: 'POST',
      cookie: bob,
      body: { query: 'What did we decide about the pricing section?' },
    });
    expect(bobContext.status).toBe(200);
    expect((await bobContext.json()).context).not.toContain('pricing section');

    const bobMemories = await (
      await call('/api/assistant/memories', { cookie: bob })
    ).json();
    expect(bobMemories.memories).toEqual([]);

    const aliceMemories = await (
      await call(`/api/assistant/memories?projectId=${project.id}`, {
        cookie: alice,
      })
    ).json();
    expect(aliceMemories.memories.length).toBeGreaterThan(0);
    const memoryId = aliceMemories.memories[0].id;

    const bobEdit = await call(`/api/assistant/memories/${memoryId}`, {
      method: 'PATCH',
      cookie: bob,
      body: { text: 'stolen edit' },
    });
    expect(bobEdit.status).toBe(404);

    const bobDelete = await call(`/api/assistant/memories/${memoryId}`, {
      method: 'DELETE',
      cookie: bob,
    });
    expect(bobDelete.status).toBe(404);

    const bobThread = await call(`/api/assistant/messages?projectId=${project.id}`, {
      cookie: bob,
    });
    expect(bobThread.status).toBe(403);
  });

  it('indexes conversations that existed before the feature and lets users correct memories', async () => {
    const project = await createProject(alice, 'Legacy Project');
    const now = Date.now() - 86_400_000;
    // Inserted directly, as a chat written before the Assistant feature
    // existed: no ingestion hook ran for this row.
    await db
      .prepare(
        'INSERT INTO chats (id, user_id, title, created_at, updated_at, project_id) VALUES (?,?,?,?,?,?)',
      )
      .bind('legacy_chat_1', 'alice', 'Old decisions', now, now, project.id)
      .run();
    await db
      .prepare(
        'INSERT INTO chat_messages (id, chat_id, user_id, role, content, created_at) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        'legacy_msg_1',
        'legacy_chat_1',
        'alice',
        'user',
        'Switch the checkout flow to a single-page layout.',
        now,
      )
      .run();

    const found = await ask('What did we decide about checkout?', project.id);
    expect(found.body.context).toContain('single-page layout');

    const memoriesResponse = await call(
      `/api/assistant/memories?projectId=${project.id}`,
      { cookie: alice },
    );
    const memoriesBody = await memoriesResponse.json();
    const memory = memoriesBody.memories.find((entry) =>
      entry.text.includes('single-page layout'),
    );
    expect(memory).toBeTruthy();
    expect(memory.sourceChatId).toBe('legacy_chat_1');

    const edited = await call(`/api/assistant/memories/${memory.id}`, {
      method: 'PATCH',
      cookie: alice,
      body: { text: 'Checkout uses a single-page layout (confirmed).' },
    });
    expect(edited.status).toBe(200);
    expect((await edited.json()).memory.text).toContain('confirmed');

    const afterEdit = await ask('What did we decide about checkout?', project.id);
    expect(afterEdit.body.context).toContain('single-page layout (confirmed)');

    const removed = await call(`/api/assistant/memories/${memory.id}`, {
      method: 'DELETE',
      cookie: alice,
    });
    expect(removed.status).toBe(200);

    const afterDelete = await ask('What did we decide about checkout?', project.id);
    expect(afterDelete.body.context).not.toContain('single-page layout');
    expect(afterDelete.body.context).not.toContain('(confirmed)');
  });

  it('separates open tasks from recorded completions for launch questions', async () => {
    const project = await createProject(alice, 'Launch Project');
    const chat = await createChat(alice, 'Launch build', project.id);
    const now = Date.now();
    const task = (id, status, prompt, terminalAt = null) => ({
      sql: `INSERT INTO harness_tasks (task_id, user_id, session_id, status, doc, created_at, updated_at, terminal_at)
            VALUES (?,?,?,?,?,?,?,?)`,
      binds: [id, 'alice', chat.id, status, JSON.stringify({ prompt }), now, now, terminalAt],
    });
    const open = task('task_open_launch', 'running', 'Ship the checkout page');
    const done = task('task_done_launch', 'completed', 'Verified the pricing table', now);
    await db.prepare(open.sql).bind(...open.binds).run();
    await db.prepare(done.sql).bind(...done.binds).run();

    const { body } = await ask("What's left before launch?", project.id);
    expect(body.context).toContain('OPEN TASKS');
    expect(body.context).toContain('Ship the checkout page');
    expect(body.context).toContain('RECORDED COMPLETIONS');
    expect(body.context).toContain('Verified the pricing table');
    expect(body.counts.openTasks).toBeGreaterThanOrEqual(1);
    expect(body.counts.completedTasks).toBeGreaterThanOrEqual(1);
  });

  it('keeps the Assistant thread private, project-scoped and clearable', async () => {
    const project = await createProject(alice, 'Thread Project');

    const saved = await call('/api/assistant/messages', {
      method: 'POST',
      cookie: alice,
      body: {
        projectId: project.id,
        role: 'user',
        content: 'What is in this screenshot?',
        sources: [],
        attachments: [
          {
            name: 'pricing.png',
            type: 'image/png',
            size: 2048,
            thumb: 'data:image/png;base64,AAAA',
          },
        ],
      },
    });
    expect(saved.status).toBe(201);
    const savedBody = await saved.json();
    expect(savedBody.message.id).toMatch(/^as_/);

    const list = await (
      await call(`/api/assistant/messages?projectId=${project.id}`, {
        cookie: alice,
      })
    ).json();
    expect(list.messages).toHaveLength(1);
    expect(list.messages[0].content).toContain('What is in this screenshot');
    expect(list.messages[0].attachments).toEqual([
      {
        name: 'pricing.png',
        type: 'image/png',
        size: 2048,
        thumb: 'data:image/png;base64,AAAA',
      },
    ]);

    const bobList = await call(`/api/assistant/messages?projectId=${project.id}`, {
      cookie: bob,
    });
    expect(bobList.status).toBe(403);

    const cleared = await call(`/api/assistant/messages?projectId=${project.id}`, {
      method: 'DELETE',
      cookie: alice,
    });
    expect(cleared.status).toBe(200);
    const after = await (
      await call(`/api/assistant/messages?projectId=${project.id}`, {
        cookie: alice,
      })
    ).json();
    expect(after.messages).toEqual([]);
  });
});
