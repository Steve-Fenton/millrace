/**
 * Chart statistics, plain-language summaries and data tables for the Charts
 * tab. Pure functions (no DOM), so they can be tested and reused. Date labels
 * come from the caller so the page can use the reader's locale.
 */

/** Fewest cards for which an 85th percentile says anything useful. */
export const MIN_CARDS_FOR_P85 = 5;

/**
 * @typedef {{ text: string, href: string }} ChartLink a table cell that links to a card
 * @typedef {{ columns: string[], rows: (string | number | ChartLink)[][] }} ChartTable
 * @typedef {(iso: string) => string} DateLabel
 */

/**
 * Median with the middle pair averaged (same as the server's `medianSample`).
 * @param {number[]} values
 * @returns {number | null}
 */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Nearest-rank percentile: the smallest observed value with at least `p`% of
 * values at or below it, so "85% of cards closed within N days" holds.
 * @param {number[]} values
 * @param {number} p 0–100
 * @returns {number | null}
 */
export function percentileNearestRank(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1];
}

/**
 * @param {{ d: number }[]} points one per closed card, `d` = cycle time in days
 * @returns {{ count: number, median: number | null, p85: number | null, longest: number | null }}
 */
export function cycleTimeStats(points) {
  const values = points.map((p) => p.d).filter((d) => Number.isFinite(d));
  return {
    count: values.length,
    median: median(values),
    p85:
      values.length >= MIN_CARDS_FOR_P85
        ? percentileNearestRank(values, 85)
        : null,
    longest: values.length ? Math.max(...values) : null,
  };
}

/** @param {number} n @param {string} noun */
const plural = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** @param {number | null} d */
const days = (d) =>
  d == null ? "—" : `${d.toFixed(1)} ${d.toFixed(1) === "1.0" ? "day" : "days"}`;

/** @param {{ counts?: Record<string, number> }} row @param {string} key */
const countOf = (row, key) => Number(row.counts?.[key] ?? 0) || 0;

/** @param {{ key: string, label: string }[]} series @param {(key: string) => number} n */
const seriesList = (series, n) =>
  series.map((s) => `${s.label} ${n(s.key)}`).join(", ");

// ── Completions ─────────────────────────────────────────────────────────────

/**
 * @param {{ t: string, n: number }[]} buckets
 * @param {"weekly" | "monthly"} granularity
 * @param {DateLabel} periodLabel
 */
export function completionsSummary(buckets, granularity, periodLabel) {
  if (buckets.length === 0) return "No completions with a close date yet.";
  const unit = granularity === "monthly" ? "month" : "week";
  const total = buckets.reduce((sum, b) => sum + (Number(b.n) || 0), 0);
  const busiest = buckets.reduce((a, b) => ((Number(b.n) || 0) > (Number(a.n) || 0) ? b : a));
  const latest = buckets[buckets.length - 1];
  return (
    `${plural(total, "card")} closed over ${plural(buckets.length, unit)}. ` +
    `Busiest: ${periodLabel(busiest.t)}, ${Number(busiest.n) || 0}. ` +
    `Latest: ${periodLabel(latest.t)}, ${Number(latest.n) || 0}.`
  );
}

/**
 * @param {{ t: string, n: number }[]} buckets
 * @param {DateLabel} periodLabel
 * @returns {ChartTable}
 */
export function completionsTable(buckets, periodLabel) {
  return {
    columns: ["Period", "Cards closed"],
    rows: buckets.map((b) => [periodLabel(b.t), Number(b.n) || 0]),
  };
}

// ── Stacked series per period (completions by swimlane, cumulative flow) ────

/**
 * @typedef {{ series?: { key: string, label: string }[], buckets?: { t: string, counts: Record<string, number> }[] }} StackPayload
 */

/**
 * Totals per swimlane across every period.
 * @param {StackPayload} payload
 */
export function swimlaneCompletionsSummary(payload) {
  const series = payload.series ?? [];
  const buckets = payload.buckets ?? [];
  if (buckets.length === 0 || series.length === 0) {
    return "No completions with a close date yet.";
  }
  const total = (key) => buckets.reduce((sum, b) => sum + countOf(b, key), 0);
  return `Cards closed by swimlane, all periods: ${seriesList(series, total)}.`;
}

