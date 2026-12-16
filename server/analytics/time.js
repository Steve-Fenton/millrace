import { TZDate } from "@date-fns/tz";
import {
  addMonths,
  addWeeks,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from "date-fns";

/** Time zone used when a request names none, or names one that does not exist. */
export const DEFAULT_TIME_ZONE = "UTC";

/**
 * An IANA time zone name the runtime knows (such as `Europe/London`), or
 * {@link DEFAULT_TIME_ZONE}. The browser sends its own zone so periods like
 * "this week" start at the visitor's local midnight.
 * @param {unknown} raw
 * @returns {string}
 */
export function resolveTimeZone(raw) {
  const name = String(raw ?? "").trim();
  if (!name || name.length > 64) return DEFAULT_TIME_ZONE;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/**
 * Start of the week `offset` weeks from the one containing `ms` (negative
 * for earlier weeks), at local midnight in `timeZone`. A week is not always
 * seven days of milliseconds: the one with a clock change is an hour short
 * or long.
 * @param {number} ms
 * @param {number} offset
 * @param {string} [timeZone]
 */
export function weekStartMs(ms, offset, timeZone = DEFAULT_TIME_ZONE) {
  const start = startOfWeek(new TZDate(ms, timeZone), { weekStartsOn: 1 });
  return addWeeks(start, offset).getTime();
}

export function parseIsoMs(raw) {
  const t = raw && String(raw).trim();
  if (!t) return null;
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Start of the day, week (Monday) or month containing `ms`, at local
 * midnight in `timeZone`, as epoch ms.
 * @param {number} ms
 * @param {"daily" | "weekly" | "monthly"} granularity
 * @param {string} [timeZone]
 */
export function bucketStartMsForGranularity(ms, granularity, timeZone = DEFAULT_TIME_ZONE) {
  const d = new TZDate(ms, timeZone);
  if (granularity === "weekly") return startOfWeek(d, { weekStartsOn: 1 }).getTime();
  if (granularity === "monthly") return startOfMonth(d).getTime();
  return startOfDay(d).getTime();
}

/** @typedef {"all" | "this_week" | "this_month" | "last_week" | "last_month"} CompletedWhenFilter */

/**
 * @param {string | undefined} raw
 * @returns {CompletedWhenFilter}
 */
export function parseCompletedWhenFilter(raw) {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
  if (v === "this_week" || v === "thisweek") return "this_week";
  if (v === "this_month" || v === "thismonth") return "this_month";
  if (v === "last_week" || v === "lastweek") return "last_week";
  if (v === "last_month" || v === "lastmonth") return "last_month";
  return "all";
}

/**
 * `[startMs, endMs)` for filtering completed cards by `closed`, with weeks
 * starting Monday and every boundary at local midnight in `timeZone`.
 * @param {Exclude<CompletedWhenFilter, "all">} when
 * @param {number} nowMs
 * @param {string} [timeZone]
 * @returns {{ startMs: number, endMs: number }}
 */
export function completedWhenRangeBoundsMs(when, nowMs, timeZone = DEFAULT_TIME_ZONE) {
  const now = new TZDate(nowMs, timeZone);
  const week = startOfWeek(now, { weekStartsOn: 1 });
  const month = startOfMonth(now);
  switch (when) {
    case "this_week":
      return { startMs: week.getTime(), endMs: addWeeks(week, 1).getTime() };
    case "last_week":
      return { startMs: subWeeks(week, 1).getTime(), endMs: week.getTime() };
    case "this_month":
      return { startMs: month.getTime(), endMs: addMonths(month, 1).getTime() };
    case "last_month":
      return { startMs: subMonths(month, 1).getTime(), endMs: month.getTime() };
    default:
      return { startMs: 0, endMs: Number.POSITIVE_INFINITY };
  }
}

/**
 * Whether a completed row's `closed` timestamp falls in the selected period.
 * @param {string | undefined} closedIso
 * @param {CompletedWhenFilter} when
 * @param {number} [nowMs]
 * @param {string} [timeZone]
 */
export function completedClosedInWhenRange(
  closedIso,
  when,
  nowMs = Date.now(),
  timeZone = DEFAULT_TIME_ZONE
) {
  if (when === "all") return true;
  const closedMs = parseIsoMs(closedIso);
  if (closedMs == null) return false;
  const { startMs, endMs } = completedWhenRangeBoundsMs(when, nowMs, timeZone);
  return closedMs >= startMs && closedMs < endMs;
}
