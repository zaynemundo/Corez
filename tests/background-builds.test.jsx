// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import Sidebar from "../src/components/Sidebar.jsx";
import { I18nProvider } from "../src/i18n/index.jsx";

const hookState = vi.hoisted(() => ({
  send: vi.fn(async () => {}),
  stop: vi.fn(),
}));

vi.mock("../src/hooks/useChatTurnExecution.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useChatTurnExecution: () => ({
      handleSendMessage: hookState.send,
      handleStopMessage: hookState.stop,
    }),
  };
});

import BackgroundTurnRunner from "../src/components/BackgroundTurnRunner.jsx";

afterEach(() => {
  cleanup();
  hookState.send.mockClear();
  hookState.stop.mockClear();
});

function renderSidebar(workingSessionIds) {
  const noop = () => {};
  return render(
    <I18nProvider>
      <Sidebar
        isOpen
        sessions={[
          {
            id: "chat-1",
            title: "Landing page",
            projectId: null,
            _loaded: true,
            messages: [{ role: "user", content: "build a page" }],
          },
        ]}
        activeSessionId="chat-1"
        onSelectSession={noop}
        onNewChat={noop}
        onOpenSettings={noop}
        onDeleteSession={noop}
        onCreateProject={noop}
        onRenameProject={noop}
        onDeleteProject={noop}
        onMoveSessionToProject={noop}
        onNewChatInProject={noop}
        onTogglePinSession={noop}
        onReorderSession={noop}
        onCloseSidebar={noop}
        onOpenSidebar={noop}
        workingSessionIds={workingSessionIds}
      />
    </I18nProvider>,
  );
}

describe("background build indicators", () => {
  it("shows a working dot only on chats with a running job", () => {
    renderSidebar(new Set(["chat-1"]));
    expect(
      screen.getByLabelText("Corez is working on this chat"),
    ).toBeTruthy();
  });

  it("shows no working dot when nothing is running", () => {
    renderSidebar(new Set());
    expect(
      screen.queryByLabelText("Corez is working on this chat"),
    ).toBeNull();
  });

  it("detaches one creation turn and reports stop/done to the shell", async () => {
    const onDone = vi.fn();
    const registerStop = vi.fn();
    const job = {
      id: "bg-1",
      sessionId: "chat-1",
      session: { id: "chat-1", title: "Landing page", messages: [] },
      prompt: "Build a landing page",
      attachments: [],
    };

    render(
      <BackgroundTurnRunner
        job={job}
        sessions={[job.session]}
        setSessions={() => {}}
        toAssistantMessage={(content) => ({ role: "assistant", content })}
        onDone={onDone}
        registerStop={registerStop}
      />,
    );

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("bg-1"));
    expect(hookState.send).toHaveBeenCalledWith(job.prompt, []);
    expect(registerStop).toHaveBeenCalledWith("bg-1", expect.any(Function));
    const requestStop = registerStop.mock.calls[0][1];
    requestStop();
    expect(hookState.stop).toHaveBeenCalled();
  });
});
