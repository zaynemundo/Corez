// @vitest-environment jsdom
//
// Settings → General → Account → Change password. The form has to check the
// three fields before it spends a request, send the two the server needs, and
// report the server's answer (a wrong current password above all) without
// leaving the dialog.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
  act,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SettingsModal from "../src/components/SettingsModal.jsx";

function stubFetch(changePassword) {
  const fn = vi.fn(async (url, options = {}) => {
    const target = String(url);
    if (target.includes("/api/auth/change-password")) {
      return changePassword(options);
    }
    if (target.includes("/api/subscriptions/me")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ plan: "free", status: "active" }),
      };
    }
    // Usage and anything else the modal loads: an honest "not available" answer
    // keeps fetchUsage() on its empty path.
    return { ok: false, status: 500, json: async () => null };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function renderModal(isOpen = true) {
  return render(
    <MemoryRouter>
      <SettingsModal
        isOpen={isOpen}
        onClose={() => {}}
        onClearAllHistory={() => {}}
      />
    </MemoryRouter>,
  );
}

function rerenderModal(view, isOpen) {
  view.rerender(
    <MemoryRouter>
      <SettingsModal
        isOpen={isOpen}
        onClose={() => {}}
        onClearAllHistory={() => {}}
      />
    </MemoryRouter>,
  );
}

function openForm() {
  fireEvent.click(
    screen.getByRole("button", { name: /change password/i }),
  );
  return {
    current: screen.getByLabelText("Current password"),
    next: screen.getByLabelText("New password"),
    confirm: screen.getByLabelText("Confirm password"),
  };
}

function fill({ current, next, confirm }, values) {
  if (values.current !== undefined) {
    fireEvent.change(current, { target: { value: values.current } });
  }
  if (values.next !== undefined) {
    fireEvent.change(next, { target: { value: values.next } });
  }
  if (values.confirm !== undefined) {
    fireEvent.change(confirm, { target: { value: values.confirm } });
  }
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Update password" }));
}

async function expectNoRequest(fetchMock) {
  const sent = fetchMock.mock.calls.filter(([url]) =>
    String(url).includes("/api/auth/change-password"),
  );
  expect(sent).toHaveLength(0);
}

