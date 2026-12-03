// The reminder parser is deterministic on purpose: these tests pin the exact
// instants it produces so a wording change can never silently move a reminder.
import { describe, it, expect } from "vitest";
import {
  formatReminderDue,
  isReminderRequest,
  parseReminder,
  stripReminderPrefix,
} from "../src/services/reminderParser.js";

// Thursday, 3 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 3, 10, 0, 0);
const at = (year, month, day, hours, minutes = 0) =>
  new Date(year, month - 1, day, hours, minutes, 0, 0).getTime();

describe("reminder request detection", () => {
  it("recognises /remind and 'remind me' only", () => {
    expect(isReminderRequest("/remind tomorrow 9:00 check pricing")).toBe(true);
    expect(isReminderRequest("remind me in 2 hours stretch")).toBe(true);
    expect(isReminderRequest("Please remind me tomorrow")).toBe(true);
    expect(isReminderRequest("reminders are useful")).toBe(false);
    expect(isReminderRequest("what did we decide?")).toBe(false);
  });

  it("strips the command prefix and a leading connector", () => {
    expect(stripReminderPrefix("/remind tomorrow 9:00 check")).toBe(
      "tomorrow 9:00 check",
    );
    expect(stripReminderPrefix("remind me to call Sam")).toBe("call Sam");
  });
});

describe("parseReminder", () => {
  it("parses tomorrow with a 12-hour time and cleans the title", () => {
    const result = parseReminder(
      "remind me tomorrow at 9am to check the pricing page",
      { now: NOW },
    );
    expect(result).toEqual({
      ok: true,
      title: "check the pricing page",
      dueAt: at(2026, 12, 4, 9, 0),
    });
  });

  it("parses a weekday with a 24-hour time", () => {
    const result = parseReminder("/remind friday 17:00 call the client", {
      now: NOW,
    });
    expect(result).toEqual({
      ok: true,
      title: "call the client",
      dueAt: at(2026, 12, 4, 17, 0),
    });
  });

  it("rolls a weekday forward when its time already passed", () => {
    const result = parseReminder("remind me thursday 9am review the deck", {
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.dueAt).toBe(at(2026, 12, 10, 9, 0));
  });

  it("supports relative times", () => {
    const result = parseReminder("remind me in 2 hours to stretch", {
      now: NOW,
    });
    expect(result).toEqual({
      ok: true,
      title: "stretch",
      dueAt: NOW.getTime() + 2 * 3_600_000,
    });
  });

  it("uses tonight's default hour", () => {
    const result = parseReminder("remind me tonight", { now: NOW });
    expect(result).toEqual({
      ok: true,
      title: "Reminder",
      dueAt: at(2026, 12, 3, 20, 0),
    });
  });

  it("moves a bare clock time to tomorrow when it passed today", () => {
    const result = parseReminder("remind me at 9am about the standup", {
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.dueAt).toBe(at(2026, 12, 4, 9, 0));
  });

  it("parses an absolute date and time", () => {
    const result = parseReminder(
      "/remind 2026-12-05 14:30 review the launch checklist",
      { now: NOW },
    );
    expect(result).toEqual({
      ok: true,
      title: "review the launch checklist",
      dueAt: at(2026, 12, 5, 14, 30),
    });
  });

  it("asks for a time when the message has none", () => {
    expect(parseReminder("remind me to check pricing", { now: NOW })).toEqual({
      ok: false,
      reason: "missing_time",
    });
    expect(parseReminder("/remind", { now: NOW })).toEqual({
      ok: false,
      reason: "missing_time",
    });
  });

  it("refuses a time in the past", () => {
    expect(
      parseReminder("/remind 2020-01-01 09:00 old thing", { now: NOW }),
    ).toEqual({ ok: false, reason: "past" });
  });

  it("ignores ordinary conversation", () => {
    expect(parseReminder("what did we decide?", { now: NOW })).toEqual({
      ok: false,
      reason: "not_reminder",
    });
  });

  it("formats a due time for the confirmation", () => {
    const formatted = formatReminderDue(at(2026, 12, 4, 9, 0), "en");
    expect(typeof formatted).toBe("string");
    expect(formatted.length).toBeGreaterThan(0);
    expect(formatted).toMatch(/9/);
  });
});
