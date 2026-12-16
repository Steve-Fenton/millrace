import { cycleTimeStats, histogramBins, median } from "../../assets/js/models/chartData.js";
import { COMPLETED_SORT_KEYS, parseCompletedSort } from "../../assets/js/models/completedSort.js";
import { cardRef } from "./cycleTime.js";
import {
  bucketStartMsForGranularity,
  DEFAULT_TIME_ZONE,
  parseIsoMs,
  weekStartMs,
} from "./time.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** @typedef {import("../../assets/js/models/completedSort.js").CompletedSortKey} CompletedSortKey */
/** @typedef {import("../../assets/js/models/completedSort.js").SortDir} SortDir */

export { COMPLETED_SORT_KEYS, parseCompletedSort };

/** Weeks of history in the summary's weekly series, this week included. */
export const SUMMARY_WEEKS = 10;

/**
 * Most cards in the summary's scatter points: the most recently closed are
 * kept. A 40px sparkline cannot show more than this usefully.
 */
export const SUMMARY_MAX_POINTS = 400;

/**
 * Days from created to closed, or null when either date is missing or the
 * card closed before it was created.
 * @param {{ created?: unknown, closed?: unknown }} row
 * @returns {number | null}
 */
export function cycleDaysOf(row) {
  const created = parseIsoMs(/** @type {string | undefined} */ (row.created));
  const closed = parseIsoMs(/** @type {string | undefined} */ (row.closed));
  if (created == null || closed == null || closed < created) return null;
  return (closed - created) / DAY_MS;
}

/**
 * How the table shows a column's text, so the sort follows what people see
 * rather than the raw INI value (owner emails shown as names, swimlane
 * values resolved to the board's lane titles). Columns without one sort by
 * the raw value.
 * @typedef {{ owner?: (row: Record<string, unknown>) => string, swimlane?: (row: Record<string, unknown>) => string }} CompletedSortLabels
 */

/**
 * @param {Record<string, unknown>} row
 * @param {CompletedSortKey} sort
 * @param {CompletedSortLabels} labels
 * @returns {number | string | null}
 */
function sortValue(row, sort, labels) {
  switch (sort) {
    case "closed": {
      // `sortMs` is the closed time, falling back to created or file time for
      // cards with no close date (in-flight rows), as in the default order.
      const ms = Number(row.sortMs);
      return Number.isFinite(ms) ? ms : parseIsoMs(/** @type {string} */ (row.closed));
    }
    case "created":
      return parseIsoMs(/** @type {string | undefined} */ (row.created));
    case "cycle":
      return cycleDaysOf(row);
    default: {
      const label = sort === "owner" || sort === "swimlane" ? labels[sort] : undefined;
      const text = String(label ? label(row) : row[sort] ?? "").trim();
      return text || null;
    }
  }
}

/**
 * A sorted copy of completed rows. Rows with no value for the column go last
 * in either direction; ties keep their incoming order.
 * @template {Record<string, unknown>} T
 * @param {T[]} rows
 * @param {CompletedSortKey} sort
 * @param {SortDir} dir
 * @param {CompletedSortLabels} [labels]
 * @returns {T[]}
 */
export function sortCompletedRows(rows, sort, dir, labels = {}) {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((row, i) => ({ row, i, v: sortValue(row, sort, labels) }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) {
        if (a.v == null && b.v == null) return a.i - b.i;
        return a.v == null ? 1 : -1;
      }
      const c =
        typeof a.v === "string" && typeof b.v === "string"
          ? a.v.localeCompare(b.v, undefined, { sensitivity: "base", numeric: true })
          : Number(a.v) - Number(b.v);
      return c !== 0 ? sign * c : a.i - b.i;
    })
    .map((x) => x.row);
}

/**
 * Figures for the Completed page's summary strip, over every row that passed
 * the filters (not only the page shown), leaving out abandoned cards: they
 * were never finished, so they are not throughput and their dates are not a
 * cycle time. `count` covers all the rest; the other figures
 * covers the cards closed in the last `weeks` weeks, so every tile, and the
 * table's dots, describe the same recent cards.
 *
 * - `cycle`: count, median, 85th percentile (from five cards) and longest
 *   cycle time in days of the cards closed in those weeks, as on the Charts
 *   tab.
 * - `histogram`: their cycle time bins, as on the Charts tab's distribution
 *   chart.
 * - `weekly`: one entry per week (Monday start, local midnight in
 *   `timeZone`), oldest first, ending with the week that contains `nowMs`:
 *   cards closed and their median cycle time (null in a week with none).
 * - `points`: one per card closed in those weeks that has a cycle time,
 *   oldest first (at most {@link SUMMARY_MAX_POINTS}, the most recent): its
 *   close time, cycle time in days, and which card it is.
 * @param {Record<string, unknown>[]} rows
 * @param {number} nowMs
 * @param {{ weeks?: number, timeZone?: string }} [opts]
 */
export function summarizeCompletedRows(rows, nowMs, opts = {}) {
  const weeks = opts.weeks ?? SUMMARY_WEEKS;
  const timeZone = opts.timeZone ?? DEFAULT_TIME_ZONE;
  const starts = Array.from({ length: weeks }, (_, i) =>
    weekStartMs(nowMs, i - (weeks - 1), timeZone)
  );
  const slotOf = new Map(starts.map((ms, i) => [ms, i]));
  /** @type {{ n: number, cycles: number[] }[]} */
  const byWeek = starts.map(() => ({ n: 0, cycles: [] }));
  /** Cycle times of the cards closed in those weeks, all of them (points is capped). */
  const cycles = [];
  /** @type {{ closed: string, d: number, card: string, title: string, boardSlug?: string }[]} */
  const points = [];

  const counted = rows.filter((row) => row.source !== "abandoned");
  for (const row of counted) {
    const d = cycleDaysOf(row);
    const closedMs = parseIsoMs(/** @type {string | undefined} */ (row.closed));
    if (closedMs == null) continue;
    const slot = slotOf.get(bucketStartMsForGranularity(closedMs, "weekly", timeZone));
    if (slot == null) continue;
    byWeek[slot].n++;
    if (d != null) {
      byWeek[slot].cycles.push(d);
      cycles.push(d);
      points.push({ closed: new Date(closedMs).toISOString(), d, ...cardRef(row) });
    }
  }
  points.sort((a, b) => Date.parse(a.closed) - Date.parse(b.closed));

  return {
    count: counted.length,
    cycle: cycleTimeStats(cycles.map((d) => ({ d }))),
    histogram: histogramBins(cycles),
    weekly: byWeek.map((w, i) => ({
      t: new Date(starts[i]).toISOString(),
      n: w.n,
      medianDays: median(w.cycles),
    })),
    points: points.slice(-SUMMARY_MAX_POINTS),
  };
}
