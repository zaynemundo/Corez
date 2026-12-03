// @vitest-environment jsdom
//
// The notification bell: unread badge, panel contents, mark-all-read and
// cancelling an upcoming reminder. The provider's HTTP calls are faked so the
// exact verbs and bodies can be asserted.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import {
  NotificationsBell,
  NotificationsProvider,
} from "../src/components/NotificationsBell.jsx";
import { I18nProvider } from "../src/i18n/index.jsx";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi() {
  const calls = { read: [], schedulesDeleted: [] };
  const dueAt = Date.now() + 3_600_000;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
    const target = String(url);
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;

    if (target.startsWith("/api/notifications?") && method === "GET") {
      return json({
        notifications: [
          {
            id: "ntf_1",
            kind: "schedule_due",
            title: "Check pricing",
            body: "The launch page moved",
            link: "/assistant",
            scheduleId: "sch_1",
            readAt: 0,
            createdAt: Date.now(),
          },
        ],
        unreadCount: 1,
      });
    }
    if (target === "/api/notifications/read" && method === "POST") {
      calls.read.push(body);
      return json({ updated: 1, unreadCount: 0 });
    }
    if (target.startsWith("/api/schedules?") && method === "GET") {
      return json({
        schedules: [
          {
            id: "sch_1",
            title: "Re-check the pricing page",
            dueAt,
            status: "pending",
          },
        ],
        counts: { pending: 1 },
      });
    }
    if (target === "/api/schedules/sch_1" && method === "DELETE") {
      calls.schedulesDeleted.push("sch_1");
      return json({ success: true, id: "sch_1" });
    }
    return json({ error: `unexpected ${method} ${target}` }, 404);
  });
  return calls;
}

function renderBell() {
  return render(
    <I18nProvider>
      <MemoryRouter>
        <NotificationsProvider>
          <NotificationsBell />
        </NotificationsProvider>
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
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("notification bell", () => {
  it("shows the unread badge and opens the inbox", async () => {
    mockApi();
    const user = userEvent.setup();
    renderBell();

    const bell = await screen.findByRole("button", {
      name: "Open notifications (1 unread)",
    });
    await user.click(bell);

    expect(
      await screen.findByRole("dialog", { name: "Notifications" }),
    ).toBeTruthy();
    expect(screen.getByText("Check pricing")).toBeTruthy();
    expect(screen.getByText("The launch page moved")).toBeTruthy();
    expect(screen.getByText("Re-check the pricing page")).toBeTruthy();
    expect(screen.getByText("Upcoming reminders")).toBeTruthy();
  });

  it("marks every notification read and clears the badge", async () => {
    const calls = mockApi();
    const user = userEvent.setup();
    renderBell();

    await user.click(
      await screen.findByRole("button", {
        name: "Open notifications (1 unread)",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Mark all read" }));

    await waitFor(() => expect(calls.read).toEqual([{ all: true }]));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Open notifications (1 unread)" }),
      ).toBeNull(),
    );
  });

  it("cancels an upcoming reminder from the panel", async () => {
    const calls = mockApi();
    const user = userEvent.setup();
    renderBell();

    await user.click(
      await screen.findByRole("button", {
        name: "Open notifications (1 unread)",
      }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Cancel reminder: Re-check the pricing page",
      }),
    );

    await waitFor(() => expect(calls.schedulesDeleted).toEqual(["sch_1"]));
    await waitFor(() =>
      expect(screen.queryByText("Re-check the pricing page")).toBeNull(),
    );
  });
});
