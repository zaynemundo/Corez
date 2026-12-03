// Durable Activity records for background work.
//
// The chat turn is the execution lane; Activity is the product-visible record:
// requested → running → (needs_approval) → completed / failed / canceled. The
// row survives a refresh, so the dot may disappear but the work record does
// not. Every route is scoped to the verified session uid and re-checks chat and
// project ownership.

import { verifySession } from "./auth.js";
import { ASSISTANT_SCHEMA } from "./dbSchema.js";
import {
  createRateLimiter,
  jsonResponse,
  readBoundedJson,
  safeErrorDetail,
} from "./utils.js";

export const ACTIVITY_ROUTE = "/api/activity";
export const ACTIVITY_STATUSES = Object.freeze([
  "requested",
  "running",
  "needs_approval",
  "completed",
  "failed",
  "canceled",
]);
const ACTIVITY_STATUS_SET = new Set(ACTIVITY_STATUSES);
const TERMINAL_STATUSES = new Set(["completed", "failed", "canceled"]);
const ACTIVITY_KINDS = new Set(["build", "revision", "research", "other"]);
const MAX_TITLE = 160;
const MAX_DETAIL = 500;
const MAX_SUMMARY = 2_000;
const MAX_ERROR = 500;
const MAX_METADATA_BYTES = 8 * 1024;

const activityRateLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 180,
});

