import { describe, it, expect } from "vitest";
import {
  parseSlashCommand,
  extractCodeFromMessage,
} from "../src/services/ai/codeExtractor.js";
import {
  buildMotionPlan,
  buildMotionHtml,
  runMotionCommand,
} from "../src/services/ai/motionPipeline.js";

const COFFEE_BRIEF =
  "a 15-second monochrome launch film for a coffee brand, 120 BPM, 9:16";
const PULSE_BRIEF =
  "a 20-second cinematic teaser for a fitness app called Pulse, 140 BPM";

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
    const plan = buildMotionPlan(COFFEE_BRIEF);
    expect(plan.title).toBe("COFFEE.");
    expect(plan.displayTitle).toBe("Coffee");
    expect(plan.subject).toBe("coffee");
    expect(plan.category).toBe("coffee");
    expect(plan.duration).toBe(15);
    expect(plan.bpm).toBe(120);
    expect(plan.ratio).toBe("9:16");
    expect(plan.brief).toContain("coffee");
    expect(plan.world.id).toBe("noir");
  });

  it("uses a named product as the title", () => {
    const plan = buildMotionPlan(PULSE_BRIEF);
    expect(plan.title).toBe("PULSE.");
    expect(plan.brand).toBe("Pulse");
    expect(plan.subject).toBe("fitness");
    expect(plan.ratio).toBe("16:9");
    expect(plan.duration).toBe(20);
    expect(plan.world.id).toBe("noir");
  });

  it("directs different briefs into genuinely different art worlds", () => {
    const briefs = [
      "a 12-second film for my bakery",
      "a 10-second film for my dog",
      "a film about climate change",
      "a launch film for a new app",
      "a 10-second brutalist film for a music festival",
      "a 12-second retro print film for a design studio",
      "a 15-second futuristic chrome film for an electric car",
    ];
    const worlds = briefs.map((brief) => buildMotionPlan(brief).world.id);
    expect(new Set(["noir", ...worlds]).size).toBe(8);
    expect(worlds).toEqual([
      "editorial",
      "kinetic",
      "organic",
      "grid",
      "brutal",
      "riso",
      "chrome",
    ]);
  });

  it("writes subject-specific copy instead of Corez slogans", () => {
    const coffee = buildMotionPlan(COFFEE_BRIEF);
    expect(coffee.tagline).toBe("Coffee, poured slow.");
    expect(coffee.statement).toBe("Roast. Ritual. Repeat.");
    expect(coffee.keywords).toEqual(["RITUAL", "ROAST", "WARMTH"]);
    expect(coffee.closing).toBe(coffee.tagline);
    expect(coffee.credit).toBe("");

    const dog = buildMotionPlan("a 10-second film for my dog");
    expect(dog.tagline).toContain("love");
    expect(dog.keywords).toEqual(["PLAY", "JOY", "LOYALTY"]);

    const climate = buildMotionPlan("a film about climate change");
    expect(climate.tagline).toBe("A different weather.");
    expect(climate.keywords).toEqual(["EARTH", "AIR", "FUTURE"]);

    for (const plan of [coffee, dog, climate]) {
      expect(plan.keywords.join(" ")).not.toMatch(/\b(TYPE|IT|COREZ)\b/);
    }
    const html = buildMotionHtml(coffee);
    expect(html).not.toContain("Made from a sentence");
    expect(html).not.toContain("TYPE IT");
  });

  it("is deterministic for the same brief", () => {
    expect(buildMotionPlan(COFFEE_BRIEF)).toEqual(buildMotionPlan(COFFEE_BRIEF));
  });

  it("adapts the scene count to the length and cuts on the beat grid", () => {
    const short = buildMotionPlan("a 8-second film for my bakery");
    expect(short.scenes).toHaveLength(3);

    const long = buildMotionPlan(PULSE_BRIEF);
    expect(long.scenes).toHaveLength(5);

    const beat = 60 / long.bpm;
    for (const scene of long.scenes) {
      const beats = scene.start / beat;
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(0.02);
    }
    expect(long.scenes[0].start).toBe(0);
    expect(long.scenes[long.scenes.length - 1].end).toBe(20);
  });

  it("builds one self-contained, exportable composition with a score", () => {
    const plan = buildMotionPlan("a 10-second film for a watch brand");
    const html = buildMotionHtml(plan);
    expect(html).toContain('<canvas id="c"');
    expect(html).toContain("Export .webm");
    expect(html).toContain("captureStream");
    expect(html).toContain("__MOTION_FILM__");
    expect(html).toContain("video/webm;codecs=vp9,opus");
    expect(html).toContain("createMediaStreamDestination");
    expect(html).toContain("OfflineAudioContext");
    expect(html).toContain("Sound off");
    expect(html).toContain('role="slider"');
    expect(html).toContain("prefers-reduced-motion");
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
  });

  it("keeps tool branding out of the client film", () => {
    const html = buildMotionHtml(buildMotionPlan(COFFEE_BRIEF));
    expect(html).not.toContain("COREZ.PRO");
    expect(html).not.toContain("A COREZ FILM");
    expect(html).not.toContain("A COREZ MOTION STUDY");
    expect(html).not.toContain("Corez motion film");
    expect(html).not.toMatch(/<title>[^<]*Corez/i);
    expect(html).not.toContain("corez-motion-");
  });

  it("keeps the generated renderer syntactically valid", () => {
    const html = buildMotionHtml(
      buildMotionPlan("a playful 12-second film for a bakery"),
    );
    const script = html.match(/<script>([\s\S]*?)<\/script>/);
    expect(script).toBeTruthy();
    expect(() => new Function(script[1])).not.toThrow();
  });

  it("escapes a hostile brief so it cannot close the script", () => {
    const html = buildMotionHtml(
      buildMotionPlan(
        "a 10-second film for </script><script>alert(1)</script> brand",
      ),
    );
    expect((html.match(/<\/script>/g) || []).length).toBe(1);
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("returns the HTML in a fence the preview canvas already extracts", async () => {
    const response = await runMotionCommand(
      "a 12-second monochrome motion film for a coffee brand",
    );
    expect(response).toContain("Draft ready");
    expect(response).toContain("Directed as");
    expect(response).toContain("generated score");
    expect(response).toContain("```html");
    expect(response).toContain("Export .webm");
    const code = extractCodeFromMessage(response);
    expect(code).toBeTruthy();
    expect(code).toContain('<canvas id="c"');
  });

  it("asks for a brief instead of inventing one when empty", async () => {
    const response = await runMotionCommand("");
    expect(response).toContain("@motion");
    expect(response).not.toContain("<canvas");
  });

  it("honours an aborted signal", async () => {
    await expect(
      runMotionCommand("a coffee film", [], { aborted: true }),
    ).rejects.toThrow(/Aborted/);
  });
});
