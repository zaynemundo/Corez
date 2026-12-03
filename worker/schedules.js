// Scheduled reminders and the in-app notification inbox.
//
// Reminders are first-class, owner-scoped objects (not chat messages): the
// Assistant composer can create one from "/remind ...", and the same API backs
// the Reminders panel. Delivery is deliberately boring: a row is due when
// due_at <= now, the sweep creates exactly one notification for it (the partial
// unique index on schedule_id makes a repeated sweep idempotent) and flips the
// reminder to delivered.
//
// Two delivery paths share one function:
// - the 2-minute cron sweep (worker/entry.js) is the backstop for a closed app;
// - GET /api/notifications and GET /api/schedules sweep that user first, so an
//   open app sees a due reminder on its next poll instead of up to two minutes
//   after the cron tick.
import { verifySession } from "./auth.js";
import { ASSISTANT_SCHEMA } from "./dbSchema.js";
import {
  createRateLimiter,
  jsonResponse,
  readBoundedJson,
  safeErrorDetail,
} from "./utils.js";

export const SCHEDULES_ROUTE = "/api/schedules";
export const NOTIFICATIONS_ROUTE = "/api/notifications";

const SCHEDULE_STATUSES = new Set([
  "pending",
  "delivered",
  "completed",
  "canceled",
]);
const EDITABLE_STATUSES = new Set(["pending", "completed", "canceled"]);
const MAX_TITLE_CHARS = 160;
const MAX_NOTE_CHARS = 500;
const MAX_AHEAD_MS = 730 * 86_400_000;
const MAX_LISTED = 100;
const MAX_PENDING_PER_USER = 200;
const NOTIFICATION_RETENTION_MS = 90 * 86_400_000;

const scheduleRateLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 120,
});

const schedulesSchemaReady = new WeakMap();

export async function ensureSchedulesSchema(env) {
  if (!env?.DB) return false;
  const cached = schedulesSchemaReady.get(env.DB);
  if (cached) return cached;
  const ready = (async () => {
    for (const sql of ASSISTANT_SCHEMA.tables) {
      await env.DB.prepare(sql).run();
    }
    for (const sql of ASSISTANT_SCHEMA.indexes) {
      await env.DB.prepare(sql).run();
    }
    return true;
  })().catch((error) => {
    schedulesSchemaReady.delete(env.DB);
    console.warn("ensureSchedulesSchema failed:", safeErrorDetail(error));
    return false;
  });
  schedulesSchemaReady.set(env.DB, ready);
  return ready;
}

function scheduleId() {
  return `sch_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

function notificationId() {
  return `ntf_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

function cleanText(value, max) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex -- stripping C0 controls is the point
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Accepts epoch milliseconds, an ISO string from the client, or a numeric
 * string. Returns an error code instead of throwing so routes can keep their
 * messages honest ("in the future") rather than leaking Date internals.
 */
export function parseDueAt(value, now = Date.now()) {
  let ms = NaN;
  if (typeof value === "number") {
    ms = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{10,13}$/.test(trimmed)) ms = Number(trimmed);
    else ms = Date.parse(trimmed);
  }
  if (!Number.isFinite(ms) || ms <= 0) return { error: "invalid" };
  if (ms < now - 60_000) return { error: "past" };
  if (ms > now + MAX_AHEAD_MS) return { error: "far" };
  return { dueAt: Math.round(ms) };
}

function publicSchedule(row) {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id || null,
    chatId: row.chat_id || null,
    title: row.title,
    note: row.note || null,
    dueAt: Number(row.due_at) || 0,
    status: row.status || "pending",
    source: row.source || "manual",
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
    deliveredAt: Number(row.delivered_at) || 0,
    completedAt: Number(row.completed_at) || 0,
  };
}

function publicNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind || "schedule_due",
    title: row.title,
    body: row.body || null,
    link: row.link || null,
    scheduleId: row.schedule_id || null,
    readAt: Number(row.read_at) || 0,
    createdAt: Number(row.created_at) || 0,
  };
}

