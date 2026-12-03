// Public Worker entrypoint. Every /api/ai request runs INLINE through the
// direct/harness path (baseWorker); multi-agent swarm routing has been
// removed. Swarmed responses were plain JSON, which a streamed client
// parsed as SSE with zero `data:` lines and reported as 'Hosted AI returned
// no streamed content.' — an honest-looking failure from a healthy service.
// Inline generation always answers with SSE (or an honest error event), so
// the client never misreads a valid response.

import baseWorker from "./index.js";
import {
  readBoundedJson,
  createTaskStateStore,
  createRateLimiter,
} from "./utils.js";
import { TASK_STATUS_STORE_PREFIX } from "./providerChain.js";
import { handleTaskApi } from "./taskApi.js";
import {
  buildHarness,
  runTaskQueueBatch,
  sweepPendingTaskDispatches,
} from "./taskRunner.js";
import {
  handleAuth,
  isProductionRequest,
  verifySession,
} from "./auth.js";
import { handleChats, refreshConversationTitles } from "./chats.js";
import { handleChatShares } from "./chatShares.js";
import { handleBrowse } from "./browse.js";
import { handleAssistant } from "./assistant.js";
import {
  deliverDueSchedules,
  handleSchedules,
  pruneAssistantNotifications,
} from "./schedules.js";
import { handleActivity } from "./activity.js";
import { handleReportPdf } from "./reportPdf.js";
import { handleRuntimeCheck } from "./runtimeCheck.js";
import { handleProjects } from "./projects.js";
import { handleN8nWebhook } from "./n8nBridge.js";
import { handleZiina } from "./ziina.js";
import { handleSubscriptions } from "./subscriptions.js";
import { handleAnalytics } from "./analytics.js";
import { pruneSiteAnalytics } from "./siteAnalytics.js";
import { handleThemes, pruneThemeProposals } from "./themeRoutes.js";
import { handleAdmin } from "./adminRoutes.js";
export { GameRoom } from "./gameRoom.js";

// Per-client AI request rate bound: paid provider tokens are spent on every
// /api/ai POST, so a single client must not be able to run up the bill.
const aiRateLimiter = createRateLimiter({ windowMs: 60_000, limit: 20 });
const DIRECT_AI_ORIGINS = new Set([
  "https://corez.pro",
  "https://chat.corez.pro",
  "https://web.corez.pro",
]);

