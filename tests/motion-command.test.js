import { describe, it, expect } from "vitest";
import { parseSlashCommand, extractCodeFromMessage } from "../src/services/ai/codeExtractor.js";
import {
  buildMotionPlan,
  buildMotionHtml,
  runMotionCommand,
} from "../src/services/ai/motionPipeline.js";

describe("@motion command", () => {
  it("parses @motion and strips the token", () => {
    expect(parseSlashCommand("@motion a coffee launch film")).toEqual({
      command: "motion",
      rest: "a coffee launch film",
    });
    expect(parseSlashCommand("@MOTION a coffee launch film").command).toBe(
      "motion",
    );
  });

  it("derives title, duration, BPM and ratio from the brief", () => {
    const plan = buildMotionPlan(
      "a 15-second monochrome launch film for a coffee brand, 120 BPM, 9:16",
    );
    expect(plan.title).toBe("COFFEE.");
    expect(plan.duration).toBe(15);
    expect(plan.bpm).toBe(120);
    expect(plan.ratio).toBe("9:16");
    expect(plan.brief).toContain("coffee");
  });

  it("uses a named product as the title", () => {
    const plan = buildMotionPlan(
      "a 20-second cinematic teaser for a fitness app called Pulse, 140 BPM",
    );
    expect(plan.title).toBe("PULSE.");
    expect(plan.ratio).toBe("16:9");
    expect(plan.duration).toBe(20);
  });

  it("builds one self-contained, exportable composition", () => {
    const plan = buildMotionPlan("a 10-second film for a watch brand");
    const html = buildMotionHtml(plan);
    expect(html).toContain("<canvas id=\"c\"");
    expect(html).toContain("Export .webm");
    expect(html).toContain("captureStream");
    expect(html).toContain("__COREZ_MOTION__");
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
  });

  it("returns the HTML in a fence the preview canvas already extracts", async () => {
    const response = await runMotionCommand(
      "a 12-second monochrome motion film for a coffee brand",
    );
    expect(response).toContain("```html");
    expect(response).toContain("Export .webm");
    const code = extractCodeFromMessage(response);
    expect(code).toBeTruthy();
    expect(code).toContain("<canvas id=\"c\"");
  });

  it("asks for a brief instead of inventing one when empty", async () => {
    const response = await runMotionCommand("");
    expect(response).toContain("@motion");
    expect(response).not.toContain("<canvas");
  });
});