function notificationLink(projectId) {
  return projectId
    ? `/assistant?project=${encodeURIComponent(projectId)}`
    : "/assistant";
}

/**
 * Create the notification for every due reminder, for one owner or for every
 * owner (cron). Safe to run repeatedly: INSERT OR IGNORE plus the conditional
 * status update mean a reminder is delivered exactly once.
 */
export async function deliverDueSchedules(
  env,
  now = Date.now(),
  { userId = null, limit = 100 } = {},
) {
  if (!env?.DB) return { delivered: 0 };
  if (!(await ensureSchedulesSchema(env))) return { delivered: 0 };
  let rows;
  try {
    const result = userId
      ? await env.DB.prepare(
          `SELECT id, user_id, project_id, title, note, due_at
           FROM assistant_schedules
           WHERE user_id = ? AND status = 'pending' AND due_at <= ?
           ORDER BY due_at ASC
           LIMIT ?`,
        )
          .bind(userId, now, limit)
          .all()
      : await env.DB.prepare(
          `SELECT id, user_id, project_id, title, note, due_at
           FROM assistant_schedules
           WHERE status = 'pending' AND due_at <= ?
           ORDER BY due_at ASC
           LIMIT ?`,
        )
          .bind(now, limit)
          .all();
    rows = result?.results || [];
  } catch (error) {
    console.warn("Due reminder lookup failed:", safeErrorDetail(error));
    return { delivered: 0 };
  }

  let delivered = 0;
  for (const row of rows) {
    try {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO assistant_notifications
         (id, user_id, kind, title, body, link, schedule_id, read_at, created_at)
         VALUES (?, ?, 'schedule_due', ?, ?, ?, ?, NULL, ?)`,
      )
        .bind(
          notificationId(),
          row.user_id,
          cleanText(row.title, MAX_TITLE_CHARS) || "Reminder",
          cleanText(row.note, MAX_NOTE_CHARS) || null,
          notificationLink(row.project_id),
          row.id,
          now,
        )
        .run();
      await env.DB.prepare(
        `UPDATE assistant_schedules
         SET status = 'delivered', delivered_at = ?, updated_at = ?
         WHERE id = ? AND status = 'pending'`,
      )
        .bind(now, now, row.id)
        .run();
      delivered += 1;
    } catch (error) {
      // One bad row must not stop the rest of the sweep; it stays pending and
      // the next tick retries it.
      console.warn("Reminder delivery failed:", safeErrorDetail(error));
    }
  }
  return { delivered };
}

/** Read notifications older than the retention window are removed. */
export async function pruneAssistantNotifications(env, now = Date.now()) {
  if (!env?.DB) return { pruned: 0 };
  try {
    const result = await env.DB.prepare(
      "DELETE FROM assistant_notifications WHERE created_at < ? AND read_at IS NOT NULL",
    )
      .bind(now - NOTIFICATION_RETENTION_MS)
      .run();
    return { pruned: Number(result?.meta?.changes) || 0 };
  } catch {
    return { pruned: 0 };
  }
}

/** Pending reminders for the Assistant retrieval context. */
export async function listUpcomingReminders(
  env,
  userId,
  { limit = 20, now = Date.now() } = {},
) {
  if (!env?.DB) return [];
  try {
    const result = await env.DB.prepare(
      `SELECT id, project_id, title, due_at, source
       FROM assistant_schedules
       WHERE user_id = ? AND status = 'pending' AND due_at >= ?
       ORDER BY due_at ASC
       LIMIT ?`,
    )
      .bind(userId, now - 86_400_000, limit)
      .all();
    return (result?.results || []).map((row) => ({
      id: row.id,
      projectId: row.project_id || null,
      title: row.title,
      dueAt: Number(row.due_at) || 0,
      source: row.source || "manual",
    }));
  } catch {
    return [];
  }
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

async function ownedChat(env, userId, chatId) {
  if (!chatId) return null;
  return env.DB.prepare(
    "SELECT id, project_id FROM chats WHERE id = ? AND user_id = ?",
  )
    .bind(chatId, userId)
    .first();
}

async function pendingCount(env, userId) {
  try {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM assistant_schedules WHERE user_id = ? AND status = 'pending'",
    )
      .bind(userId)
      .first();
    return Number(row?.n) || 0;
  } catch {
    return 0;
  }
}

async function unreadCount(env, userId) {
  try {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM assistant_notifications WHERE user_id = ? AND read_at IS NULL",
    )
      .bind(userId)
      .first();
    return Number(row?.n) || 0;
  } catch {
    return 0;
  }
}

function parseId(value, prefix) {
  const pattern = new RegExp(`^${prefix}_[A-Za-z0-9]{8,40}$`);
  return pattern.test(String(value || ""));
}

async function readBody(request, maxBytes) {
  return readBoundedJson(request, maxBytes);
}

/**
 * Single authenticated entry point for /api/schedules and /api/notifications.
 * The caller forwards these prefixes before the generic auth gate so a missing
 * session is a true 401.
 */
export async function handleSchedules(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const isSchedules = path === SCHEDULES_ROUTE || path.startsWith(`${SCHEDULES_ROUTE}/`);
  const isNotifications =
    path === NOTIFICATIONS_ROUTE || path.startsWith(`${NOTIFICATIONS_ROUTE}/`);
  if (!isSchedules && !isNotifications) return null;
  if (!env?.DB) {
    return jsonResponse(500, { error: "Reminder storage is unavailable." });
  }
  const session = await verifySession(request, env).catch(() => null);
  if (!session) {
    return jsonResponse(401, { error: "Authentication required. Please log in." });
  }
  const retryAfter = scheduleRateLimiter(request);
  if (retryAfter !== null) {
    return jsonResponse(
      429,
      { error: "Too many reminder requests. Try again shortly." },
      { "Retry-After": String(retryAfter) },
    );
  }
  if (!(await ensureSchedulesSchema(env))) {
    return jsonResponse(500, { error: "Reminder storage is unavailable." });
  }
  const userId = session.uid;
  const method = request.method;
  const now = Date.now();

  try {
    // ---------------------------------------------------------------- reminders
    if (path === SCHEDULES_ROUTE && method === "GET") {
      const status = String(url.searchParams.get("status") || "pending").toLowerCase();
      if (status !== "all" && !SCHEDULE_STATUSES.has(status)) {
        return jsonResponse(400, { error: "Invalid reminder status." });
      }
      await deliverDueSchedules(env, now, { userId });
      const limit = Math.max(
        1,
        Math.min(
          MAX_LISTED,
          Number.parseInt(url.searchParams.get("limit") || "50", 10) || 50,
        ),
      );
      const clauses = ["user_id = ?"];
      const binds = [userId];
      if (status !== "all") {
        clauses.push("status = ?");
        binds.push(status);
      }
      binds.push(limit);
      const order =
        status === "pending"
          ? "due_at ASC, created_at ASC"
          : "updated_at DESC";
      const result = await env.DB.prepare(
        `SELECT * FROM assistant_schedules
         WHERE ${clauses.join(" AND ")}
         ORDER BY ${order}
         LIMIT ?`,
      )
        .bind(...binds)
        .all();
      return jsonResponse(200, {
        schedules: (result?.results || []).map(publicSchedule),
        counts: { pending: await pendingCount(env, userId) },
      });
    }

    if (path === SCHEDULES_ROUTE && method === "POST") {
      const body = await readBody(request, 64 * 1024);
      const title = cleanText(body?.title, MAX_TITLE_CHARS);
      if (!title) {
        return jsonResponse(400, { error: "A reminder title is required." });
      }
      const due = parseDueAt(body?.dueAt, now);
      if (due.error === "past") {
        return jsonResponse(400, { error: "Choose a time in the future." });
      }
      if (due.error) {
        return jsonResponse(400, { error: "A valid reminder time is required." });
      }
      const projectId = body?.projectId ? String(body.projectId) : null;
      if (projectId && !/^[A-Za-z0-9_-]{3,64}$/.test(projectId)) {
        return jsonResponse(400, { error: "Invalid project id." });
      }
      if (projectId && !(await ownedProject(env, userId, projectId))) {
        return jsonResponse(403, {
          error: "Project not found or not accessible.",
        });
      }
      let chatId = body?.chatId ? String(body.chatId) : null;
      let chat = null;
      if (chatId) {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(chatId)) {
          return jsonResponse(400, { error: "Invalid chat id." });
        }
        chat = await ownedChat(env, userId, chatId);
        if (!chat) {
          return jsonResponse(403, { error: "Chat not found or not accessible." });
        }
      }
      if (await pendingCount(env, userId) >= MAX_PENDING_PER_USER) {
        return jsonResponse(429, {
          error: "You have too many pending reminders. Complete or cancel one first.",
        });
      }
      const id = scheduleId();
      const note = cleanText(body?.note, MAX_NOTE_CHARS) || null;
      await env.DB.prepare(
        `INSERT INTO assistant_schedules
         (id, user_id, project_id, chat_id, title, note, due_at, status, source,
          created_at, updated_at, delivered_at, completed_at)
         VALUES (?,?,?,?,?,?,?,'pending',?,?,?,NULL,NULL)`,
      )
        .bind(
          id,
          userId,
          projectId || chat?.project_id || null,
          chatId,
          title,
          note,
          due.dueAt,
          body?.source === "assistant" ? "assistant" : "manual",
          now,
          now,
        )
        .run();
      const row = await env.DB.prepare(
        "SELECT * FROM assistant_schedules WHERE id = ? AND user_id = ?",
      )
        .bind(id, userId)
        .first();
      return jsonResponse(201, { schedule: publicSchedule(row) });
    }

    const scheduleMatch = path.match(/^\/api\/schedules\/([^/]+)$/);
    if (scheduleMatch) {
      const id = decodeURIComponent(scheduleMatch[1] || "");
      if (!parseId(id, "sch")) {
        return jsonResponse(400, { error: "Invalid reminder id." });
      }
      const existing = await env.DB.prepare(
        "SELECT * FROM assistant_schedules WHERE id = ? AND user_id = ?",
      )
        .bind(id, userId)
        .first();
      if (!existing) {
        return jsonResponse(404, { error: "Reminder not found." });
      }
      if (method === "PATCH") {
        const body = await readBody(request, 64 * 1024);
        const updates = {};
        if (body?.title !== undefined) {
          const title = cleanText(body.title, MAX_TITLE_CHARS);
          if (!title) {
            return jsonResponse(400, { error: "A reminder title is required." });
          }
          updates.title = title;
        }
        if (body?.note !== undefined) {
          updates.note = cleanText(body.note, MAX_NOTE_CHARS) || null;
        }
        let reopen = false;
        if (body?.dueAt !== undefined) {
          const due = parseDueAt(body.dueAt, now);
          if (due.error === "past") {
            return jsonResponse(400, { error: "Choose a time in the future." });
          }
          if (due.error) {
            return jsonResponse(400, {
              error: "A valid reminder time is required.",
            });
          }
          updates.due_at = due.dueAt;
          reopen = true;
        }
        if (body?.status !== undefined) {
          if (!EDITABLE_STATUSES.has(body.status)) {
            return jsonResponse(400, { error: "Invalid reminder status." });
          }
          updates.status = body.status;
        }
        if (Object.keys(updates).length === 0) {
          return jsonResponse(400, { error: "Nothing to update." });
        }
        if (reopen || updates.status === "pending") {
          updates.status = "pending";
          updates.delivered_at = null;
          updates.completed_at = null;
        } else if (updates.status === "completed") {
          updates.completed_at = now;
        } else if (updates.status === "canceled") {
          updates.completed_at = now;
        }
        const sets = [];
        const binds = [];
        for (const [column, value] of Object.entries(updates)) {
          sets.push(`${column} = ?`);
          binds.push(value);
        }
        sets.push("updated_at = ?");
        binds.push(now, id, userId);
        await env.DB.prepare(
          `UPDATE assistant_schedules SET ${sets.join(", ")}
           WHERE id = ? AND user_id = ?`,
        )
          .bind(...binds)
          .run();
        const updated = await env.DB.prepare(
          "SELECT * FROM assistant_schedules WHERE id = ? AND user_id = ?",
        )
          .bind(id, userId)
          .first();
        return jsonResponse(200, { schedule: publicSchedule(updated) });
      }
      if (method === "DELETE") {
        await env.DB.prepare(
          "DELETE FROM assistant_schedules WHERE id = ? AND user_id = ?",
        )
          .bind(id, userId)
          .run();
        return jsonResponse(200, { success: true, id });
      }
      return jsonResponse(405, { error: "Method not allowed." });
    }

    // ------------------------------------------------------------ notifications
    if (path === NOTIFICATIONS_ROUTE && method === "GET") {
      // Opportunistic delivery: the owner polling the bell is exactly the
      // moment a due reminder should exist, even between cron ticks.
      await deliverDueSchedules(env, now, { userId });
      const limit = Math.max(
        1,
        Math.min(
          MAX_LISTED,
          Number.parseInt(url.searchParams.get("limit") || "50", 10) || 50,
        ),
      );
      const result = await env.DB.prepare(
        `SELECT * FROM assistant_notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
      )
        .bind(userId, limit)
        .all();
      return jsonResponse(200, {
        notifications: (result?.results || []).map(publicNotification),
        unreadCount: await unreadCount(env, userId),
      });
    }

    if (path === "/api/notifications/read" && method === "POST") {
      const body = await readBody(request, 64 * 1024);
      let updated = 0;
      if (body?.all === true) {
        const result = await env.DB.prepare(
          "UPDATE assistant_notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL",
        )
          .bind(now, userId)
          .run();
        updated = Number(result?.meta?.changes) || 0;
      } else {
        const ids = Array.isArray(body?.ids)
          ? body.ids.filter((id) => parseId(id, "ntf")).slice(0, MAX_LISTED)
          : [];
        if (ids.length === 0) {
          return jsonResponse(400, { error: "Notification ids are required." });
        }
        const placeholders = ids.map(() => "?").join(",");
        const result = await env.DB.prepare(
          `UPDATE assistant_notifications SET read_at = ?
           WHERE user_id = ? AND read_at IS NULL AND id IN (${placeholders})`,
        )
          .bind(now, userId, ...ids)
          .run();
        updated = Number(result?.meta?.changes) || 0;
      }
      return jsonResponse(200, {
        updated,
        unreadCount: await unreadCount(env, userId),
      });
    }

    if (path === NOTIFICATIONS_ROUTE && method === "DELETE") {
      const clearAll = url.searchParams.get("all") === "1";
      const result = clearAll
        ? await env.DB.prepare(
            "DELETE FROM assistant_notifications WHERE user_id = ?",
          )
            .bind(userId)
            .run()
        : await env.DB.prepare(
            "DELETE FROM assistant_notifications WHERE user_id = ? AND read_at IS NOT NULL",
          )
            .bind(userId)
            .run();
      return jsonResponse(200, {
        success: true,
        deleted: Number(result?.meta?.changes) || 0,
      });
    }

    return jsonResponse(404, { error: "Reminder route not found." });
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      /JSON|body exceeds/i.test(String(error?.message || ""))
    ) {
      return jsonResponse(400, { error: "Invalid reminder request." });
    }
    console.error("Reminder route failed:", safeErrorDetail(error));
    return jsonResponse(500, { error: "Reminder request failed." });
  }
}
