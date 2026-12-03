// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Activity from "../src/pages/Activity.jsx";
import { I18nProvider } from "../src/i18n/index.jsx";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ACTIVITIES = [
  {
    id: "act_running1",
    chatId: "chat-1",
    projectId: "p1",
    kind: "build",
    title: "Coffee landing page",
    status: "running",
    detail: "Writing the hero section",
    resultSummary: null,
    error: null,
    metadata: { prompt: "Build a coffee landing page" },
    createdAt: 1,
    updatedAt: 2,
    startedAt: 2,
    finishedAt: 0,
    chatExists: true,
  },
  {
    id: "act_done1",
    chatId: "chat-2",
    projectId: null,
    kind: "build",
    title: "Portfolio site",
    status: "completed",
    detail: null,
    resultSummary: "Site drafted",
    error: null,
    metadata: { prompt: "Build a portfolio" },
    createdAt: 3,
    updatedAt: 4,
    startedAt: 4,
    finishedAt: 4,
    chatExists: true,
  },
];

const MEMORIES = [
  {
    id: "mem-1",
    kind: "decision",
    text: "Keep the pricing section below the FAQ",
    projectId: "p1",
    projectName: "Coffee",
    sourceChatId: "chat-1",
    sourceChatTitle: "Coffee build",
  },
];

function renderActivity(props = {}) {
  return render(
    <I18nProvider>
      <MemoryRouter>
        <Activity {...props} />
      </MemoryRouter>
    </I18nProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const target = String(url);
    if (target.startsWith("/api/activity")) {
      return json({ activities: ACTIVITIES });
    }
    if (target.startsWith("/api/assistant/memories")) {
      return json({ memories: MEMORIES, settings: { crossChatMemory: true } });
    }
    return json({ error: "unexpected" }, 404);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Activity screen", () => {
  it("shows running and completed work plus the companion pet", async () => {
    renderActivity();
    expect(
      await screen.findByRole("heading", { name: "Activity" }),
    ).toBeTruthy();
    expect(screen.getByText("Coffee landing page")).toBeTruthy();
    expect(screen.getByText("Portfolio site")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(screen.getByText("Writing the hero section")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Corez pet/ })).toBeTruthy();
  });

  it("links work and memories back to their source conversations", async () => {
    renderActivity();
    await screen.findByText("Coffee landing page");
    const workItem = screen.getByText("Coffee landing page").closest(".activity-item");
    expect(within(workItem).getByRole("button", { name: "Open chat" })).toBeTruthy();
    const memory = await screen.findByText("Keep the pricing section below the FAQ");
    const memoryItem = memory.closest(".activity-memory-item");
    expect(
      within(memoryItem).getByRole("button", { name: /Coffee build|Open source chat/ }),
    ).toBeTruthy();
  });

  it("shows the avatar preference and persists it locally", async () => {
    const user = userEvent.setup();
    renderActivity();
    await screen.findByText("Coffee landing page");
    const toggle = screen.getByRole("switch", {
      name: "Show avatars in Assistant",
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await user.click(toggle);
    await waitFor(() =>
      expect(toggle.getAttribute("aria-checked")).toBe("true"),
    );
    expect(window.localStorage.getItem("corez_assistant_avatars")).toBe("1");
  });

  it("resumes a stale running job", async () => {
    const onResume = vi.fn();
    const user = userEvent.setup();
    renderActivity({ onResumeActivity: onResume });
    await screen.findByText("Coffee landing page");
    const item = screen.getByText("Coffee landing page").closest(".activity-item");
    await user.click(within(item).getByRole("button", { name: "Resume" }));
    expect(onResume).toHaveBeenCalledWith(
      expect.objectContaining({ id: "act_running1" }),
    );
  });

  it("does not offer resume when the job is already live in this page", async () => {
    renderActivity({ runningActivityIds: new Set(["act_running1"]) });
    await screen.findByText("Coffee landing page");
    const item = screen.getByText("Coffee landing page").closest(".activity-item");
    expect(within(item).queryByRole("button", { name: "Resume" })).toBeNull();
  });
});