/**
 * Column counts in the latest period.
 * @param {StackPayload} payload
 * @param {DateLabel} periodLabel
 */
export function cumulativeFlowSummary(payload, periodLabel) {
  const series = payload.series ?? [];
  const buckets = payload.buckets ?? [];
  if (buckets.length === 0 || series.length === 0) {
    return "No snapshot or completion data yet.";
  }
  const latest = buckets[buckets.length - 1];
  return `Latest period, ${periodLabel(latest.t)}: ${seriesList(series, (k) => countOf(latest, k))}.`;
}

/**
 * @param {StackPayload} payload
 * @param {DateLabel} periodLabel
 * @returns {ChartTable}
 */
export function stackTable(payload, periodLabel) {
  const series = payload.series ?? [];
  return {
    columns: ["Period", ...series.map((s) => s.label)],
    rows: (payload.buckets ?? []).map((b) => [
      periodLabel(b.t),
      ...series.map((s) => countOf(b, s.key)),
    ]),
  };
}

// ── Cycle time ──────────────────────────────────────────────────────────────

/** @param {ReturnType<typeof cycleTimeStats>} stats */
export function cycleTimeSummary(stats) {
  if (stats.count === 0) return "No completed cards with a cycle time yet.";
  const parts = [
    `${plural(stats.count, "card")} closed.`,
    `Median ${days(stats.median)}.`,
  ];
  if (stats.p85 != null) {
    parts.push(`85% closed within ${days(stats.p85)}.`);
  }
  parts.push(`Longest ${days(stats.longest)}.`);
  return parts.join(" ");
}

/**
 * One row per card, oldest close first.
 * @param {{ closed: string, d: number }[]} points
 * @param {DateLabel} dateLabel
 * @returns {ChartTable}
 */
export function cycleTimeTable(points, dateLabel) {
  return {
    columns: ["Closed", "Cycle time (days)"],
    rows: [...points]
      .sort((a, b) => Date.parse(a.closed) - Date.parse(b.closed))
      .map((p) => [dateLabel(p.closed), p.d.toFixed(2)]),
  };
}

// ── Open cards by column ────────────────────────────────────────────────────

/**
 * @typedef {{ series?: { key: string, label: string }[], columns?: { key: string, label: string, counts: Record<string, number> }[] }} ColumnStackPayload
 */

/** @param {ColumnStackPayload} payload */
export function columnStackSummary(payload) {
  const series = payload.series ?? [];
  const columns = payload.columns ?? [];
  const totalOf = (col) => series.reduce((sum, s) => sum + countOf(col, s.key), 0);
  const total = columns.reduce((sum, col) => sum + totalOf(col), 0);
  if (total === 0) return "No open cards on the board.";
  const byColumn = columns.map((c) => `${c.label} ${totalOf(c)}`).join(", ");
  return `${plural(total, "open card")}: ${byColumn}.`;
}

/**
 * @param {ColumnStackPayload} payload
 * @returns {ChartTable}
 */
export function columnStackTable(payload) {
  const series = payload.series ?? [];
  return {
    columns: ["Column", ...series.map((s) => s.label), "Total"],
    rows: (payload.columns ?? []).map((col) => {
      const counts = series.map((s) => countOf(col, s.key));
      return [col.label, ...counts, counts.reduce((a, b) => a + b, 0)];
    }),
  };
}

// ── Age of open cards ───────────────────────────────────────────────────────

/**
 * @typedef {{ bins?: { label: string, n: number }[], medianDays?: number | null, count?: number }} AgePayload
 */

/** @param {AgePayload} payload */
export function ageSummary(payload) {
  const bins = payload.bins ?? [];
  const count = Number(payload.count) || 0;
  if (bins.length === 0 || count === 0) {
    return "No open cards with a created date on the board.";
  }
  const medianDays =
    typeof payload.medianDays === "number" ? payload.medianDays : null;
  const oldest = [...bins].reverse().find((b) => (Number(b.n) || 0) > 0);
  return (
    `${plural(count, "open card")}. Median age ${days(medianDays)}.` +
    (oldest ? ` Oldest: ${oldest.label}, ${Number(oldest.n) || 0}.` : "")
  );
}

