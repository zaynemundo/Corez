// Natural-language reminder parsing for the Assistant composer.
//
// The parser is deliberately deterministic: a reminder must have a time, and
// the time is resolved in the browser's own zone. It never guesses a title from
// the model, so "remind me Friday 9:00 re-check pricing" always schedules the
// same instant with the same text.
//
// Supported forms:
//   /remind tomorrow 9:00 check the pricing page
//   remind me in 2 hours to stretch
//   remind me friday 17:00 call the client
//   remind me at 9pm to send the invoice
//   2026-12-05 09:00 review the launch checklist

const WEEKDAYS = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const DEFAULT_HOUR = 9;
const TONIGHT_HOUR = 20;
const MAX_TITLE_CHARS = 120;

/** True when the message is an explicit reminder request. */
export function isReminderRequest(text) {
  const value = String(text || "").trim();
  if (!value) return false;
  return (
    /^\/remind(?:\s|$)/i.test(value) ||
    /^(?:please\s+)?remind\s+me(?:\s|$)/i.test(value)
  );
}

/** Remove the command prefix and a leading connector ("to", "about", …). */
export function stripReminderPrefix(text) {
  return String(text || "")
    .trim()
    .replace(/^\/remind\s*/i, "")
    .replace(/^(?:please\s+)?remind\s+me\s*/i, "")
    .replace(/^(?:to|that|about)\s+/i, "")
    .trim();
}

function cleanTitle(value) {
  let title = String(value || "").replace(/\s+/g, " ").trim();
  title = title.replace(/^[\s,:;.\-–—]+/, "");
  title = title.replace(/^(?:to|that|about|for|on|at|by)\b\s*/i, "");
  title = title.replace(/[\s,;:.\-–—]+$/, "");
  if (!title) title = "Reminder";
  return title.slice(0, MAX_TITLE_CHARS);
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Parse a reminder message. Returns one of:
 *   { ok: true, title, dueAt }
 *   { ok: false, reason: "not_reminder" | "missing_time" | "past" }
 */
export function parseReminder(text, { now = new Date() } = {}) {
  const raw = String(text || "").trim();
  if (!isReminderRequest(raw)) return { ok: false, reason: "not_reminder" };
  const body = stripReminderPrefix(raw);
  if (!body) return { ok: false, reason: "missing_time" };

  const lower = body.toLowerCase();
  const spans = [];
  const take = (match) => {
    if (!match) return null;
    spans.push([match.index, match.index + match[0].length]);
    return match;
  };

  let year = null;
  let month = null;
  let day = null;
  let hours = null;
  let minutes = 0;
  let relativeMs = null;
  let dayWord = null;
  let dateKnown = false;

  // Absolute YYYY-MM-DD, optionally with a time.
  const iso = take(
    /(\d{4})-(\d{1,2})-(\d{1,2})(?:[ t](\d{1,2}):(\d{2}))?/.exec(lower),
  );
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]) - 1;
    day = Number(iso[3]);
    if (iso[4] !== undefined) {
      hours = Number(iso[4]);
      minutes = Number(iso[5]);
    }
    dateKnown = true;
  }

  // "in 2 hours" / "in 30 minutes" / "in 3 days".
  if (!dateKnown) {
    const relative = take(
      /\bin\s+(\d{1,3})\s*(minutes?|mins?|hours?|hrs?|days?|weeks?)\b/.exec(
        lower,
      ),
    );
    if (relative) {
      const amount = Number(relative[1]);
      const unit = relative[2];
      const ms = /min/.test(unit)
        ? amount * 60_000
        : /h/.test(unit)
          ? amount * 3_600_000
          : /day/.test(unit)
            ? amount * 86_400_000
            : amount * 7 * 86_400_000;
      relativeMs = ms;
      dateKnown = true;
    }
  }

  // today / tonight / tomorrow / a weekday name.
  if (!dateKnown) {
    const word = take(
      /\b(?:next\s+)?(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b/.exec(
        lower,
      ),
    );
    if (word) {
      dayWord = word[1];
    }
  }

  // Time of day: 5pm / 9:30 pm / at 17:30 / at 9 / 17:30.
  if (hours === null) {
    const twelve = take(
      /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/.exec(lower),
    );
    if (twelve) {
      let hour = Number(twelve[1]) % 12;
      if (twelve[3] === "pm") hour += 12;
      hours = hour;
      minutes = Number(twelve[2] || 0);
    } else {
      const atTime = take(/\bat\s+(\d{1,2}):(\d{2})\b/.exec(lower));
      if (atTime) {
        hours = Number(atTime[1]);
        minutes = Number(atTime[2]);
      } else {
        const clock = take(/\b(\d{1,2}):(\d{2})\b/.exec(lower));
        if (clock) {
          hours = Number(clock[1]);
          minutes = Number(clock[2]);
        } else {
          const atHour = take(/\bat\s+(\d{1,2})\b/.exec(lower));
          if (atHour) {
            hours = Number(atHour[1]);
            minutes = 0;
          }
        }
      }
    }
  }

  const hasTime = hours !== null;
  if (hasTime && (hours < 0 || hours > 23 || minutes < 0 || minutes > 59)) {
    return { ok: false, reason: "missing_time" };
  }

  let due;
  if (relativeMs !== null) {
    due = new Date(now.getTime() + relativeMs);
  } else if (iso) {
    due = new Date(
      year,
      month,
      day,
      hasTime ? hours : DEFAULT_HOUR,
      hasTime ? minutes : 0,
      0,
      0,
    );
  } else if (dayWord) {
    if (dayWord === "today" || dayWord === "tonight") {
      due = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        hasTime ? hours : dayWord === "tonight" ? TONIGHT_HOUR : DEFAULT_HOUR,
        hasTime ? minutes : 0,
        0,
        0,
      );
      if (!hasTime && dayWord === "today" && due.getTime() <= now.getTime()) {
        return { ok: false, reason: "past" };
      }
    } else if (dayWord === "tomorrow") {
      due = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        hasTime ? hours : DEFAULT_HOUR,
        hasTime ? minutes : 0,
        0,
        0,
      );
    } else {
      const target = WEEKDAYS[dayWord];
      const current = now.getDay();
      const ahead = (target - current + 7) % 7;
      due = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + ahead,
        hasTime ? hours : DEFAULT_HOUR,
        hasTime ? minutes : 0,
        0,
        0,
      );
      if (due.getTime() <= now.getTime() + 30_000) {
        due = addDays(due, 7);
      }
    }
  } else if (hasTime) {
    // A bare time means the next occurrence of that clock time.
    due = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hours,
      minutes,
      0,
      0,
    );
    if (due.getTime() <= now.getTime() + 30_000) due = addDays(due, 1);
  } else {
    return { ok: false, reason: "missing_time" };
  }

  if (!Number.isFinite(due.getTime())) return { ok: false, reason: "missing_time" };
  if (due.getTime() <= now.getTime() + 30_000) return { ok: false, reason: "past" };

  let title = body;
  for (const [start, end] of spans.sort((a, b) => b[0] - a[0])) {
    title = `${title.slice(0, start)} ${title.slice(end)}`;
  }

  return { ok: true, title: cleanTitle(title), dueAt: due.getTime() };
}

/** Local, human-readable due time for the confirmation message. */
export function formatReminderDue(dueAt, language = "en") {
  const date = new Date(Number(dueAt));
  if (Number.isNaN(date.getTime())) return "";
  const locale = language === "ar" ? "ar" : "en-GB";
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}
