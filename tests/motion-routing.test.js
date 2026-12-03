import { describe, it, expect, vi } from "vitest";
import { generateAIResponse } from "../src/services/aiService.js";

describe("@motion routing", () => {
  it("answers @motion without calling the network", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => Promise.reject(new Error("network disabled")));
    try {
      const response = await generateAIResponse(
        "@motion a 10-second monochrome film for a coffee brand",
        [],
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(response).toContain("Draft ready");
      expect(response).toContain("```html");
      expect(response).toContain("<canvas id=\"c\"");
      expect(response).toContain("Export .webm");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("keeps @motion out of the website path", async () => {
    const response = await generateAIResponse(
      "@motion a 9:16 teaser for a watch brand",
      [],
    );
    expect(response).toContain("9:16 portrait");
    expect(response).not.toContain("@website");
  });
});
