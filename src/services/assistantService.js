// Client for the Assistant API.
//
// The Assistant is an app-only surface: it reads the account's projects,
// chats and learned memories and never touches the publish/export path. Every
// call is same-origin and relies on the session cookie; a non-2xx response is
// raised as an AssistantApiError carrying the HTTP status so the screen can
// show an honest inline message for 401/403/5xx instead of crashing.
import { generateAIResponse } from "./aiService.js";
import { formatBytes } from "../utils/fileAttachmentUtils.js";

const API_BASE = "/api/assistant";

function buildAttachmentPrompt(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return "";
  const sections = attachments.map((attachment) => {
    const meta = `- ${attachment.name} (${attachment.type || "unknown type"}, ${formatBytes(attachment.size)})`;
    if (typeof attachment.content === "string" && attachment.content.trim()) {
      return `${meta}\n  --- file content ---\n${attachment.content}\n  --- end of file ---`;
    }
    return meta;
  });
  return `\n\n[Attached files]\n${sections.join("\n")}\n`;
}

function displayAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).map(
    ({ id, name, type, size, thumb, assetUrl, assetKey, content }) => ({
      ...(id ? { id } : {}),
      name,
      type,
      size,
      ...(thumb ? { thumb } : {}),
      ...(assetUrl ? { assetUrl } : {}),
      ...(assetKey ? { assetKey } : {}),
      ...(content ? { content } : {}),
    }),
  );
}

function apiAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).map(
    ({ name, type, size, thumb, content, assetUrl, assetKey }) => ({
      name,
      type,
      size,
      thumb,
      content,
      assetUrl,
      assetKey,
    }),
  );
}

export class AssistantApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "AssistantApiError";
    this.status = status;
    this.data = data;
  }
}

function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

async function request(path, { method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  const init = { method, credentials: "same-origin", headers, signal };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${path}`, init);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AssistantApiError(
      (data && typeof data.error === "string" && data.error) ||
        `Assistant request failed (${response.status})`,
      response.status,
      data,
    );
  }
  return data || {};
}

/** GET /api/assistant/state — settings, projects and the active project. */
export function fetchAssistantState({ projectId = null, signal } = {}) {
  return request(`/state${queryString({ projectId })}`, { signal });
}

/** GET /api/assistant/messages — the saved thread for one project (or all). */
export function fetchAssistantMessages(projectId = null, { signal } = {}) {
  return request(`/messages${queryString({ projectId })}`, { signal });
}

/** POST /api/assistant/messages — persist one user or assistant turn. */
export function postAssistantMessage(message, { signal } = {}) {
  return request("/messages", { method: "POST", body: message, signal });
}

/** DELETE /api/assistant/messages — clear the thread for a project (or all). */
export function clearAssistantMessages(projectId = null, { signal } = {}) {
  return request(`/messages${queryString({ projectId })}`, {
    method: "DELETE",
    signal,
  });
}

/** POST /api/assistant/context — memory/context lookup for one question. */
export function fetchAssistantContext({ query, projectId = null, signal } = {}) {
  return request("/context", {
    method: "POST",
    body: { query, projectId },
    signal,
  });
}

/** GET /api/assistant/memories — learned memories plus the memory setting. */
export function fetchAssistantMemories(projectId = null, { signal } = {}) {
  return request(`/memories${queryString({ projectId })}`, { signal });
}

/** PATCH /api/assistant/memories/:id — edit the text (or kind) of a memory. */
export function updateAssistantMemory(id, patch, { signal } = {}) {
  return request(`/memories/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
    signal,
  });
}

/** DELETE /api/assistant/memories/:id — forget one memory. */
export function deleteAssistantMemory(id, { signal } = {}) {
  return request(`/memories/${encodeURIComponent(id)}`, {
    method: "DELETE",
    signal,
  });
}

/** PATCH /api/assistant/settings — the cross-chat memory switch. */
export function updateAssistantSettings(settings, { signal } = {}) {
  return request("/settings", { method: "PATCH", body: settings, signal });
}

