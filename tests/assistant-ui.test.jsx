// @vitest-environment jsdom
//
// The Assistant screen: a plain, app-only conversation over the account's
// projects, chats and learned memories.
//
// These tests pin the client contract (context lookup first, then the model,
// then both turns persisted) and the Memory dialog's mutations. The model call
// is mocked; the HTTP calls are routed through a small stateful fake so the
// exact request bodies and verbs can be asserted.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Assistant from "../src/pages/Assistant.jsx";
import { I18nProvider } from "../src/i18n/index.jsx";

vi.mock("../src/services/aiService.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    generateAIResponse: vi.fn(),
  };
});

import { generateAIResponse } from "../src/services/aiService.js";

const PROJECTS = [
  { id: "p1", name: "Marketing", updatedAt: "2026-12-01T10:00:00.000Z" },
  { id: "p2", name: "Travel", updatedAt: "2026-11-20T10:00:00.000Z" },
];

const SOURCES = [
  {
    chatId: "chat-1",
    chatTitle: "Design chat",
    messageId: "msg-1",
    text: "We decided to ship on Friday.",
    kind: "chat",
    createdAt: "2026-12-02T10:00:00.000Z",
  },
];

const MEMORIES = [
  {
    id: "mem-1",
    kind: "preference",
    text: "Prefers dark mode",
    projectId: "p1",
    projectName: "Marketing",
    sourceChatId: "chat-1",
    sourceChatTitle: "Design chat",
    sourceMessageId: "msg-1",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "mem-2",
    kind: "fact",
    text: "Works in Dubai",
    projectId: "p2",
    projectName: "Travel",
    sourceChatId: "chat-2",
    sourceChatTitle: "Trip planning",
    sourceMessageId: "msg-2",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
  },
];

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A stateful fake of the Assistant API. Mutations update the fake's data (as
 * the real backend would), so a re-fetch after Save/Delete shows the new copy.
 */
function mockAssistantApi({ initialMemories = MEMORIES } = {}) {
  const api = {
    crossChatMemory: true,
    memories: initialMemories.map((memory) => ({ ...memory })),
    calls: {
      state: 0,
      messages: [],
      context: [],
      posted: [],
      memories: 0,
      settings: [],
      memoryPatches: [],
      deletes: [],
    },
  };

  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url, init = {}) => {
      const target = String(url);
      const method = (init.method || "GET").toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (target.startsWith("/api/assistant/state") && method === "GET") {
        api.calls.state += 1;
        return json({
          settings: { crossChatMemory: api.crossChatMemory },
          projects: PROJECTS,
          activeProjectId: "p1",
        });
      }

      if (target.startsWith("/api/assistant/messages") && method === "GET") {
        api.calls.messages.push(target);
        return json({ messages: [] });
      }

      if (target === "/api/assistant/context" && method === "POST") {
        api.calls.context.push(body);
        return json({
          context: "Assistant context",
          sources: SOURCES,
          memoryEnabled: true,
          activeProjectId: "p1",
          counts: { memories: 2, messages: 3, tasks: 0 },
        });
      }

      if (target === "/api/assistant/messages" && method === "POST") {
        api.calls.posted.push(body);
        return json({
          message: {
            id: `saved-${api.calls.posted.length}`,
            ...body,
            createdAt: "2026-12-03T10:00:00.000Z",
          },
        });
      }

      if (
        (target.startsWith("/api/assistant/memories?") ||
          target === "/api/assistant/memories") &&
        method === "GET"
      ) {
        api.calls.memories += 1;
        return json({
          memories: api.memories,
          settings: { crossChatMemory: api.crossChatMemory },
        });
      }

      if (target === "/api/assistant/settings" && method === "PATCH") {
        api.calls.settings.push(body);
        api.crossChatMemory = body.crossChatMemory !== false;
        return json({ settings: { crossChatMemory: api.crossChatMemory } });
      }

      const memoryMatch = target.match(
        /^\/api\/assistant\/memories\/([^/?]+)$/,
      );
      if (memoryMatch && method === "PATCH") {
        const id = decodeURIComponent(memoryMatch[1]);
        api.calls.memoryPatches.push({ id, body });
        const memory = api.memories.find((entry) => entry.id === id);
        if (memory) Object.assign(memory, body);
        return json({ memory });
      }
      if (memoryMatch && method === "DELETE") {
        const id = decodeURIComponent(memoryMatch[1]);
        api.calls.deletes.push(id);
        api.memories = api.memories.filter((entry) => entry.id !== id);
        return json({ success: true });
      }

      return json({ error: `unexpected ${method} ${target}` }, 404);
    });

  return { api, fetchMock };
}

function renderAssistant(initialEntry = "/assistant") {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Assistant />
      </MemoryRouter>
    </I18nProvider>,
  );
}