function activityId() {
  return `act_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

function cleanText(value, max) {
  return String(value ?? "")
    // eslint-disable-next-line no-control-regex -- stripping C0 controls is the point
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function publicActivity(row) {
  if (!row) return null;
  let metadata = null;
  if (row.metadata) {
    try {
      metadata = JSON.parse(row.metadata);
    } catch {
      metadata = null;
    }
  }
  return {
    id: row.id,
    projectId: row.project_id || null,
    chatId: row.chat_id,
    kind: row.kind,
    title: row.title,
    status: row.status,
    detail: row.detail || null,
    resultSummary: row.result_summary || null,
    error: row.error || null,
    metadata,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
    startedAt: Number(row.started_at) || 0,
    finishedAt: Number(row.finished_at) || 0,
  };
}

export async function ensureActivityTables(env) {
  if (!env?.DB) return false;
  try {
    for (const sql of ASSISTANT_SCHEMA.tables) {
      await env.DB.prepare(sql).run();
    }
    for (const sql of ASSISTANT_SCHEMA.indexes) {
      await env.DB.prepare(sql).run();
    }
    return true;
  } catch (error) {
    console.warn("ensureActivityTables failed:", safeErrorDetail(error));
    return false;
  }
}

async function ownedChat(env, userId, chatId) {
  const row = await env.DB.prepare(
    "SELECT id, title, project_id FROM chats WHERE id = ? AND user_id = ?",
  )
    .bind(chatId, userId)
    .first();
  return row || null;
}

async function ownedProject(env, userId, projectId) {
  if (!projectId) return true;
  const row = await env.DB.prepare(
    "SELECT id FROM projects WHERE id = ? AND user_id = ?",
  )
    .bind(projectId, userId)
    .first();
  return Boolean(row);
}

function metadataJson(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return undefined;
  }
  if (serialized.length > MAX_METADATA_BYTES) return undefined;
  return serialized;
}

export async function deleteActivityForChats(env, userId, chatIds) {
  if (!env?.DB || !Array.isArray(chatIds) || chatIds.length === 0) return;
  try {
    const placeholders = chatIds.map(() => "?").join(",");
    await env.DB.prepare(
      `DELETE FROM assistant_activity WHERE user_id = ? AND chat_id IN (${placeholders})`,
    )
      .bind(userId, ...chatIds)
      .run();
  } catch (error) {
    console.warn("Activity cleanup failed:", safeErrorDetail(error));
  }
}

export async function clearActivityForUser(env, userId) {
  if (!env?.DB) return;
  try {
    await env.DB.prepare("DELETE FROM assistant_activity WHERE user_id = ?")
      .bind(userId)
      .run();
  } catch (error) {
    console.warn("Activity clear failed:", safeErrorDetail(error));
  }
}

export async function handleActivity(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== ACTIVITY_ROUTE && !url.pathname.startsWith(`${ACTIVITY_ROUTE}/`)) {
    return null;
  }
  if (!env?.DB) {
    return jsonResponse(500, { error: "Activity storage is unavailable." });
  }
  const session = await verifySession(request, env).catch(() => null);
  if (!session) {
    return jsonResponse(401, { error: "Authentication required. Please log in." });
  }
  const retryAfter = activityRateLimiter(request);
  if (retryAfter !== null) {
    return jsonResponse(
      429,
      { error: "Too many Activity requests. Try again shortly." },
      { "Retry-After": String(retryAfter) },
    );
  }
  await ensureActivityTables(env);
  const userId = session.uid;

  try {
    if (url.pathname === ACTIVITY_ROUTE && request.method === "GET") {
      const status = url.searchParams.get("status");
      const chatId = url.searchParams.get("chatId");
      const limit = Math.max(
        1,
        Math.min(100, parseInt(url.searchParams.get("limit") || "50", 10) || 50),
      );
      const clauses = ["a.user_id = ?"];
      const binds = [userId];
      if (status) {
        if (!ACTIVITY_STATUS_SET.has(status)) {
          return jsonResponse(400, { error: "Invalid activity status." });
        }
        clauses.push("a.status = ?");
        binds.push(status);
      }
      if (chatId) {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(chatId)) {
          return jsonResponse(400, { error: "Invalid chat id." });
        }
        clauses.push("a.chat_id = ?");
        binds.push(chatId);
      }
      binds.push(limit);
      const rows = await env.DB.prepare(
        `SELECT a.*, c.title AS chat_title, c.id AS live_chat_id
         FROM assistant_activity a
         LEFT JOIN chats c ON c.id = a.chat_id AND c.user_id = a.user_id
         WHERE ${clauses.join(" AND ")}
         ORDER BY a.updated_at DESC
         LIMIT ?`,
      )
        .bind(...binds)
        .all();
      return jsonResponse(200, {
        activities: (rows?.results || []).map((row) => ({
          ...publicActivity(row),
          chatTitle: row.chat_title || null,
          chatExists: Boolean(row.live_chat_id),
        })),
      });
    }

    if (url.pathname === ACTIVITY_ROUTE && request.method === "POST") {
      const body = await readBoundedJson(request, 64 * 1024);
      const chatId = typeof body?.chatId === "string" ? body.chatId : "";
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(chatId)) {
        return jsonResponse(400, { error: "A valid chatId is required." });
      }
      const chat = await ownedChat(env, userId, chatId);
      if (!chat) {
        return jsonResponse(403, { error: "Chat not found or not accessible." });
      }
      const projectId = body?.projectId ? String(body.projectId) : chat.project_id;
      if (projectId && !/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) {
        return jsonResponse(400, { error: "Invalid project id." });
      }
      if (!(await ownedProject(env, userId, projectId))) {
        return jsonResponse(403, { error: "Project not found or not accessible." });
      }
      const title = cleanText(body?.title || chat.title || "Project build", MAX_TITLE);
      if (!title) {
        return jsonResponse(400, { error: "A title is required." });
      }
      const kind = ACTIVITY_KINDS.has(body?.kind) ? body.kind : "build";
      const status = body?.status === "running" ? "running" : "requested";
      const metadata = metadataJson(body?.metadata);
      if (metadata === undefined) {
        return jsonResponse(400, { error: "Invalid activity metadata." });
      }
      const now = Date.now();
      const id = activityId();
      await env.DB.prepare(
        `INSERT INTO assistant_activity
         (id, user_id, project_id, chat_id, kind, title, status, detail,
          result_summary, error, metadata, created_at, updated_at,
          started_at, finished_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
        .bind(
          id,
          userId,
          projectId || null,
          chatId,
          kind,
          title,
          status,
          null,
          null,
          null,
          metadata,
          now,
          now,
          status === "running" ? now : null,
          null,
        )
        .run();
      const row = await env.DB.prepare(
        "SELECT * FROM assistant_activity WHERE id = ? AND user_id = ?",
      )
        .bind(id, userId)
        .first();
      return jsonResponse(201, { activity: publicActivity(row) });
    }

    const match = url.pathname.match(/^\/api\/activity\/([^/]+)$/);
    if (!match) {
      return jsonResponse(404, { error: "Activity route not found." });
    }
    const id = decodeURIComponent(match[1] || "");
    if (!/^act_[A-Za-z0-9]{8,40}$/.test(id)) {
      return jsonResponse(400, { error: "Invalid activity id." });
    }
    const row = await env.DB.prepare(
      "SELECT * FROM assistant_activity WHERE id = ? AND user_id = ?",
    )
      .bind(id, userId)
      .first();
    if (!row) {
      return jsonResponse(404, { error: "Activity not found." });
    }

    if (request.method === "GET") {
      return jsonResponse(200, { activity: publicActivity(row) });
    }

    if (request.method === "PATCH") {
      const body = await readBoundedJson(request, 64 * 1024);
      const updates = {};
      if (body?.status !== undefined) {
        if (!ACTIVITY_STATUS_SET.has(body.status)) {
          return jsonResponse(400, { error: "Invalid activity status." });
        }
        updates.status = body.status;
      }
      if (body?.detail !== undefined) {
        updates.detail = cleanText(body.detail, MAX_DETAIL) || null;
      }
      if (body?.resultSummary !== undefined) {
        updates.result_summary = cleanText(body.resultSummary, MAX_SUMMARY) || null;
      }
      if (body?.error !== undefined) {
        updates.error = cleanText(body.error, MAX_ERROR) || null;
      }
      if (body?.metadata !== undefined) {
        const metadata = metadataJson(body.metadata);
        if (metadata === undefined) {
          return jsonResponse(400, { error: "Invalid activity metadata." });
        }
        updates.metadata = metadata;
      }
      if (Object.keys(updates).length === 0) {
        return jsonResponse(400, { error: "Nothing to update." });
      }
      const now = Date.now();
      const sets = [];
      const binds = [];
      for (const [column, value] of Object.entries(updates)) {
        sets.push(`${column} = ?`);
        binds.push(value);
      }
      if (updates.status === "running" && !row.started_at) {
        sets.push("started_at = ?");
        binds.push(now);
      }
      if (updates.status && TERMINAL_STATUSES.has(updates.status)) {
        sets.push("finished_at = ?");
        binds.push(now);
      }
      sets.push("updated_at = ?");
      binds.push(now, id, userId);
      await env.DB.prepare(
        `UPDATE assistant_activity SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`,
      )
        .bind(...binds)
        .run();
      const updated = await env.DB.prepare(
        "SELECT * FROM assistant_activity WHERE id = ? AND user_id = ?",
      )
        .bind(id, userId)
        .first();
      return jsonResponse(200, { activity: publicActivity(updated) });
    }

    return jsonResponse(405, { error: "Method not allowed." });
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status === 400) {
      return jsonResponse(400, { error: "Invalid Activity request." });
    }
    if (status === 403) {
      return jsonResponse(403, {
        error: error?.message || "Activity access denied.",
      });
    }
    if (
      error instanceof SyntaxError ||
      /JSON|body exceeds/i.test(String(error?.message || ""))
    ) {
      return jsonResponse(400, { error: "Invalid Activity request." });
    }
    console.error("Activity route failed:", safeErrorDetail(error));
    return jsonResponse(500, { error: "Activity request failed." });
  }
}