/**
 * @param {AgePayload} payload
 * @returns {ChartTable}
 */
export function ageTable(payload) {
  return {
    columns: ["Age", "Cards"],
    rows: (payload.bins ?? []).map((b) => [b.label, Number(b.n) || 0]),
  };
}

// ── Periods ─────────────────────────────────────────────────────────────────

const DAY_MS = 86400000;

/**
 * Start of the UTC week (Monday) or calendar month that contains `ms`.
 * @param {number} ms
 * @param {"weekly" | "monthly"} granularity
 */
export function periodStartOf(ms, granularity) {
  const d = new Date(ms);
  if (granularity === "monthly") {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return midnight - ((d.getUTCDay() + 6) % 7) * DAY_MS;
}

/**
 * Start of the period after the one starting at `ms`.
 * @param {number} ms
 * @param {"weekly" | "monthly"} granularity
 */
export function nextPeriodStart(ms, granularity) {
  if (granularity === "monthly") {
    const d = new Date(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  return ms + 7 * DAY_MS;
}

/**
 * Every period from `fromMs` to `toMs` (or the first to the last bucket), with
 * 0 for periods that have no bucket. The server only sends periods with data.
 * @param {{ t: string, n: number }[]} buckets
 * @param {"weekly" | "monthly"} granularity
 * @param {{ fromMs?: number, toMs?: number }} [range]
 * @returns {{ t: string, n: number }[]}
 */
export function fillPeriods(buckets, granularity, range = {}) {
  /** @type {Map<number, number>} */
  const counts = new Map();
  for (const b of buckets) {
    const ms = Date.parse(b.t);
    if (!Number.isFinite(ms)) continue;
    const k = periodStartOf(ms, granularity);
    counts.set(k, (counts.get(k) ?? 0) + (Number(b.n) || 0));
  }
  const starts = [...counts.keys()];
  const from = range.fromMs ?? (starts.length ? Math.min(...starts) : null);
  const to = range.toMs ?? (starts.length ? Math.max(...starts) : null);
  if (from == null || to == null) return [];
  const out = [];
  for (
    let t = periodStartOf(from, granularity);
    t <= to && out.length < 5000;
    t = nextPeriodStart(t, granularity)
  ) {
    out.push({ t: new Date(t).toISOString(), n: counts.get(t) ?? 0 });
  }
  return out;
}

/**
 * Trailing mean over `window` values; null until there are `window` values.
 * @param {number[]} values
 * @param {number} window
 * @returns {(number | null)[]}
 */
export function rollingMean(values, window) {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= window) sum -= values[i - window];
    return i >= window - 1 ? sum / window : null;
  });
}

/** Periods in the rolling average on the Completions chart. */
export const ROLLING_WINDOW = 4;

// ── Arrivals vs. completions ────────────────────────────────────────────────

/**
 * Cards created and closed per period, over every period either covers.
 * @param {{ t: string, n: number }[]} arrivals
 * @param {{ t: string, n: number }[]} completions
 * @param {"weekly" | "monthly"} granularity
 * @returns {{ t: string, arrived: number, closed: number }[]}
 */
export function arrivalsVsCompletions(arrivals, completions, granularity) {
  const all = [...arrivals, ...completions]
    .map((b) => Date.parse(b.t))
    .filter(Number.isFinite);
  if (all.length === 0) return [];
  const range = { fromMs: Math.min(...all), toMs: Math.max(...all) };
  const a = fillPeriods(arrivals, granularity, range);
  const c = fillPeriods(completions, granularity, range);
  return a.map((row, i) => ({ t: row.t, arrived: row.n, closed: c[i]?.n ?? 0 }));
}

/**
 * @param {{ t: string, arrived: number, closed: number }[]} rows
 * @param {"weekly" | "monthly"} granularity
 */