async function openAssistantShell() {
  await screen.findByRole("heading", { name: "Ask anything" });
}

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    /* ignore */
  }
  generateAIResponse.mockReset();
  generateAIResponse.mockImplementation(async (_prompt, _history, _signal, onDelta) => {
    onDelta?.("The team decided ");
    onDelta?.("to ship on Friday.");
    return "The team decided to ship on Friday.";
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the Assistant screen", () => {
  it("renders a normal chat screen with three examples and no project or memory chrome", async () => {
    const { api } = mockAssistantApi();
    renderAssistant();

    await openAssistantShell();
    expect(
      within(screen.getByRole("list", { name: "Example prompts" })).getAllByRole(
        "button",
      ),
    ).toHaveLength(3);
    expect(screen.queryByLabelText("Project")).toBeNull();
    expect(screen.queryByRole("button", { name: "Memory" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Zayne", level: 1 }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Assistant" })).toBeNull();
    expect(screen.queryByText("Ask across your projects, chats and saved memories")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.calls.messages).toEqual(["/api/assistant/messages?projectId=p1"]);
  });

  it("still honours a project deep link without showing a selector", async () => {
    const { api } = mockAssistantApi();
    renderAssistant("/assistant?project=p2");

    await screen.findByRole("heading", { name: "Ask anything" });
    await waitFor(() =>
      expect(api.calls.messages).toEqual(["/api/assistant/messages?projectId=p2"]),
    );
    expect(screen.queryByLabelText("Project")).toBeNull();
  });

  it("reads context, streams the answer and persists both turns without a sources block", async () => {
    const { api, fetchMock } = mockAssistantApi();
    const user = userEvent.setup();
    renderAssistant();
    await openAssistantShell();

    await user.type(
      screen.getByRole("textbox", { name: "Message Zayne" }),
      "What did we decide?",
    );
    await user.click(screen.getByRole("button", { name: "Send Message" }));

    expect(
      await screen.findByText("The team decided to ship on Friday."),
    ).toBeTruthy();
    // The answer no longer renders a source card/list; retrieval still keeps
    // the source ids internally for the persisted turn.
    expect(
      screen.queryByRole("link", { name: "Open conversation Design chat" }),
    ).toBeNull();
    expect(document.querySelector(".assistant-sources")).toBeNull();

    const contextCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url) === "/api/assistant/context" &&
        (init?.method || "GET").toUpperCase() === "POST",
    );
    expect(contextCall).toBeTruthy();
    expect(contextCall[1].credentials).toBe("same-origin");
    expect(JSON.parse(contextCall[1].body)).toEqual({
      query: "What did we decide?",
      projectId: "p1",
    });

    expect(generateAIResponse).toHaveBeenCalledTimes(1);
    const [prompt, history, , , , , , , options] =
      generateAIResponse.mock.calls[0];
    expect(prompt).toBe("What did we decide?");
    expect(history).toEqual([
      { role: "user", content: "What did we decide?" },
    ]);
    expect(options).toEqual({
      assistantContext: "Assistant context",
      rawPrompt: "What did we decide?",
    });

    // The user turn is saved before the assistant turn, and the answer keeps
    // the sources the context lookup returned.
    expect(api.calls.posted.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(api.calls.posted[1].sources).toEqual(SOURCES);
    expect(api.calls.state).toBe(1);
  });

  it("sends an attached file with the turn and shows it in the chat", async () => {
    const { api } = mockAssistantApi();
    const user = userEvent.setup();
    const { container } = renderAssistant();
    await openAssistantShell();

    const file = new File(["pricing notes"], "pricing.txt", {
      type: "text/plain",
    });
    await user.upload(container.querySelector('input[type="file"]'), file);
    expect(await screen.findByText("pricing.txt")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 80));

    await user.type(
      screen.getByRole("textbox", { name: "Message Zayne" }),
      "Summarize this file",
    );
    await user.click(screen.getByRole("button", { name: "Send Message" }));

    await waitFor(() => expect(api.calls.posted).toHaveLength(2));
    expect(api.calls.posted[0].content).toBe("Summarize this file");
    expect(api.calls.posted[0].attachments?.[0]?.name).toBe("pricing.txt");
    expect(api.calls.posted[0].attachments?.[0]?.content).toContain(
      "pricing notes",
    );

    // The attachment also travels with the user message sent to the model.
    const [, history] = generateAIResponse.mock.calls[0];
    expect(history.at(-1).attachments?.[0]?.name).toBe("pricing.txt");
    expect(
      screen.getAllByText("The team decided to ship on Friday.").length,
    ).toBeGreaterThan(0);
  });

  it("shows the pet and user avatars only when the preference is on", async () => {
    window.localStorage.setItem("corez_assistant_avatars", "1");
    mockAssistantApi();
    const user = userEvent.setup();
    renderAssistant();
    await openAssistantShell();

    await user.type(
      screen.getByRole("textbox", { name: "Message Zayne" }),
      "What did we decide?",
    );
    await user.click(screen.getByRole("button", { name: "Send Message" }));
    await screen.findByText("The team decided to ship on Friday.");

    expect(document.querySelector(".assistant-avatar.user")).toBeTruthy();
    expect(document.querySelector(".assistant-avatar .corez-pet")).toBeTruthy();
  });

  it("keeps avatars off by default", async () => {
    mockAssistantApi();
    renderAssistant();
    await openAssistantShell();
    expect(document.querySelector(".assistant-avatar")).toBeNull();
  });

  it.each([
    [401, "Please sign in again to continue."],
    [403, "Please sign in again to continue."],
    [500, "This service is unavailable right now. Try again."],
  ])("shows a friendly inline error for a %i response", async (status, message) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json({ error: "server says no" }, status),
    );
    renderAssistant();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(message);
    // The screen stays mounted, offers a retry, and the composer remains usable.
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Message Zayne" }),
    ).toBeTruthy();
  });
});
