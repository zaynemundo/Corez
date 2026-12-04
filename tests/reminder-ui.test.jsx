// @vitest-environment jsdom
//
// Scheduling a reminder from the Assistant composer. The model must not be
// called at all: the turn is deterministic, creates a real /api/schedules row
// and stores both chat turns.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Assistant from "../src/pages/Assistant.jsx";
import { I18nProvider } from "../src/i18n/index.jsx";

vi.mock("../src/services/aiService.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, generateAIResponse: vi.fn() };
});

import { generateAIResponse } from "../src/services/aiService.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi() {
  const calls = { schedules: [], posted: [] };
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url, init = {}) => {
      const target = String(url);
      const method = (init.method || "GET").toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (target.startsWith("/api/assistant/state")) {
        return json({
          settings: { crossChatMemory: true },
          projects: [],
          activeProjectId: null,
        });
      }
      if (target.startsWith("/api/assistant/messages") && method === "GET") {
        return json({ messages: [] });
      }
      if (target === "/api/assistant/messages" && method === "POST") {
        calls.posted.push(body);
        return json({
          message: {
            id: `saved-${calls.posted.length}`,
            ...body,
            createdAt: new Date().toISOString(),
          },
        });
      }
      if (target === "/api/assistant/context" && method === "POST") {
        return json({
          context: "Assistant context",
          sources: [],
          memoryEnabled: true,
          activeProjectId: null,
          counts: {},
        });
      }
      if (target === "/api/schedules" && method === "POST") {
        calls.schedules.push(body);
        return json(
          {
            schedule: {
              id: "sch_created",
              projectId: body.projectId,
              title: body.title,
              note: null,
              dueAt: Date.parse(body.dueAt),
              status: "pending",
              source: body.source,
            },
          },
          201,
        );
      }
      return json({ error: `unexpected ${method} ${target}` }, 404);
    });
  return { calls, fetchMock };
}

function renderAssistant() {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={["/assistant"]}>
        <Assistant />
      </MemoryRouter>
    </I18nProvider>,
  );
}

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    /* ignore */
  }
  generateAIResponse.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Assistant reminders", () => {
  it("schedules a /remind message without calling the model", async () => {
    const { calls } = mockApi();
    const user = userEvent.setup();
    renderAssistant();
    await screen.findByRole("heading", { name: "Ask anything" });

    await user.type(
      screen.getByRole("textbox", { name: "Message Zayne" }),
      "/remind tomorrow at 9am to check the pricing page",
    );
    await user.click(screen.getByRole("button", { name: "Send Message" }));

    const confirmation = await screen.findByText(/Reminder set for/);
    expect(confirmation.textContent).toContain("check the pricing page");

    expect(calls.schedules).toHaveLength(1);
    expect(calls.schedules[0].title).toBe("check the pricing page");
    expect(calls.schedules[0].source).toBe("assistant");
    const due = new Date(calls.schedules[0].dueAt);
    expect(due.getTime()).toBeGreaterThan(Date.now());

    expect(generateAIResponse).not.toHaveBeenCalled();
    expect(calls.posted.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
  });

  it("asks for a time instead of guessing one", async () => {
    const { calls } = mockApi();
    const user = userEvent.setup();
    renderAssistant();
    await screen.findByRole("heading", { name: "Ask anything" });

    await user.type(
      screen.getByRole("textbox", { name: "Message Zayne" }),
      "remind me to check the pricing page",
    );
    await user.click(screen.getByRole("button", { name: "Send Message" }));

    expect(await screen.findByText(/Tell me when/)).toBeTruthy();
    expect(calls.schedules).toEqual([]);
    expect(generateAIResponse).not.toHaveBeenCalled();
    expect(calls.posted).toHaveLength(2);
  });

  it("keeps ordinary questions on the model path", async () => {
    const { calls } = mockApi();
    const user = userEvent.setup();
    generateAIResponse.mockImplementation(
      async (_prompt, _history, _signal, onDelta) => {
        onDelta?.("Ship on Friday.");
        return "Ship on Friday.";
      },
    );
    renderAssistant();
    await screen.findByRole("heading", { name: "Ask anything" });

    await user.type(
      screen.getByRole("textbox", { name: "Message Zayne" }),
      "What did we decide?",
    );
    await user.click(screen.getByRole("button", { name: "Send Message" }));

    await waitFor(() => expect(generateAIResponse).toHaveBeenCalledTimes(1));
    expect(calls.schedules).toEqual([]);
  });
});