export function arrivalsSummary(rows, granularity) {
  if (rows.length === 0) return "No cards created or closed yet.";
  const unit = granularity === "monthly" ? "month" : "week";
  const arrived = rows.reduce((s, r) => s + r.arrived, 0);
  const closed = rows.reduce((s, r) => s + r.closed, 0);
  const net = arrived - closed;
  const trend =
    net > 0
      ? `open work grew by ${net}`
      : net < 0
        ? `open work shrank by ${-net}`
        : "open work stayed level";
  return `Over ${plural(rows.length, unit)}, ${plural(arrived, "card")} arrived and ${closed} closed, so ${trend}.`;
}

/**
 * @param {{ t: string, arrived: number, closed: number }[]} rows
 * @param {DateLabel} periodLabel
 * @returns {ChartTable}
 */
export function arrivalsTable(rows, periodLabel) {
  return {
    columns: ["Period", "Arrived", "Closed", "Net"],
    rows: rows.map((r) => {
      const net = r.arrived - r.closed;
      return [periodLabel(r.t), r.arrived, r.closed, net > 0 ? `+${net}` : String(net)];
    }),
  };
}

// ── Work item ageing ────────────────────────────────────────────────────────

/**
 * @typedef {{ card: string, title: string, boardSlug?: string, columnIndex: number, ageDays: number }} AgeingCard
 * @typedef {{ index: number, label: string }} AgeingColumn
 */

/**
 * Where a card's age sits against cycle-time percentiles.
 * @param {number} ageDays
 * @param {{ median: number | null, p85: number | null }} stats
 * @returns {"over-p85" | "over-median" | "ok"}
 */
export function ageingBand(ageDays, stats) {
  if (stats.p85 != null && ageDays > stats.p85) return "over-p85";
  if (stats.median != null && ageDays > stats.median) return "over-median";
  return "ok";
}

/**
 * @param {AgeingCard[]} cards
 * @param {AgeingColumn[]} columns
 * @param {{ median: number | null, p85: number | null }} stats
 */
export function ageingSummary(cards, columns, stats) {
  if (cards.length === 0) return "No open cards with a created date on the board.";
  const colLabel = new Map(columns.map((c) => [c.index, c.label]));
  const oldest = cards.reduce((a, b) => (b.ageDays > a.ageDays ? b : a));
  const where = colLabel.get(oldest.columnIndex) ?? `column ${oldest.columnIndex}`;
  let text = `${plural(cards.length, "open card")}. Oldest: ${oldest.title || oldest.card}, ${days(oldest.ageDays)} in ${where}.`;
  if (stats.p85 != null) {
    const over = cards.filter((c) => c.ageDays > stats.p85).length;
    text += ` ${over} older than the 85th percentile cycle time (${days(stats.p85)}).`;
  }
  return text;
}

/**
 * Open cards, oldest first. The first cell links to the card.
 * @param {AgeingCard[]} cards
 * @param {AgeingColumn[]} columns
 * @param {(card: AgeingCard) => string} hrefFor
 * @returns {ChartTable}
 */
export function ageingTable(cards, columns, hrefFor) {
  const colLabel = new Map(columns.map((c) => [c.index, c.label]));
  return {
    columns: ["Card", "Column", "Age (days)"],
    rows: [...cards]
      .sort((a, b) => b.ageDays - a.ageDays)
      .map((c) => [
        { text: c.title || c.card, href: hrefFor(c) },
        colLabel.get(c.columnIndex) ?? `Column ${c.columnIndex}`,
        c.ageDays.toFixed(1),
      ]),
  };
}

// ── Cycle time distribution ─────────────────────────────────────────────────

/**
 * Equal-width bins from 0, about `maxBins` of them, in steps of 1, 2 or 5 ×
 * 10ⁿ days.
 * @param {number[]} values
 * @param {number} [maxBins]
 * @returns {{ lo: number, hi: number, n: number }[]}
 */
export function histogramBins(values, maxBins = 12) {
  const vals = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (vals.length === 0) return [];
  const max = Math.max(...vals);
  const raw = Math.max(max, 1e-9) / maxBins;
  const p = 10 ** Math.floor(Math.log10(raw));
  const width = [1, 2, 5, 10].map((m) => m * p).find((w) => w >= raw) ?? 10 * p;
  const count = Math.max(1, Math.floor(max / width) + 1);
  const bins = Array.from({ length: count }, (_, i) => ({
    lo: Number((i * width).toPrecision(12)),
    hi: Number(((i + 1) * width).toPrecision(12)),
    n: 0,
  }));
  for (const v of vals) bins[Math.min(count - 1, Math.floor(v / width))].n++;
  return bins;
}

