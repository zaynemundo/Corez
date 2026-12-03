// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import ChatInput from "../src/components/ChatInput.jsx";

afterEach(cleanup);

function openComposer() {
  let value = "@";
  const setter = (next) => {
    value = next;
  };
  const utils = render(
    <ChatInput
      input={value}
      setInput={setter}
      onSendMessage={() => {}}
      isStreaming={false}
    />,
  );
  const textarea = utils.container.querySelector("textarea");
  fireEvent.change(textarea, { target: { value: "@" } });
  utils.rerender(
    <ChatInput
      input={value}
      setInput={setter}
      onSendMessage={() => {}}
      isStreaming={false}
    />,
  );
  return { utils, textarea, getValue: () => value };
}

describe("@motion composer entry", () => {
  it("offers @motion in the command menu", () => {
    openComposer();
    expect(
      screen.getByText("Create a short motion film from a brief"),
    ).toBeTruthy();
  });

  it("inserts the @motion token when clicked", () => {
    const { getValue } = openComposer();
    fireEvent.click(screen.getByText("Create a short motion film from a brief"));
    expect(getValue()).toBe("@motion ");
  });
});