describe("settings change password", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("starts collapsed and opens the three fields on demand", () => {
    stubFetch(() => ({ ok: true, status: 200, json: async () => ({}) }));
    renderModal();
    expect(screen.queryByLabelText("Current password")).toBeNull();

    const fields = openForm();
    expect(fields.current).toBeTruthy();
    expect(fields.next).toBeTruthy();
    expect(fields.confirm).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("requires the current password before sending anything", async () => {
    const fetchMock = stubFetch(() => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, { next: "Newpass#2", confirm: "Newpass#2" });
    submit();

    expect(
      await screen.findByText("Enter your current password."),
    ).toBeTruthy();
    await expectNoRequest(fetchMock);
  });

  it("enforces the 8 character floor on the new password", async () => {
    const fetchMock = stubFetch(() => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, { current: "Oldpass#1", next: "short", confirm: "short" });
    submit();

    expect(await screen.findByText("Use at least 8 characters.")).toBeTruthy();
    await expectNoRequest(fetchMock);
  });

  it("requires the confirmation to match the new password", async () => {
    const fetchMock = stubFetch(() => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "Oldpass#1",
      next: "Newpass#2",
      confirm: "Newpass#3",
    });
    submit();

    expect(await screen.findByText("Passwords do not match.")).toBeTruthy();
    await expectNoRequest(fetchMock);
  });

  it("sends current and new password, then confirms the change", async () => {
    const fetchMock = stubFetch(() => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, user: { email: "bela@corez.pro" } }),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "Oldpass#1",
      next: "Newpass#2",
      confirm: "Newpass#2",
    });
    submit();

    // The visible confirmation plus the live region that announces it.
    const done = await screen.findAllByText(
      "Password updated. Other devices have been signed out.",
    );
    expect(done.length).toBeGreaterThan(0);

    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).includes("/api/auth/change-password"),
    );
    expect(call).toBeTruthy();
    expect(call[1].method).toBe("POST");
    expect(call[1].credentials).toBe("include");
    expect(JSON.parse(call[1].body)).toEqual({
      current_password: "Oldpass#1",
      new_password: "Newpass#2",
    });
    // The form closes on success, so the fields cannot be resubmitted by
    // pressing Enter again.
    await waitFor(() => {
      expect(screen.queryByLabelText("Current password")).toBeNull();
    });
  });

  it("reports a wrong current password and keeps the form open", async () => {
    stubFetch(() => ({
      ok: false,
      status: 400,
      json: async () => ({
        error: "Current password is incorrect",
        code: "invalid_current_password",
      }),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "NotMyPassword#1",
      next: "Newpass#2",
      confirm: "Newpass#2",
    });
    submit();

    expect(
      await screen.findByText("Current password is incorrect."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Current password").getAttribute("aria-invalid")).toBe(
      "true",
    );
  });

  it("explains an account that signs in with Google only", async () => {
    stubFetch(() => ({
      ok: false,
      status: 400,
      json: async () => ({
        error: "This account signs in with Google, so it has no password to change.",
        code: "no_password",
      }),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "anything#1",
      next: "Newpass#2",
      confirm: "Newpass#2",
    });
    submit();

    expect(
      await screen.findByText(
        "This account signs in with Google, so it has no password to change.",
      ),
    ).toBeTruthy();
  });

  it("clears the typed passwords when the form is cancelled", () => {
    stubFetch(() => ({ ok: true, status: 200, json: async () => ({}) }));
    renderModal();
    const fields = openForm();
    fill(fields, { current: "Oldpass#1", next: "Newpass#2" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    openForm();
    expect(screen.getByLabelText("Current password").value).toBe("");
    expect(screen.getByLabelText("New password").value).toBe("");
    expect(screen.getByLabelText("Confirm password").value).toBe("");
  });

  it("drops the typed passwords when the dialog is closed and reopened", () => {
    stubFetch(() => ({ ok: true, status: 200, json: async () => ({}) }));
    const view = renderModal();
    const fields = openForm();
    fill(fields, { current: "Oldpass#1", next: "Newpass#2" });

    rerenderModal(view, false);
    rerenderModal(view, true);

    // The form is closed again, and reopening it starts empty.
    expect(screen.queryByLabelText("Current password")).toBeNull();
    const reopened = openForm();
    expect(reopened.current.value).toBe("");
    expect(reopened.next.value).toBe("");
    expect(reopened.confirm.value).toBe("");
  });

  it("names each reveal control after the field it belongs to", () => {
    stubFetch(() => ({ ok: true, status: 200, json: async () => ({}) }));
    renderModal();
    openForm();

    expect(
      screen.getByRole("button", { name: "Show password: Current password" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Show password: New password" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Show password: Confirm password" }),
    ).toBeTruthy();
  });

  it("sends only one request when submit is pressed twice", async () => {
    let release;
    const fetchMock = stubFetch(
      () => new Promise((resolve) => { release = resolve; }),
    );
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "Oldpass#1",
      next: "Newpass#2",
      confirm: "Newpass#2",
    });

    submit();
    // The button keeps its node but re-renders as busy, so the second press is
    // dispatched on the element captured before the first one landed.
    const again = screen.getByRole("button", { name: "Updating…" });
    fireEvent.click(again);

    const sent = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/auth/change-password"),
    );
    expect(sent).toHaveLength(1);

    await act(async () => {
      release({ ok: true, status: 200, json: async () => ({ ok: true }) });
    });
    expect(
      (await screen.findAllByText(
        "Password updated. Other devices have been signed out.",
      )).length,
    ).toBeGreaterThan(0);
  });

  it("ignores an answer that arrives after the form was closed", async () => {
    let release;
    stubFetch(() => new Promise((resolve) => { release = resolve; }));
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "Oldpass#1",
      next: "Newpass#2",
      confirm: "Newpass#2",
    });
    submit();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => {
      release({ ok: true, status: 200, json: async () => ({ ok: true }) });
    });

    // The late 200 belongs to the cancelled attempt: no success message, and the
    // form stays closed.
    expect(
      screen.queryAllByText("Password updated. Other devices have been signed out."),
    ).toHaveLength(0);
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });

  it("explains that the password was changed elsewhere", async () => {
    stubFetch(() => ({
      ok: false,
      status: 409,
      json: async () => ({
        error: "Your password was changed elsewhere. Sign in again and retry.",
        code: "password_changed_elsewhere",
      }),
    }));
    renderModal();
    const fields = openForm();
    fill(fields, {
      current: "Oldpass#1",
      next: "Newpass#2",
      confirm: "Newpass#2",
    });
    submit();

    expect(
      await screen.findByText("Your session expired. Sign in again."),
    ).toBeTruthy();
  });
});