export function isApprovedDirectAiOrigin(origin) {
  if (!origin) return false;
  if (DIRECT_AI_ORIGINS.has(origin)) return true;
  // Localhost development origins (any port)
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  // Cloudflare Pages deployments (*.pages.dev)
  if (/^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(origin)) return true;
  // GitHub Codespaces (*.app.github.dev)
  if (/^https:\/\/[a-z0-9-]+\.app\.github\.dev$/i.test(origin)) return true;
  return false;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Production http->https upgrade, gated on the client Host header:
    // wrangler dev rewrites request.url to the first route host (corez.pro)
    // even when the browser connected to localhost:8787, so gating on
    // url.hostname alone would loop every dev request through a self 301.
    const clientHost = String(
      request.headers.get("Host") || url.host || "",
    ).toLowerCase();
    const isLocalClient =
      clientHost.includes("localhost") ||
      clientHost.includes("127.0.0.1") ||
      clientHost.includes("::1") ||
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1";
    const normalizedClientHost = clientHost.replace(/:\d+$/, "");
    const isDirectAiHost =
      normalizedClientHost === "chat.zayne-mayo.workers.dev" ||
      url.hostname === "chat.zayne-mayo.workers.dev";
    const requestOrigin = request.headers.get("Origin") || "";
    if (isDirectAiHost && url.pathname !== "/api/ai") {
      return new Response(JSON.stringify({ error: "Route not found." }), {
        status: 404,
        headers: {
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const directAiOrigin =
      isDirectAiHost && url.pathname === "/api/ai"
        ? isApprovedDirectAiOrigin(requestOrigin)
          ? requestOrigin
          : null
        : null;
    if (isDirectAiHost && url.pathname === "/api/ai" && !directAiOrigin) {
      return new Response(
        JSON.stringify({
          error: "Direct AI access requires an approved CoreZ origin.",
        }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json",
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }
    if (request.method === "OPTIONS") {
      // Credentialed cross-origin AI calls (corez.pro -> workers.dev with
      // credentials:include) require a specific echoed origin PLUS
      // Allow-Credentials on the preflight — a wildcard origin with
      // credentials is rejected by browsers and the fetch never fires.
      const preflightOrigin =
        requestOrigin && isApprovedDirectAiOrigin(requestOrigin)
          ? requestOrigin
          : "*";
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": preflightOrigin,
          ...(preflightOrigin !== "*"
            ? { "Access-Control-Allow-Credentials": "true" }
            : {}),
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400",
        },
      });
    }
    const withDirectAiCors = (response) => {
      if (!directAiOrigin) return response;
      const headers = new Headers(response.headers);
      headers.set("Access-Control-Allow-Origin", directAiOrigin);
      headers.set("Access-Control-Allow-Credentials", "true");
      headers.set("Vary", "Origin");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    };
    if (url.protocol === "http:" && !isLocalClient) {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    // Auth routes - always handle before rate limiting
    if (url.pathname.startsWith("/api/auth/")) {
      const authRes = await handleAuth(request, env);
      if (authRes) return authRes;
    }
    const store = createTaskStateStore(env);
    const jsonHeaders = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": directAiOrigin || "*",
      // The direct-AI origin is a specific echoed origin (never "*"), so
      // credentialed error responses (401/429) stay readable cross-origin.
      ...(directAiOrigin
        ? { "Access-Control-Allow-Credentials": "true" }
        : {}),
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    };

    // n8n webhook bridge — webhook-only, no API key
    if (url.pathname === "/api/n8n/webhook") {
      const n8nRes = await handleN8nWebhook(request, env);
      if (n8nRes) return withDirectAiCors(n8nRes);
    }

    // First-party, consent-gated analytics counters. Public and cookie-free:
    // visitors answer the consent banner before they are signed in, so this
    // route must never require a session and must never read one.
    if (url.pathname === "/api/analytics/collect") {
      const analyticsRes = await handleAnalytics(request, env);
      if (analyticsRes) return withDirectAiCors(analyticsRes);
    }

    // Ziina payment gateway — create & fetch payment intents
    // POST /api/ziina/payment_intent  (+ aliases)  |  GET /api/ziina/payment_intent/{id}
    if (
      url.pathname.startsWith("/api/ziina/") ||
      url.pathname.startsWith("/api/payments/ziina/")
    ) {
      const ziinaRes = await handleZiina(request, env);
      if (ziinaRes) return withDirectAiCors(ziinaRes);
    }

    // Subscriptions — monthly recurring (Free / Standard 15.00 AED / Premium 25.00 AED)
    if (url.pathname.startsWith("/api/subscriptions")) {
      const subRes = await handleSubscriptions(request, env);
      if (subRes) return withDirectAiCors(subRes);
    }

    // Chat share routes own their auth: the owner routes require a session, the
    // public snapshot/assets are token-scoped and cookie-free.
    const shareRes = await handleChatShares(request, env);
    if (shareRes) return withDirectAiCors(shareRes);

    // Chat routes — handle before generic auth gate so they can use verifySession directly
    if (
      url.pathname === "/api/chats" ||
      url.pathname.startsWith("/api/chats/")
    ) {
      const chatsRes = await handleChats(request, env);
      if (chatsRes) return withDirectAiCors(chatsRes);
    }

    // URL -> Markdown through Browser Run Quick Actions. The handler owns its
    // session check and per-client rate limit.
    if (url.pathname === "/api/browse") {
      const browseRes = await handleBrowse(request, env);
      if (browseRes) return withDirectAiCors(browseRes);
    }

    // Corez Assistant — authenticated memory retrieval and management. The
    // handler owns session verification and per-request project permission
    // checks, and must see every /api/assistant request before the generic
    // gate so a missing session is a true 401 rather than a fallback identity.
    if (url.pathname.startsWith("/api/assistant")) {
      const assistantRes = await handleAssistant(request, env);
      if (assistantRes) return withDirectAiCors(assistantRes);
    }

    // Scheduled reminders and the notification inbox. Same ownership model as
    // the Assistant: the handler verifies the session itself and re-checks
    // project/chat ownership on every write.
    if (
      url.pathname === "/api/schedules" ||
      url.pathname.startsWith("/api/schedules/") ||
      url.pathname === "/api/notifications" ||
      url.pathname.startsWith("/api/notifications/")
    ) {
      const reminderRes = await handleSchedules(request, env);
      if (reminderRes) return withDirectAiCors(reminderRes);
    }

    // Durable background-work records (Activity). Authenticated and owner-
    // scoped; the handler re-checks chat/project access on every call.
    if (url.pathname === "/api/activity" || url.pathname.startsWith("/api/activity/")) {
      const activityRes = await handleActivity(request, env);
      if (activityRes) return withDirectAiCors(activityRes);
    }

    if (url.pathname === "/api/runtime-check") {
      const runtimeRes = await handleRuntimeCheck(request, env);
      if (runtimeRes) return withDirectAiCors(runtimeRes);
    }

    // Research report PDFs. The handler owns its own (anonymous-capable) rate
    // limit: published reports must be downloadable by anonymous readers, and
    // the endpoint accepts only validated structured report data.
    if (url.pathname === "/api/pdf/report") {
      const pdfRes = await handleReportPdf(request, env);
      if (pdfRes) return withDirectAiCors(pdfRes);
    }

    // Project folders — same pre-gate placement as chats: the handler
    // authorises with verifySession itself so a missing AUTH_SECRET follows the
    // chats path rather than the generic gate.
    if (
      url.pathname === "/api/projects" ||
      url.pathname.startsWith("/api/projects/")
    ) {
      const projectsRes = await handleProjects(request, env);
      if (projectsRes) return withDirectAiCors(projectsRes);
    }

    // User-designed themes (see worker/themeRoutes.js). Same pre-gate placement
    // as chats/projects: the handler authorises with its own session check so a
    // missing AUTH_SECRET follows the chats failure shape.
    if (
      url.pathname === "/api/themes" ||
      url.pathname.startsWith("/api/themes/")
    ) {
      const themesRes = await handleThemes(request, env);
      if (themesRes) return withDirectAiCors(themesRes);
    }

    // Operator console (see worker/adminRoutes.js). It authorises itself so an
    // admin key can work without a browser session; /api/admin/storage-migrate
    // is left to the normal gate below.
    if (url.pathname === "/api/admin" || url.pathname.startsWith("/api/admin/")) {
      const adminRes = await handleAdmin(request, env);
      if (adminRes) return withDirectAiCors(adminRes);
    }

    // Auth gate - protect AI and app APIs. Published creations (/api/publish
    // output at /<slug> and their referenced assets at /api/assets/<key>) must
    // stay OPEN to anonymous visitors so share links render for everyone. The
    // publish handler enforces auth for POST /api/publish, and handleR2Assets
    // enforces ownership + publish-reference for asset GETs. All other
    // /api/assets writes stay auth-gated.
    //
    // Fail closed in production: a deployment whose AUTH_SECRET is missing
    // must refuse protected routes instead of treating bearer-less requests
    // as the dev identity. Local development hosts keep the dev convenience
    // (see isProductionRequest in auth.js).
    const authPaths = [
      "/api/ai",
      "/api/image",
      "/api/apps",
      "/api/memory",
      "/api/projects",
      "/api/themes",
      "/api/publish",
      "/api/assets",
      "/api/chats",
      "/api/browse",
      "/api/runtime-check",
      "/api/tasks",
      "/api/task",
      "/api/context",
      "/api/transcribe",
      "/api/usage",
      "/api/admin",
      // Payment-intent creation/reads use the server's Ziina key: only the
      // signed-in account that is checking out may call them. (There is no
      // public webhook route here; settlement is reconciled server-side.)
      "/api/ziina",
      "/api/payments/ziina",
    ];
    const baseAuthPath =
      authPaths.some(
        (p) => url.pathname === p || url.pathname.startsWith(p + "/"),
      ) || url.pathname.startsWith("/api/game/");
    const isPublicAssetGet =
      url.pathname.startsWith("/api/assets/") && request.method === "GET";
    // Published creations are public: /<slug> and its sub-pages. The API
    // collection itself is not — listing and unpublishing are owner-only, so
    // /api/publish goes through the auth gate like every other API route.
    const isPublicPublishGet =
      request.method === "GET" &&
      !url.pathname.startsWith("/api/") &&
      !url.pathname.startsWith("/dist/") &&
      !url.pathname.startsWith("/assets/");
    const isPublicRoute = isPublicAssetGet || isPublicPublishGet;
    const needsAuth = baseAuthPath && !isPublicRoute;
    if (needsAuth) {
      const sess = await verifySession(request, env);
      if (!sess) {
        if (!env.AUTH_SECRET && isProductionRequest(request, env)) {
          // A production deployment that lost its secret must fail loudly:
          // 503 is retryable and unmistakably a configuration fault, while
          // 401 would read as "please log in" to a user who cannot.
          console.error(
            "AUTH_SECRET is not configured: refusing an authenticated route on a production host.",
          );
          return new Response(
            JSON.stringify({
              error:
                "Authentication is not configured on this deployment. Contact the operator.",
              code: "auth_not_configured",
              retryable: true,
            }),
            {
              status: 503,
              headers: { ...jsonHeaders, "Retry-After": "60" },
            },
          );
        }
        if (env.AUTH_SECRET) {
          return new Response(
            JSON.stringify({ error: "Authentication required. Please log in." }),
            { status: 401, headers: jsonHeaders },
          );
        }
      }
    }
    // SPA gate - redirect unauthenticated browser navigations to login (client also gates, this is defense)
    // Every /api/ai call spends paid provider tokens: bound the per-client
    // rate (20/min per IP) so one client cannot burn the deployment budget.
    if (url.pathname === "/api/ai" && request.method === "POST") {
      const retryAfter = aiRateLimiter(request);
      if (retryAfter !== null) {
        return new Response(
          JSON.stringify({ error: "Too many AI requests. Try again shortly." }),
          {
            status: 429,
            headers: { ...jsonHeaders, "Retry-After": String(retryAfter) },
          },
        );
      }
    }

    // Unified harness task API (task lifecycle + SSE events) and context
    // records through the real entrypoint — same harness layer as the CLI.
    if (
      url.pathname.startsWith("/api/tasks") ||
      url.pathname.startsWith("/api/context/records")
    ) {
      const taskResponse = await handleTaskApi(request, env, ctx);
      if (taskResponse) return taskResponse;
    }

    // Retry-schedule status: GET /api/task/<taskId> tells a client when a
    // retry-scheduled AI generation becomes eligible again, so it can wait
    // precisely (instead of blind fixed sleeps) and never treats the deferred
    // 200 as a failure. The record is mirrored from providerChain under
    // task-status/<taskId> when the schedule is persisted and removed when the
    // task completes or fails permanently — a missing record means the task is
    // no longer deferred (resend to fetch the result, or it never existed).
    if (url.pathname.startsWith("/api/task/")) {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ error: "Method not allowed." }), {
          status: 405,
          headers: jsonHeaders,
        });
      }
      let taskId;
      try {
        taskId = decodeURIComponent(url.pathname.slice("/api/task/".length));
      } catch {
        return new Response(JSON.stringify({ error: "Invalid task id." }), {
          status: 400,
          headers: jsonHeaders,
        });
      }
      if (!taskId || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(taskId)) {
        return new Response(JSON.stringify({ error: "Invalid task id." }), {
          status: 400,
          headers: jsonHeaders,
        });
      }
      const record = await store.load(`${TASK_STATUS_STORE_PREFIX}${taskId}`);
      if (!record || record.status !== "retry-scheduled") {
        return new Response(
          JSON.stringify({ taskId, status: "not-scheduled" }),
          { status: 200, headers: jsonHeaders },
        );
      }
      const retryAfterSeconds = Math.max(
        0,
        Math.ceil((Number(record.nextEligibleAt) - Date.now()) / 1000),
      );
      return new Response(
        JSON.stringify({
          taskId,
          status: "retry-scheduled",
          provider: record.provider || null,
          providerLabel: record.providerLabel || null,
          attempt: Number(record.attempt) || 0,
          nextEligibleAt: Number(record.nextEligibleAt) || 0,
          retryAfterSeconds,
          lastError: record.lastError || null,
        }),
        { status: 200, headers: jsonHeaders },
      );
    }

    // The /api/ai handler serves the direct route (baseWorker); the provider
    // fallback chain decides which configured provider actually answers.
    // Without ANY provider key it fails honestly. Every request runs inline:
    // creation requests take the harness, everything else the direct path.
    if (url.pathname === "/api/ai" && request.method === "POST") {
      const baseRequest = request.clone();
      let body;
      try {
        body = await readBoundedJson(request);
      } catch {
        return withDirectAiCors(await baseWorker.fetch(baseRequest, env, ctx));
      }

      // Creation harness requests take the direct route: the harness runs
      // its own multi-phase loop.
      if (body?.harness === true) {
        return withDirectAiCors(await baseWorker.fetch(baseRequest, env, ctx));
      }

      return withDirectAiCors(await baseWorker.fetch(baseRequest, env, ctx));
    }

    return withDirectAiCors(await baseWorker.fetch(request, env, ctx));
  },

  // Durable task execution consumer. Each message carries a task id produced
  // by POST /api/tasks (or /resume); the consumer runs it to a terminal state
  // and uses queue redelivery as the durable retry/backoff mechanism. This
  // handler is what makes execution independent of the browser connection:
  // once the 202 is returned, the task runs inside the Queue consumer, not
  // inside the (soon to be torn down) HTTP invocation.
  //
  // The third parameter stays in the signature for runtime compatibility; the
  // sweep runs inside this invocation, so it needs no waitUntil bridge.
  async queue(batch, env, _ctx = null) {
    // Any queue traffic is also a signal that the broker is reachable: flush
    // deferred dispatches from the D1 outbox before running this batch.
    try {
      await sweepPendingTaskDispatches(env, buildHarness(env));
    } catch {
      // Recovery is retried by the next sweep; never block the batch on it.
    }
    const results = await runTaskQueueBatch(batch, env);
    return results;
  },

  // Cron recovery for the dispatch outbox. When the queue is unreachable,
  // POST /api/tasks persists a dispatch record and returns `deferred`; this
  // handler re-sends every due record so deferred work runs even if no other
  // traffic arrives. Queue batches also sweep, so this is the second line of
  // defence rather than the only one.
  async scheduled(controller, env, ctx) {
    const scheduledAt = Number(controller?.scheduledTime) || Date.now();
    const task = (async () => {
      try {
        const result = await sweepPendingTaskDispatches(env, buildHarness(env));
        if (result.sent || result.failed) {
          console.log(
            `task dispatch sweep: sent=${result.sent} failed=${result.failed} skipped=${result.skipped}`,
          );
        }
      } catch {
        // A failed sweep leaves the records pending for the next trigger.
      }
      try {
        const refreshed = await refreshConversationTitles(env, scheduledAt);
        if (refreshed) {
          console.log(`conversation titles refreshed: ${refreshed}`);
        }
      } catch {
        // The next trigger retries; a title refresh must never block the sweep.
      }
      // Scheduled reminders fire even when no client is polling. The same
      // sweep also runs opportunistically when an owner loads the inbox, so an
      // open app is never waiting on the cron tick.
      try {
        const due = await deliverDueSchedules(env, scheduledAt);
        if (due.delivered) {
          console.log(`reminder sweep: delivered=${due.delivered}`);
        }
      } catch {
        // A failed sweep leaves the reminders pending for the next trigger.
      }
      // Visitor fingerprints must not outlive their retention window even if
      // no owner opens a dashboard. The cron runs every two minutes, so the
      // cleanup is limited to the quiet 03:00 UTC hour.
      if (new Date(scheduledAt).getUTCHours() === 3) {
        try {
          await pruneSiteAnalytics(env, scheduledAt);
        } catch {
          // The next trigger retries; a failed prune never blocks the sweep.
        }
        try {
          // Expired theme proposals keep their preview images until this runs,
          // so storage is bounded even when the user never picks an option.
          await pruneThemeProposals(env, scheduledAt);
        } catch {
          // The next trigger retries; a failed prune never blocks the sweep.
        }
        try {
          // Read notifications age out after 90 days; unread ones stay until
          // the owner has seen them.
          await pruneAssistantNotifications(env, scheduledAt);
        } catch {
          // The next trigger retries; a failed prune never blocks the sweep.
        }
      }
    })();
    // Keep the invocation alive for the sweep; the promise is also returned so
    // a test harness or manual trigger can await it.
    if (typeof ctx?.waitUntil === "function") ctx.waitUntil(task);
    return task;
  },
};
