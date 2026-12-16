/**
 * Text for the Completed page's summary strip, from the `summary` that
 * `/api/completed-cards` returns. Pure functions (no DOM); week labels come
 * from the caller so the page can use the reader's locale.
 */

/**
 * @typedef {{ count: number, median: number | null, p85: number | null, longest: number | null }} CycleStats
 * @typedef {{ t: string, n: number, medianDays: number | null }} SummaryWeek
 * @typedef {{ lo: number, hi: number, n: number }} SummaryBin
 * @typedef {{ closed: string, d: number, card: string, title: string, boardSlug?: string }} SummaryPoint
 * @typedef {{
 *   count: number,
 *   cycle: CycleStats,
 *   histogram: SummaryBin[],
 *   weekly: SummaryWeek[],
 *   points?: SummaryPoint[],
 * }} CompletedSummary
 * @typedef {(iso: string) => string} WeekLabel
 * @typedef {{ key: "throughput" | "cycle" | "spread", label: string, value: string, detail: string, info: string }} SummaryTile
 */

/**
 * What cycle time means here, for the info tips. There are no estimates:
 * every figure comes from the cards' own created and closed dates.
 */
export const CYCLE_TIME_INFO = {
  throughput:
    "Cards closed in the last full week, Monday to Sunday in your time zone. Each bar is one week; the grey bar is this week so far. Counts every card that matches the filters.",
  cycle:
    "Cycle time is how long a card took from its created date to its closed date. There are no estimates involved. Half of the cards closed in the last ten weeks that match the filters took less than this median. Each dot is one of those cards: further right closed more recently, higher took longer. Dots above the dashed 85% line are orange (the slowest 15%).",
  spread:
    "85% of the cards closed in the last ten weeks that match the filters took this long or less. Orange bars are the slowest 15%. Needs at least five cards.",
  column:
    "How long this card took from created to closed. There are no estimates involved. An orange dot means it was slower than 85% of the cards closed in the last ten weeks that match the filters (the slowest 15%); blue means it wasn't. Filter Cards by owner to compare against one person's cards only.",
};

/** @param {number} n @param {string} noun */
const plural = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Days to one decimal place, without a trailing ".0".
 * @param {number | null | undefined} d
 */
export function formatDays(d) {
  if (d == null || !Number.isFinite(d)) return "—";
  const text = String(Number(d.toFixed(1)));
  return `${text} ${text === "1" ? "day" : "days"}`;
}

/**
 * The three tiles: cards closed last week (the last complete week), median
 * cycle time and the 85th percentile, both of the cards closed in the
 * summary's weeks.
 * @param {CompletedSummary} summary
 * @returns {SummaryTile[]}
 */
export function completedSummaryTiles(summary) {
  const weekly = Array.isArray(summary?.weekly) ? summary.weekly : [];
  const thisWeek = weekly.at(-1);
  const lastWeek = weekly.at(-2);
  const shown = weekly.reduce((s, w) => s + (Number(w.n) || 0), 0);
  const cycle = summary?.cycle ?? { count: 0, median: null, p85: null, longest: null };

  return [
    {
      key: "throughput",
      label: "Closed last week",
      value: lastWeek ? String(lastWeek.n) : "—",
      detail: thisWeek
        ? `${thisWeek.n} so far this week · ${plural(shown, "card")} in ${plural(weekly.length, "week")}`
        : "No weeks to show",
      info: CYCLE_TIME_INFO.throughput,
    },
    {
      key: "cycle",
      label: "Median cycle time",
      value: formatDays(cycle.median),
      detail:
        cycle.count > 0
          ? `${plural(cycle.count, "card")} in ${plural(weekly.length, "week")} · longest ${formatDays(cycle.longest)}`
          : `No cards closed in ${plural(weekly.length, "week")}`,
      info: CYCLE_TIME_INFO.cycle,
    },
    {
      key: "spread",
      label: "85% closed within",
      value: formatDays(cycle.p85),
      detail:
        cycle.p85 == null
          ? "Needs at least 5 cards"
          : `${plural(cycle.count, "card")} in ${plural(weekly.length, "week")}`,
      info: CYCLE_TIME_INFO.spread,
    },
  ];
}

/**
 * Tooltip text for one week of the sparklines.
 * @param {SummaryWeek} week
 * @param {WeekLabel} weekLabel
 */
export function summaryWeekTip(week, weekLabel) {
  return [
    `Week of ${weekLabel(week.t)}`,
    `${plural(week.n, "card")} closed`,
    week.medianDays != null ? `Median cycle time ${formatDays(week.medianDays)}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Whether a card's cycle time is past the 85th percentile: slower than 85%
 * of the cards closed in the summary's weeks. The same rule as the table's
 * orange dot.
 * @param {number} d
 * @param {number | null} p85
 */
export function pointPastP85(d, p85) {
  return p85 != null && d > p85;
}

/**
 * Tooltip text for one card's dot in the cycle time scatterplot.
 * @param {SummaryPoint} point
 * @param {number | null} p85
 * @param {WeekLabel} dateLabel formats the close time in the reader's locale
 */
export function summaryPointTip(point, p85, dateLabel) {
  return [
    point.title || point.card,
    `${formatDays(point.d)} · closed ${dateLabel(point.closed)}`,
    pointPastP85(point.d, p85) ? "Slowest 15%" : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Whether a histogram bin lies past the 85th percentile (its cards took
 * longer than 85% of the rest).
 * @param {SummaryBin} bin
 * @param {number | null} p85
 */
export function binPastP85(bin, p85) {
  return p85 != null && bin.lo >= p85;
}

/**
 * @typedef {{ label: string, past: boolean, title: string }} CycleCell
 */

/**
 * A row's cycle time as text, and whether it is among the slowest 15% of the
 * cards that match the filters (past the 85th percentile). The page shows
 * the number with a dot: orange when `past`, blue otherwise.
 * @param {number | null | undefined} cycleDays
 * @param {CompletedSummary["cycle"] | undefined} cycle
 * @returns {CycleCell | null} null when the card has no cycle time
 */
export function cycleCellModel(cycleDays, cycle) {
  if (cycleDays == null || !Number.isFinite(cycleDays) || cycleDays < 0) return null;
  const median = cycle?.median ?? null;
  const p85 = cycle?.p85 ?? null;
  const past = p85 != null && cycleDays > p85;
  const label = formatDays(cycleDays);
  const note = past
    ? "slower than 85% of cards closed in the last ten weeks"
    : median != null && cycleDays <= median
      ? "at or under the median"
      : median != null
        ? "over the median"
        : null;
  return { label, past, title: note ? `${label}, ${note}` : label };
}
