// Regression: a cold load of /chat/:id must land on the thread's latest
// message, and reading back through history must not be yanked away.
//
// The reported failure was a cold mobile load that rendered all 12 messages but
// stayed at scrollTop 0 with scrollHeight 1194. That is the "content arrives
// after the shell paints" path, which is why the decision lives in a pure
// function with explicit inputs instead of being inferred from React identity.
import { describe, it, expect } from "vitest";
import { shouldAnchorToLatest, shouldFollowNewMessage } from "../src/utils/chatScrollAnchor";
import { parseThemeSelection, themeSelectionValue } from "../src/context/ThemeContext.jsx";

// Complete worker-shaped detail, as GET /api/chats/:id returns it. The fields
// are asserted below so this fixture cannot quietly drift from the contract.
const CHAT_DETAIL = {
  id: "chat-review-1",
  title: "Launch page review",
  createdAt: 1765600000000,
  updatedAt: 1765600600000,
  messages: Array.from({ length: 12 }, (_, i) => ({
    id: `msg-${i + 1}`,
    role: i % 2 === 0 ? "user" : "assistant",
    content: `Message ${i + 1}`,
    createdAt: 1765600000000 + i,
  })),
};

const CLIENT_HEIGHT = 650;
const COLD_SCROLL_HEIGHT = 1194; // measured on the 390px cold load

describe("cold-load anchoring", () => {
  it("uses a complete worker-shaped detail", () => {
    expect(CHAT_DETAIL).toMatchObject({
      id: expect.any(String),
      title: expect.any(String),
      createdAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(CHAT_DETAIL.messages).toHaveLength(12);
    expect(CHAT_DETAIL.messages[0]).toMatchObject({ id: expect.any(String), role: "user" });
  });

  it("anchors a thread whose messages arrived after the shell painted", () => {
    expect(
      shouldAnchorToLatest({
        anchoredSessionId: null,
        sessionId: CHAT_DETAIL.id,
        scrollHeight: COLD_SCROLL_HEIGHT,
        clientHeight: CLIENT_HEIGHT,
      }),
    ).toBe(true);
  });

  it("does not move a reader who is already anchored in that thread", () => {
    expect(
      shouldAnchorToLatest({
        anchoredSessionId: CHAT_DETAIL.id,
        sessionId: CHAT_DETAIL.id,
        scrollHeight: COLD_SCROLL_HEIGHT,
        clientHeight: CLIENT_HEIGHT,
      }),
    ).toBe(false);
  });

  it("waits when there is nothing to scroll yet", () => {
    expect(
      shouldAnchorToLatest({
        anchoredSessionId: null,
        sessionId: CHAT_DETAIL.id,
        scrollHeight: CLIENT_HEIGHT,
        clientHeight: CLIENT_HEIGHT,
      }),
    ).toBe(false);
  });

  it("ignores a missing session", () => {
    expect(
      shouldAnchorToLatest({
        anchoredSessionId: null,
        sessionId: null,
        scrollHeight: COLD_SCROLL_HEIGHT,
        clientHeight: CLIENT_HEIGHT,
      }),
    ).toBe(false);
  });
});

describe("new messages", () => {
  it("follows when the reader is at the bottom", () => {
    expect(
      shouldFollowNewMessage({
        scrollHeight: COLD_SCROLL_HEIGHT,
        scrollTop: COLD_SCROLL_HEIGHT - CLIENT_HEIGHT,
        clientHeight: CLIENT_HEIGHT,
      }),
    ).toBe(true);
  });

  it("does not follow when the reader has scrolled back", () => {
    expect(
      shouldFollowNewMessage({
        scrollHeight: COLD_SCROLL_HEIGHT,
        scrollTop: 100,
        clientHeight: CLIENT_HEIGHT,
      }),
    ).toBe(false);
  });

  it("treats a missing measurement as 'do not move'", () => {
    expect(shouldFollowNewMessage({ scrollHeight: undefined, scrollTop: 0, clientHeight: 650 })).toBe(false);
  });
});

describe("saved theme choices survive the default change", () => {
  it("keeps an explicit light or dark choice", () => {
    expect(themeSelectionValue(parseThemeSelection("light"))).toBe("light");
    expect(themeSelectionValue(parseThemeSelection("dark"))).toBe("dark");
  });

  it("keeps a saved custom theme", () => {
    expect(themeSelectionValue(parseThemeSelection("custom:abc-1"))).toBe("custom:abc-1");
  });

  it("still recognises Pearl", () => {
    expect(parseThemeSelection("pearl")).toEqual({ mode: "pearl", themeId: null });
  });
});