/** @param {number} v */
const binNum = (v) => (Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2))));

/** @param {{ lo: number, hi: number }} b */
export const binLabel = (b) => `${binNum(b.lo)}–${binNum(b.hi)} d`;

/**
 * @param {{ lo: number, hi: number, n: number }[]} bins
 */
export function cycleHistogramSummary(bins) {
  const total = bins.reduce((s, b) => s + b.n, 0);
  if (total === 0) return "No cards with both created and close dates.";
  const top = bins.reduce((a, b) => (b.n > a.n ? b : a));
  return `${plural(total, "card")} closed. Most common: ${binLabel(top)}, ${top.n} ${top.n === 1 ? "card" : "cards"}.`;
}

/**
 * @param {{ lo: number, hi: number, n: number }[]} bins
 * @returns {ChartTable}
 */
export function cycleHistogramTable(bins) {
  const total = bins.reduce((s, b) => s + b.n, 0);
  let running = 0;
  return {
    columns: ["Cycle time", "Cards", "Closed within (%)"],
    rows: bins.map((b) => {
      running += b.n;
      return [binLabel(b), b.n, total ? Math.round((100 * running) / total) : 0];
    }),
  };
}

// ── Forecast ────────────────────────────────────────────────────────────────

/** Fewest complete weeks of history the forecast will use. */
export const MIN_WEEKS_FOR_FORECAST = 6;
/** Most recent complete weeks the forecast samples from. */
export const FORECAST_HISTORY_WEEKS = 26;
/** Monte Carlo trials per forecast. */
export const FORECAST_TRIALS = 10000;
/** A "when" trial gives up after this many weeks. */
const FORECAST_MAX_WEEKS = 520;

/**
 * Cards closed in each complete week, oldest first: from the first week with
 * a completion (or {@link FORECAST_HISTORY_WEEKS} weeks back, if later) to
 * last week. The current week is left out because it is not over.
 * @param {{ t: string, n: number }[]} weeklyBuckets
 * @param {number} nowMs
 * @returns {number[]}
 */
export function weeklyThroughputSamples(weeklyBuckets, nowMs) {
  const lastWeek = periodStartOf(nowMs, "weekly") - 7 * DAY_MS;
  const starts = weeklyBuckets
    .filter((b) => (Number(b.n) || 0) > 0)
    .map((b) => periodStartOf(Date.parse(b.t), "weekly"))
    .filter((ms) => Number.isFinite(ms) && ms <= lastWeek);
  if (starts.length === 0) return [];
  const fromMs = Math.max(
    Math.min(...starts),
    lastWeek - (FORECAST_HISTORY_WEEKS - 1) * 7 * DAY_MS
  );
  return fillPeriods(weeklyBuckets, "weekly", { fromMs, toMs: lastWeek }).map((b) => b.n);
}

/**
 * Why the history is too thin to forecast from, or null when it will do.
 * @param {number[]} samples
 */
export function forecastUnavailableReason(samples) {
  if (samples.length < MIN_WEEKS_FOR_FORECAST) {
    return `A forecast needs at least ${MIN_WEEKS_FOR_FORECAST} complete weeks of completions; this board has ${samples.length}.`;
  }
  if (!samples.some((n) => n > 0)) {
    return "No cards were closed in the weeks the forecast samples from.";
  }
  return null;
}

/**
 * Small seeded generator (mulberry32), so a forecast is the same each time
 * it is drawn from the same history.
 * @param {number} seed
 */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {number[]} values */