/**
 * A composer-style abort handle. The screen keeps one ref for the in-flight
 * answer; stopping the turn aborts the context lookup, the streamed generation
 * and the persistence calls together.
 */
export function createAssistantAbortController() {
  const controller = new AbortController();
  return {
    controller,
    signal: controller.signal,
    abort: () => controller.abort(),
  };
}

/**
 * The model history is a plain, display-independent projection of the saved
 * thread: roles and content only, trimmed to the last `limit` turns so a long
 * conversation never crowds out the current question.
 */
export function buildAssistantHistory(messages, limit = 20) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter(
      (message) =>
        message &&
        (message.role === "user" || message.role === "assistant") &&
        (typeof message.content === "string" || Array.isArray(message.attachments)),
    )
    .slice(-limit)
    .map((message) => ({
      role: message.role,
      content: typeof message.content === "string" ? message.content : "",
      ...(Array.isArray(message.attachments) && message.attachments.length
        ? { attachments: apiAttachments(message.attachments) }
        : {}),
    }));
}

function answerText(response) {
  if (typeof response === "string") return response;
  if (response && typeof response.content === "string") return response.content;
  return "";
}

/**
 * One Assistant turn, in the order the backend contract defines:
 *   1. ask the server for context (and the sources that support it);
 *   2. call the model with that context;
 *   3. persist the user turn, then the finished assistant turn with sources.
 *
 * The final answer is returned only after both messages are saved, so the
 * screen can swap its optimistic bubble for the server copy. Aborting the
 * signal rejects the in-flight fetch/generation; nothing is persisted.
 */
export async function askAssistant({
  query,
  projectId = null,
  messages = [],
  attachments = [],
  signal = null,
  onDelta = null,
} = {}) {
  const typed = String(query || "").trim();
  const files = Array.isArray(attachments) ? attachments : [];
  if (!typed && files.length === 0) {
    throw new Error("An assistant prompt is required.");
  }
  // An image-only turn still needs a textual instruction for the model; the
  // attachment metadata and pixels travel alongside this prompt.
  const prompt = typed || "Describe the attached image(s).";
  const apiPrompt = `${prompt}${buildAttachmentPrompt(files)}`.trim();
  const apiFiles = apiAttachments(files);
  const displayFiles = displayAttachments(files);

  const contextResult = await fetchAssistantContext({
    query: prompt,
    projectId,
    signal,
  });
  const assistantContext =
    contextResult && typeof contextResult.context === "string"
      ? contextResult.context
      : "";

  const modelHistory = buildAssistantHistory(messages);
  modelHistory.push({
    role: "user",
    content: apiPrompt,
    ...(apiFiles.length ? { attachments: apiFiles } : {}),
  });

  const response = await generateAIResponse(
    apiPrompt,
    modelHistory,
    signal,
    onDelta,
    null,
    null,
    {},
    null,
    {
      assistantContext,
      rawPrompt: prompt,
      ...(files.length ? { attachments: files } : {}),
    },
  );
  const answer = answerText(response);
  const sources = Array.isArray(contextResult?.sources)
    ? contextResult.sources
    : [];

  const userResult = await postAssistantMessage(
    {
      projectId,
      role: "user",
      content: prompt,
      ...(displayFiles.length ? { attachments: displayFiles } : {}),
    },
    { signal },
  );
  const assistantResult = await postAssistantMessage(
    { projectId, role: "assistant", content: answer, sources },
    { signal },
  );

  return {
    answer,
    context: assistantContext,
    sources,
    attachments: displayFiles,
    memoryEnabled: contextResult?.memoryEnabled === true,
    activeProjectId:
      contextResult?.activeProjectId !== undefined
        ? contextResult.activeProjectId
        : projectId,
    counts: contextResult?.counts || { memories: 0, messages: 0, tasks: 0 },
    userMessage: userResult?.message || null,
    assistantMessage: assistantResult?.message || null,
  };
}
