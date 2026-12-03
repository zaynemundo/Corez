import { describe, it, expect } from "vitest";
import { isCreationPrompt } from "../src/hooks/useChatTurnExecution.js";

describe("background build detection", () => {
  it.each([
    "Build a landing page for a coffee brand",
    "Create a snake game",
    "@website a portfolio site",
    "@game a platformer",
    "@motion a 15 second launch film",
    "make me a dashboard with charts",
  ])("treats %s as a background creation", (prompt) => {
    expect(isCreationPrompt(prompt)).toBe(true);
  });

  it.each([
    "What did we decide about the pricing section?",
    "Fix this typo: teh",
    "Update the hero copy to be shorter",
    "@theme a dark indigo theme",
    "Explain how React hooks work",
  ])("keeps %s in the foreground path", (prompt) => {
    expect(isCreationPrompt(prompt)).toBe(false);
  });
});