function seedFrom(values) {
  let h = 2166136261;
  for (const v of values) {
    h ^= v + 0x9e3779b9;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Weeks needed to finish `remaining` cards, replaying past weeks at random.
 * `p50` / `p85` / `p95`: weeks within which that share of trials finished;
 * `weeks` counts trials by the week they finished in.
 * @param {number[]} samples cards closed per past week
 * @param {number} remaining
 * @param {{ trials?: number }} [opts]
 * @returns {{ p50: number, p85: number, p95: number, weeks: Map<number, number>, trials: number, tooLong: number }}
 */
export function forecastWhen(samples, remaining, opts = {}) {
  const trials = opts.trials ?? FORECAST_TRIALS;
  const rand = seededRandom(seedFrom([...samples, remaining, 1]));
  /** @type {number[]} */
  const results = [];
  /** @type {Map<number, number>} */
  const weeks = new Map();
  let tooLong = 0;
  for (let i = 0; i < trials; i++) {
    let done = 0;
    let w = 0;
    while (done < remaining && w < FORECAST_MAX_WEEKS) {
      done += samples[Math.floor(rand() * samples.length)];
      w++;
    }
    if (done < remaining) tooLong++;
    results.push(w);
    weeks.set(w, (weeks.get(w) ?? 0) + 1);
  }
  return {
    p50: /** @type {number} */ (percentileNearestRank(results, 50)),
    p85: /** @type {number} */ (percentileNearestRank(results, 85)),
    p95: /** @type {number} */ (percentileNearestRank(results, 95)),
    weeks,
    trials,
    tooLong,
  };
}

/**
 * Cards finished in the next `weeks` weeks. `p85` is the count reached in at
 * least 85% of trials (so "85% likely to finish at least p85 cards").
 * @param {number[]} samples
 * @param {number} weeks
 * @param {{ trials?: number }} [opts]
 * @returns {{ p50: number, p85: number, p95: number }}
 */
export function forecastHowMany(samples, weeks, opts = {}) {
  const trials = opts.trials ?? FORECAST_TRIALS;
  const rand = seededRandom(seedFrom([...samples, weeks, 2]));
  /** @type {number[]} */
  const totals = [];
  for (let i = 0; i < trials; i++) {
    let done = 0;
    for (let w = 0; w < weeks; w++) done += samples[Math.floor(rand() * samples.length)];
    totals.push(done);
  }
  return {
    p50: /** @type {number} */ (percentileNearestRank(totals, 50)),
    p85: /** @type {number} */ (percentileNearestRank(totals, 15)),
    p95: /** @type {number} */ (percentileNearestRank(totals, 5)),
  };
}

/**
 * @param {number[]} samples
 * @param {number} remaining
 * @param {ReturnType<typeof forecastWhen>} when
 * @param {number} horizon weeks
 * @param {ReturnType<typeof forecastHowMany>} howMany
 * @param {(weeks: number) => string} dateIn date `weeks` weeks from now
 */
export function forecastSummary(samples, remaining, when, horizon, howMany, dateIn) {
  const lo = Math.min(...samples);
  const hi = Math.max(...samples);
  const basis = `Based on the last ${plural(samples.length, "week")} of completions (${lo}–${hi} a week).`;
  const finish =
    when.tooLong > when.trials * 0.05
      ? `${plural(remaining, "card")}: at the current pace, more than 5% of trials take over 10 years.`
      : `${plural(remaining, "card")}: 50% likely done by ${dateIn(when.p50)}, 85% by ${dateIn(when.p85)}, 95% by ${dateIn(when.p95)}.`;
  const next = `Next ${plural(horizon, "week")}: 85% likely to finish at least ${howMany.p85} (50%: ${howMany.p50}).`;
  return `${basis} ${finish} ${next}`;
}

/**
 * Share of trials finishing in each week.
 * @param {ReturnType<typeof forecastWhen>} when
 * @param {(weeks: number) => string} dateIn
 * @returns {ChartTable}
 */
export function forecastTable(when, dateIn) {
  let running = 0;
  return {
    columns: ["Done by", "Trials (%)", "Done by then (%)"],
    rows: [...when.weeks.entries()]
      .sort(([a], [b]) => a - b)
      .map(([w, n]) => {
        running += n;
        return [
          dateIn(w),
          Number(((100 * n) / when.trials).toFixed(1)),
          Math.round((100 * running) / when.trials),
        ];
      }),
  };
}
