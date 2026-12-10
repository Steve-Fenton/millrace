import { createFlowNavMenu } from "../ui/menu.js";
import { createMillraceBrandMark } from "../ui/brandMark.js";
import { setFlowDocumentTitle } from "../ui/documentTitle.js";
import { isCalendarDate, parseBoardIni } from "../models/boardModel.js";
import { enrichAggregateBoardModel } from "../models/aggregateBoard.js";
import {
  fetchBoardIni,
  fetchLocalUserProfile,
  patchLocalUserChartsGranularity,
  updateBoardDefinition,
} from "../client.js";
import { serializeBoardIniFromModel } from "../ini/boardIni.js";
import { boardSlugFrom } from "../html/slug.js";
import {
  createBoardTitlePicker,
  resolveActiveBoardSelection,
  writeStoredActiveBoardSlug,
} from "../ui/boardSelector.js";
import { escapeHtml } from "../html/escape.js";
import { initFlowTheme } from "../ui/applyTheme.js";
import {
  ageSummary,
  ageTable,
  columnStackSummary,
  columnStackTable,
  completionsSummary,
  cumulativeFlowSummary,
  cycleTimeStats,
  cycleTimeSummary,
  median,
  stackTable,
  swimlaneCompletionsSummary,
  ageingBand,
  ageingSummary,
  ageingTable,
  arrivalsSummary,
  arrivalsTable,
  arrivalsVsCompletions,
  binLabel,
  FORECAST_HISTORY_WEEKS,
  FORECAST_TRIALS,
  cycleHistogramSummary,
  cycleHistogramTable,
  fillPeriods,
  forecastHowMany,
  forecastSummary,
  forecastTable,
  forecastUnavailableReason,
  forecastWhen,
  histogramBins,
  rollingMean,
  ROLLING_WINDOW,
  weeklyThroughputSamples,
} from "../models/chartData.js";
import {
  CHARTS_FILTERS_PANEL_ID,
  createCollapsibleFiltersPanel,
} from "../ui/boardFiltersPanel.js";

/**
 * Observable Plot, loaded by charts/index.html from the npm package's browser
 * build (it sets `window.Plot`).
 * @type {typeof import("@observablehq/plot")}
 */
const Plot = /** @type {any} */ (globalThis).Plot;

const NO_STORE = /** @type {const} */ ({ cache: "no-store" });

/** @typedef {"weekly" | "monthly"} Granularity */

/** @type {boolean} */
let chartsFiltersOpen = false;

/**
 * @param {string} iso
 * @param {Granularity} granularity
 */
function formatBucketLabel(iso, granularity) {
  const d = new Date(iso);
  if (granularity === "monthly") {
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short" });
  }
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** @param {string} iso */
function formatCloseDateLabel(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * One closed card on the cycle time chart; `card`, `title` and `boardSlug`
 * say which card, so the chart can link to it.
 * @typedef {{ closed?: string, t?: string, bucket?: string, d: number, card?: string, title?: string, source?: string, boardSlug?: string }} CyclePoint
 */

/**
 * @param {{ closed?: string, t?: string, bucket?: string, d: number }} p
 */
function cyclePointClosedMs(p) {
  if (typeof p.closed === "string") return Date.parse(p.closed);
  return Date.parse(p.t ?? "");
}

/**
 * @param {{ closed?: string, t?: string, bucket?: string, d: number }} p
 */
function cyclePointBucketKey(p) {
  if (typeof p.bucket === "string") return p.bucket;
  return p.t ?? "";
}

/**
 * One time range for every time chart, so they line up. Covers the whole of
 * each bucket's period (a weekly bucket spans seven days) and every close
 * date, plus a little padding.
 * @param {Granularity} granularity
 * @param {{ t: string }[]} buckets
 * @param {{ closed?: string, t?: string, bucket?: string, d: number }[]} cyclePoints
 * @returns {{ tLo: number, tHi: number }}
 */
function sharedTimeDomain(granularity, buckets, cyclePoints) {
  const ts = [];
  for (const b of buckets) {
    const start = Date.parse(b.t);
    if (!Number.isFinite(start)) continue;
    ts.push(start, bucketEnd(b.t, granularity).getTime());
  }
  for (const p of cyclePoints) {
    const ms = cyclePointClosedMs(p);
    if (Number.isFinite(ms)) ts.push(ms);
  }
  if (ts.length === 0) {
    const n = Date.now();
    return { tLo: n - 30 * 86400000, tHi: n + 86400000 };
  }
  const tMin = Math.min(...ts);
  let tMax = Math.max(...ts);
  if (!(tMax > tMin)) {
    tMax = tMin + 86400000;
  }
  const span = tMax - tMin;
  return { tLo: tMin - span * 0.03, tHi: tMax + span * 0.03 };
}

/**
 * GET a chart API as JSON. Throws with the server's message on failure, so
 * that chart shows the error and the others still draw.
 * @param {string} path e.g. "/api/completion-buckets"
 * @param {Record<string, string>} params
 * @returns {Promise<Record<string, unknown>>}
 */
async function fetchChartJson(path, params) {
  const res = await fetch(`${path}?${new URLSearchParams(params)}`, NO_STORE);
  const ct = res.headers.get("content-type") ?? "";
  /** @type {Record<string, unknown>} */
  let data = {};
  if (ct.includes("application/json")) {
    try {
      data = await res.json();
    } catch {
      data = {};
    }
  } else {
    await res.text().catch(() => {});
  }
  if (!res.ok) {
    const msg =
      typeof data.message === "string" && data.message.trim()
        ? data.message.trim()
        : res.statusText || "Request failed";
    throw new Error(msg);
  }
  return data;
}

/** @param {string} boardSlug @param {string} granularity */
const fetchCompletionBuckets = (boardSlug, granularity) =>
  fetchChartJson("/api/completion-buckets", { boardSlug, granularity });
/** @param {string} boardSlug @param {string} granularity */
const fetchArrivalBuckets = (boardSlug, granularity) =>
  fetchChartJson("/api/arrival-buckets", { boardSlug, granularity });
/** @param {string} boardSlug @param {string} granularity */
const fetchCycleTimeScatter = (boardSlug, granularity) =>
  fetchChartJson("/api/cycle-time-scatter", { boardSlug, granularity });
/** @param {string} boardSlug @param {string} granularity */
const fetchCompletionSwimlaneStack = (boardSlug, granularity) =>
  fetchChartJson("/api/completion-swimlane-stack", { boardSlug, granularity });
/** @param {string} boardSlug @param {string} granularity */
const fetchCumulativeFlowStack = (boardSlug, granularity) =>
  fetchChartJson("/api/cumulative-flow-stack", { boardSlug, granularity });
/** @param {string} boardSlug */
const fetchColumnSwimlaneStack = (boardSlug) =>
  fetchChartJson("/api/column-swimlane-stack", { boardSlug });
/** @param {string} boardSlug */
const fetchCardAgeDistribution = (boardSlug) =>
  fetchChartJson("/api/card-age-distribution", { boardSlug });

/**
 * Original high-contrast chart series palette.
 * @param {number} i
 * @param {number} n
 */
function swimlaneStackFill(i, n) {
  const hue = ((i * 47) % 360) + (n > 1 ? 0 : 200);
  const sat = n <= 1 ? 45 : 52;
  const light = 48 - (i % 3) * 4;
  return `hsl(${hue} ${sat}% ${light}%)`;
}

/**
 * Bottom-to-top stack order for cumulative flow: done at the base, earliest
 * workflow column at the top (work flows downward through the stack).
 * @param {{ key: string, label: string, index: number }[]} logicalSeries
 */
function cumulativeFlowStackSeries(logicalSeries) {
  const done = logicalSeries.find((s) => s.key === "done");
  const wip = logicalSeries.filter((s) => s.key !== "done");
  const wipNearDoneToEarliest = [...wip].reverse();
  return done ? [done, ...wipNearDoneToEarliest] : wipNearDoneToEarliest;
}

/**
 * Settings every chart shares: size, margins and theme-aware styling.
 * The left margin fits the widest y tick label and no more, so the axis
 * lines up with the card's title and text; the right margin is small for
 * the same reason.
 * @param {{ width: number, height: number }} size
 * @param {string} ariaLabel
 * @param {{ ticks: number[], tickFormat: (v: number) => string }} y
 */
function plotFrame(size, ariaLabel, y) {
  const widest = Math.max(1, ...y.ticks.map((v) => y.tickFormat(v).length));
  return {
    width: size.width,
    height: size.height,
    marginTop: 28,
    marginRight: 8,
    marginBottom: 48,
    // tick (6px) + gap (3px) + about 7px a character at 12px
    marginLeft: Math.round(9 + 7 * widest + 2),
    ariaLabel,
    style: {
      background: "transparent",
      color: "var(--text-muted)",
      fontFamily: "inherit",
      fontSize: "12px",
      overflow: "visible",
    },
  };
}

/** @param {SVGElement | HTMLElement} el */
function finishPlot(el) {
  el.classList.add("charts-plot");
  return el;
}

/** @param {string} text */
function plotEmpty(text) {
  const empty = document.createElement("p");
  empty.className = "charts-empty-label charts-plot-empty";
  empty.textContent = text;
  return empty;
}

/**
 * Time x axis over the shared domain, so the time charts line up.
 * @param {{ tLo: number, tHi: number }} timeDomain
 * @param {number} width
 * @param {string} label
 */
function timeAxis(timeDomain, width, label) {
  return {
    type: "utc",
    domain: [new Date(timeDomain.tLo), new Date(timeDomain.tHi)],
    ticks: Math.max(2, Math.floor(width / 120)),
    label,
    labelAnchor: "center",
    labelArrow: "none",
  };
}

/**
 * Ticks from 0 to the first one at or above `max`, in steps of 1, 2 or 5 ×
 * 10ⁿ, about one per 40px of height.
 * @param {number} max
 * @param {number} height
 * @param {boolean} wholeNumbers no fractional steps (counts)
 */
function niceTicks(max, height, wholeNumbers) {
  const top0 = max > 0 ? max : 1;
  const want = Math.max(2, Math.floor((height - 76) / 40));
  const raw = top0 / want;
  const p = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 5, 10].map((m) => m * p).find((v) => v >= raw) ?? 10 * p;
  if (wholeNumbers) step = Math.max(1, step);
  const top = Math.ceil(top0 / step - 1e-9) * step;
  const decimals = step < 1 ? Math.ceil(-Math.log10(step) - 1e-9) : 0;
  const ticks = [];
  for (let i = 0; i * step <= top + step / 2; i++) {
    ticks.push(Number((i * step).toFixed(decimals)));
  }
  /** @param {number} v */
  const tickFormat = (v) => v.toFixed(decimals);
  return { domain: [0, ticks[ticks.length - 1]], ticks, tickFormat };
}

/**
 * Count y axis: whole-number ticks from 0.
 * @param {number} max
 * @param {number} height
 * @param {string} label
 */
function countAxis(max, height, label) {
  return {
    ...niceTicks(max, height, true),
    grid: true,
    label,
    labelArrow: "none",
  };
}

/** @param {unknown[]} domain @param {number} width px per band */
const slotWidth = (domain, width) => (width - 60) / Math.max(1, domain.length);

/**
 * Characters of a band label that fit its slot (about 7px each).
 * @param {unknown[]} domain
 * @param {number} width
 */
const charsPerSlot = (domain, width) =>
  Math.max(3, Math.floor((slotWidth(domain, width) - 6) / 7));

/**
 * Every `n`th value, so tick labels do not collide.
 * @template T
 * @param {T[]} values
 * @param {number} n
 */
const everyNth = (values, n) => values.filter((_, i) => i % Math.max(1, n) === 0);

/**
 * Band x axis whose bars are at most `maxBar` px wide.
 * @param {string[]} domain
 * @param {number} width
 * @param {number} maxBar
 */
function bandPadding(domain, width, maxBar) {
  const slot = (width - 60) / Math.max(1, domain.length);
  return clamp(1 - maxBar / slot, 0.3, 0.9);
}

/**
 * End of a UTC bucket that starts at `iso`.
 * @param {string} iso
 * @param {Granularity} granularity
 */
function bucketEnd(iso, granularity) {
  const d = new Date(iso);
  if (granularity === "monthly") {
    return new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    );
  }
  return new Date(d.getTime() + 7 * 86400000);
}

/**
 * @param {string} iso
 * @param {Granularity} granularity
 */
function periodLabel(iso, granularity) {
  const label = formatBucketLabel(iso, granularity);
  return granularity === "weekly" ? `Week of ${label}` : label;
}

/** @param {number} n @param {string} noun */
const plural = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** @param {string} text @param {number} max */
const truncate = (text, max) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/**
 * Hover crosshair plus a tip listing every series for the nearest period.
 * @param {{ t: Date, total: number, title: string }[]} totals
 */
function periodTipMarks(totals) {
  return [
    Plot.ruleX(
      totals,
      Plot.pointerX({ x: "t", stroke: "var(--text-muted)", strokeOpacity: 0.5 })
    ),
    Plot.tip(totals, Plot.pointerX({ x: "t", y: "total", title: "title" })),
  ];
}

/**
 * @typedef {import("../models/boardModel.js").ChartMarkerDef} ChartMarker
 */

/**
 * Dated markers (releases, team changes) on a time chart: a dashed rule and a
 * short label at the top. Markers outside the chart's dates are left out.
 * @param {ChartMarker[]} markers
 * @param {{ tLo: number, tHi: number }} timeDomain
 */
function markerMarks(markers, timeDomain) {
  const shown = markers
    .map((m) => ({ ...m, at: new Date(`${m.date}T00:00:00Z`) }))
    .filter((m) => m.at.getTime() >= timeDomain.tLo && m.at.getTime() <= timeDomain.tHi);
  if (shown.length === 0) return [];
  return [
    Plot.ruleX(shown, {
      x: "at",
      stroke: "var(--text-muted)",
      strokeOpacity: 0.75,
      strokeDasharray: "3 3",
    }),
    Plot.text(shown, {
      x: "at",
      text: (m) => truncate(m.label, 18),
      title: (m) => `${m.label} (${formatCloseDateLabel(m.at.toISOString())})`,
      frameAnchor: "top",
      textAnchor: "start",
      lineAnchor: "top",
      dx: 3,
      dy: 2,
      fontSize: 11,
      fill: "var(--text-muted)",
      stroke: "var(--bg)",
      strokeWidth: 3,
      paintOrder: "stroke",
    }),
  ];
}

/**
 * The markers a summary should mention, in the reader's date format.
 * @param {ChartMarker[]} markers
 */
function markerSentence(markers) {
  if (markers.length === 0) return "";
  return ` Markers: ${markers
    .map((m) => `${m.label} (${formatCloseDateLabel(`${m.date}T00:00:00Z`)})`)
    .join(", ")}.`;
}

/**
 * Horizontal median and 85th percentile lines, labelled in the right margin:
 * the median label under its line and the 85th percentile's over it, so the
 * two stay apart when the values are close; one merged label when equal.
 * @param {{ median: number | null, p85: number | null }} stats days
 * @returns {{ marks: unknown[], marginRight: number }}
 */
function referenceLineMarks(stats) {
  /** @type {{ y: number, label: string, dash: string, anchor: "top" | "bottom" }[]} */
  const references = [];
  const sameValue =
    stats.median != null &&
    stats.p85 != null &&
    stats.median.toFixed(1) === stats.p85.toFixed(1);
  if (sameValue) {
    references.push({
      y: /** @type {number} */ (stats.median),
      label: `50%, 85%: ${/** @type {number} */ (stats.median).toFixed(1)} d`,
      dash: "6 4",
      anchor: "bottom",
    });
  } else if (stats.median != null) {
    references.push({
      y: stats.median,
      label: `50%: ${stats.median.toFixed(1)} d`,
      dash: "2 3",
      anchor: "top",
    });
  }
  if (stats.p85 != null && !sameValue) {
    references.push({
      y: stats.p85,
      label: `85%: ${stats.p85.toFixed(1)} d`,
      dash: "6 4",
      anchor: "bottom",
    });
  }
  if (references.length === 0) return { marks: [], marginRight: 8 };
  return {
    // Room for the labels (about 7px a character) beside the plot.
    marginRight: 6 + 7 * Math.max(...references.map((r) => r.label.length)),
    marks: [
      ...references.map((r) =>
          Plot.ruleY([r], {
        y: "y",
        stroke: "var(--text)",
        strokeOpacity: 0.55,
        strokeWidth: 1.25,
        strokeDasharray: r.dash,
      })
        ),
      ...["top", "bottom"].map((anchor) =>
        Plot.text(
          references.filter((r) => r.anchor === anchor),
          {
            y: "y",
            text: "label",
            frameAnchor: "right",
            textAnchor: "start",
            lineAnchor: anchor,
            dx: 6,
            dy: anchor === "top" ? 2 : -2,
            fill: "var(--text)",
          }
        )
      ),
    ],
  };
}

/**
 * Completions per period, one bar per bucket.
 * @param {{ t: string, n: number }[]} buckets
 * @param {Granularity} granularity
 * @param {{ tLo: number, tHi: number }} timeDomain
 * @param {{ width: number, height: number }} size
 */
function renderCompletionsPlot(buckets, granularity, timeDomain, size, markers) {
  if (buckets.length === 0) {
    return plotEmpty("No completions with a close date yet.");
  }
  const filled = fillPeriods(buckets, granularity);
  const avg = rollingMean(
    filled.map((b) => b.n),
    ROLLING_WINDOW
  );
  const bars = filled.map((b, i) => {
    const start = new Date(b.t);
    const end = bucketEnd(b.t, granularity);
    return {
      start,
      end,
      mid: new Date((start.getTime() + end.getTime()) / 2),
      n: b.n,
      avg: avg[i],
      t: b.t,
    };
  });
  const unit = granularity === "monthly" ? "month" : "week";
  const max = Math.max(...bars.map((b) => b.n));
  const y = countAxis(max, size.height, "Completions");
  return finishPlot(
    Plot.plot({
      ...plotFrame(size, `Completions per ${granularity} period (UTC buckets)`, y),
      x: timeAxis(timeDomain, size.width, "Close period (UTC)"),
      y,
      marks: [
        Plot.rectY(bars, {
          x1: "start",
          x2: "end",
          y: "n",
          insetLeft: 1,
          insetRight: 1,
          clip: true,
          fill: "var(--accent-solid)",
        }),
        Plot.ruleY([0], { stroke: "var(--border)" }),
        Plot.lineY(
          bars.filter((b) => b.avg != null),
          {
            x: "mid",
            y: "avg",
            stroke: "var(--text)",
            strokeOpacity: 0.75,
            strokeWidth: 2,
            curve: "monotone-x",
            clip: true,
          }
        ),
        ...markerMarks(markers, timeDomain),
        Plot.tip(
          bars,
          Plot.pointerX({
            x: "mid",
            y: "n",
            title: (b) =>
              [
                periodLabel(b.t, granularity),
                `${plural(b.n, "card")} closed`,
                b.avg != null
                  ? `${ROLLING_WINDOW}-${unit} average: ${b.avg.toFixed(1)}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n"),
          })
        ),
      ],
    })
  );
}

/**
 * Stacked areas per period (completions by swimlane, cumulative flow).
 * @param {Record<string, unknown>} stackPayload
 * @param {Granularity} granularity
 * @param {{ tLo: number, tHi: number }} timeDomain
 * @param {{ width: number, height: number }} size
 * @param {{ ariaLabel: string, xLabel: string, yLabel: string, emptyLabel: string, stackSeries?: { key: string, label: string }[], hidden?: Set<string>, markers?: ChartMarker[] }} opts
 *   `stackSeries` is the bottom-to-top order; colours follow `stackPayload.series`.
 *   `hidden` series (switched off in the legend) are left out of the stack.
 */
function renderStackedAreaPlot(stackPayload, granularity, timeDomain, size, opts) {
  const series = Array.isArray(stackPayload.series)
    ? /** @type {{ key: string, label: string }[]} */ (stackPayload.series)
    : [];
  const buckets = Array.isArray(stackPayload.buckets)
    ? /** @type {{ t: string, counts: Record<string, number> }[]} */ (
        stackPayload.buckets
      )
    : [];
  if (buckets.length === 0 || series.length === 0) {
    return plotEmpty(opts.emptyLabel);
  }
  const stackSeries = (opts.stackSeries ?? series).filter(
    (s) => !opts.hidden?.has(s.key)
  );
  const stackKeys = stackSeries.map((s) => s.key);
  /** @param {{ counts?: Record<string, number> }} b @param {string} key */
  const count = (b, key) => Number(b.counts?.[key] ?? 0) || 0;

  const rows = buckets.flatMap((b) =>
    stackSeries.map((s) => ({
      t: new Date(b.t),
      end: bucketEnd(b.t, granularity),
      key: s.key,
      n: count(b, s.key),
    }))
  );
  const totals = buckets.map((b) => ({
    t: new Date(b.t),
    total: stackSeries.reduce((sum, s) => sum + count(b, s.key), 0),
    title: [
      periodLabel(b.t, granularity),
      ...[...stackSeries].reverse().map((s) => `${s.label}: ${count(b, s.key)}`),
    ].join("\n"),
  }));
  const max = Math.max(...totals.map((r) => r.total));

  const shape = {
    y: "n",
    fill: "key",
    order: stackKeys,
    fillOpacity: 0.9,
    stroke: "var(--white-border)",
    strokeWidth: 0.75,
    clip: true,
  };
  const y = countAxis(max, size.height, opts.yLabel);
  const layers =
    buckets.length === 1
      ? Plot.rectY(rows, { ...shape, x1: "t", x2: "end", insetLeft: 1, insetRight: 1 })
      : Plot.areaY(rows, { ...shape, x: "t" });

  return finishPlot(
    Plot.plot({
      ...plotFrame(size, opts.ariaLabel, y),
      x: timeAxis(timeDomain, size.width, opts.xLabel),
      y,
      color: {
        domain: series.map((s) => s.key),
        range: series.map((_, i) => swimlaneStackFill(i, series.length)),
      },
      marks: [
        layers,
        Plot.ruleY([0], { stroke: "var(--border)" }),
        ...markerMarks(opts.markers ?? [], timeDomain),
        ...periodTipMarks(totals),
      ],
    })
  );
}

/**
 * Open cards per column, stacked by swimlane.
 * @param {Record<string, unknown>} stackPayload
 * @param {{ width: number, height: number }} size
 */
function renderColumnStackPlot(stackPayload, size, hidden = new Set()) {
  const allSeries = Array.isArray(stackPayload.series)
    ? /** @type {{ key: string, label: string }[]} */ (stackPayload.series)
    : [];
  const series = allSeries.filter((s) => !hidden.has(s.key));
  const columns = Array.isArray(stackPayload.columns)
    ? /** @type {{ key: string, label: string, counts: Record<string, number> }[]} */ (
        stackPayload.columns
      )
    : [];
  /** @param {{ counts?: Record<string, number> }} col @param {string} key */
  const count = (col, key) => Number(col.counts?.[key] ?? 0) || 0;
  const max = Math.max(
    0,
    ...columns.map((col) => series.reduce((sum, s) => sum + count(col, s.key), 0))
  );
  if (columns.length === 0 || max === 0) {
    return plotEmpty("No open cards on the board.");
  }
  const rows = columns.flatMap((col) =>
    series
      .map((s) => ({
        col: col.key,
        colLabel: col.label,
        key: s.key,
        label: s.label,
        n: count(col, s.key),
      }))
      .filter((r) => r.n > 0)
  );
  const colKeys = columns.map((c) => c.key);
  const labelOf = new Map(columns.map((c) => [c.key, c.label]));
  const y = countAxis(max, size.height, "Cards");
  return finishPlot(
    Plot.plot({
      ...plotFrame(size, "Open cards per column stacked by swimlane", y),
      marginBottom: 32,
      x: {
        type: "band",
        domain: colKeys,
        padding: bandPadding(colKeys, size.width, 64),
        tickFormat: (k) =>
          truncate(labelOf.get(k) ?? String(k), charsPerSlot(colKeys, size.width)),
        tickSize: 0,
        label: null,
      },
      y,
      color: {
        domain: allSeries.map((s) => s.key),
        range: allSeries.map((_, i) => swimlaneStackFill(i, allSeries.length)),
      },
      marks: [
        Plot.barY(rows, {
          x: "col",
          y: "n",
          fill: "key",
          order: series.map((s) => s.key),
          fillOpacity: 0.9,
          stroke: "var(--white-border)",
          strokeWidth: 0.75,
          title: (r) => `${r.colLabel}\n${r.label}: ${r.n}`,
          tip: true,
        }),
        Plot.ruleY([0], { stroke: "var(--border)" }),
      ],
    })
  );
}

/**
 * Histogram of open card age, one bar per server-side bin.
 * @param {Record<string, unknown>} distPayload
 * @param {{ width: number, height: number }} size
 */
function renderAgeDistributionPlot(distPayload, size) {
  const bins = Array.isArray(distPayload.bins)
    ? /** @type {{ lo: number, hi: number, n: number, label: string }[]} */ (
        distPayload.bins
      ).map((b) => ({ label: String(b.label), n: Number(b.n) || 0 }))
    : [];
  if (bins.length === 0) {
    return plotEmpty("No open cards with a created date on the board.");
  }
  const labels = bins.map((b) => b.label);
  const y = countAxis(Math.max(...bins.map((b) => b.n)), size.height, "Cards");
  return finishPlot(
    Plot.plot({
      ...plotFrame(size, "Distribution of open card age in days since created", y),
      x: {
        type: "band",
        domain: labels,
        padding: bandPadding(labels, size.width, 56),
        ticks: everyNth(labels, Math.ceil(64 / slotWidth(labels, size.width))),
        tickFormat: (l) => truncate(l, 10),
        tickSize: 0,
        label: "Age (days, UTC)",
        labelAnchor: "center",
        labelArrow: "none",
      },
      y,
      marks: [
        Plot.barY(bins, {
          x: "label",
          y: "n",
          fill: "hsl(210 55% 52%)",
          fillOpacity: 0.88,
          title: (b) => `${b.label}\n${plural(b.n, "card")}`,
          tip: true,
        }),
        Plot.ruleY([0], { stroke: "var(--border)" }),
      ],
    })
  );
}

/**
 * Colour key for a stacked chart. With `toggle`, each entry is a button that
 * hides or shows its series; the last one showing cannot be hidden.
 * @param {Record<string, unknown>} stackPayload
 * @param {{ hidden: Set<string>, state: ChartState } | null} [toggle]
 */
function renderSwimlaneStackLegend(stackPayload, toggle = null) {
  const wrap = document.createElement("div");
  wrap.className = "charts-stack-legend";
  /** @param {{ counts?: Record<string, number> }} row */
  const anyCount = (row) =>
    Object.values(row.counts ?? {}).some((v) => (Number(v) || 0) > 0);
  const hasData = Array.isArray(stackPayload.columns)
    ? stackPayload.columns.some(anyCount)
    : Array.isArray(stackPayload.buckets) && stackPayload.buckets.length > 0;
  // No legend under an empty chart.
  const series =
    hasData && Array.isArray(stackPayload.series)
      ? /** @type {{ key: string, label: string }[]} */ (stackPayload.series)
      : [];
  const n = series.length;
  const toggles = toggle && n > 1 ? toggle : null;
  if (toggles) {
    wrap.classList.add("charts-stack-legend--toggles");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Show or hide series");
  }
  /** @type {{ el: HTMLElement, key: string }[]} */
  const items = [];
  for (let i = 0; i < series.length; i++) {
    const s = series[i];
    const row = document.createElement(toggles ? "button" : "span");
    row.className = "charts-stack-legend-item";
    const sw = document.createElement("span");
    sw.className = "charts-stack-swatch";
    sw.style.background = swimlaneStackFill(i, n);
    const lab = document.createElement("span");
    lab.textContent = s.label;
    row.append(sw, lab);
    if (toggles && row instanceof HTMLButtonElement) {
      row.type = "button";
      row.title = `Show or hide ${s.label}`;
      row.addEventListener("click", () => {
        if (toggles.hidden.has(s.key)) toggles.hidden.delete(s.key);
        else if (toggles.hidden.size < n - 1) toggles.hidden.add(s.key);
        toggles.state.changed();
      });
    }
    items.push({ el: row, key: s.key });
    wrap.append(row);
  }
  if (toggles) {
    const sync = () => {
      for (const { el, key } of items) {
        el.setAttribute("aria-pressed", String(!toggles.hidden.has(key)));
      }
    };
    sync();
    toggles.state.subscribe(() => {
      if (!wrap.isConnected) return false;
      sync();
      return true;
    });
  }
  return wrap;
}

/**
 * A static key for charts with fixed series (arrivals vs. completions,
 * ageing bands, the rolling average).
 * @param {{ label: string, color: string, shape?: "box" | "line" | "dot" }[]} entries
 */
function renderStaticLegend(entries) {
  const wrap = document.createElement("div");
  wrap.className = "charts-stack-legend";
  for (const e of entries) {
    const row = document.createElement("span");
    row.className = "charts-stack-legend-item";
    const sw = document.createElement("span");
    sw.className = `charts-stack-swatch charts-stack-swatch--${e.shape ?? "box"}`;
    sw.style.background = e.color;
    const lab = document.createElement("span");
    lab.textContent = e.label;
    row.append(sw, lab);
    wrap.append(row);
  }
  return wrap;
}

function fmtDays(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n.toFixed(2)} d`;
}

/**
 * Same expand icon as the card description editor (`editCard.js`).
 * @param {string} chartTitle
 */
function createChartExpandButton(chartTitle) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className =
    "flow-btn flow-btn-icon flow-description-expand-toggle charts-chart-expand-btn";
  btn.setAttribute("aria-label", `Expand chart: ${chartTitle}`);
  btn.title = "Expand chart";
  const expandIcon = document.createElement("span");
  expandIcon.className = "flow-description-expand-icon";
  expandIcon.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
  btn.append(expandIcon);
  return btn;
}

let chartUid = 0;

/** @type {HTMLButtonElement | null} the info button whose tip a tap opened */
let openChartInfo = null;

/** @param {HTMLButtonElement | null} btn */
function setOpenChartInfo(btn) {
  if (openChartInfo && openChartInfo !== btn) {
    openChartInfo.setAttribute("aria-expanded", "false");
  }
  openChartInfo = btn;
  btn?.setAttribute("aria-expanded", "true");
}

document.addEventListener("click", (e) => {
  if (openChartInfo && !openChartInfo.contains(/** @type {Node} */ (e.target))) {
    setOpenChartInfo(null);
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openChartInfo) {
    const btn = openChartInfo;
    setOpenChartInfo(null);
    btn.blur();
  }
});

/**
 * An info icon beside a chart's title. Its tip shows what the chart counts:
 * on hover, on keyboard focus, or on a tap (touch screens have no hover).
 * @param {string} chartTitle
 * @param {string} note
 */
function createChartInfo(chartTitle, note) {
  const tipId = `flow-chart-info-${++chartUid}`;
  const wrap = document.createElement("span");
  wrap.className = "charts-info";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "charts-info__btn";
  btn.setAttribute("aria-label", `About ${chartTitle}`);
  btn.setAttribute("aria-describedby", tipId);
  btn.setAttribute("aria-expanded", "false");
  btn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.6" r="0.6" fill="currentColor"/></svg>';
  btn.addEventListener("click", () => {
    setOpenChartInfo(btn.getAttribute("aria-expanded") === "true" ? null : btn);
  });

  const tip = document.createElement("span");
  tip.id = tipId;
  tip.className = "charts-info__tip";
  tip.setAttribute("role", "tooltip");
  tip.textContent = note;

  wrap.append(btn, tip);
  return wrap;
}

/**
 * Visually hidden text that screen readers use to describe a chart.
 * @param {string} id
 * @param {string} text
 */
function createChartSummary(id, text) {
  const p = document.createElement("p");
  p.id = id;
  p.className = "charts-sr-only";
  p.textContent = text;
  return p;
}

/**
 * The numbers behind a chart, as a collapsed table.
 * @param {string} chartTitle
 * @param {import("../models/chartData.js").ChartTable} table
 */
function createChartDataTable(chartTitle, table) {
  const details = document.createElement("details");
  details.className = "charts-data";
  const summary = document.createElement("summary");
  summary.textContent = "Data table";
  const scroll = document.createElement("div");
  scroll.className = "charts-data__scroll";
  const tableEl = document.createElement("table");
  tableEl.className = "charts-data__table";
  const caption = document.createElement("caption");
  caption.className = "charts-sr-only";
  caption.textContent = chartTitle;
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const col of table.columns) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = col;
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = document.createElement("tbody");
  for (const row of table.rows) {
    const tr = document.createElement("tr");
    row.forEach((cell, i) => {
      const td = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) td.scope = "row";
      if (cell && typeof cell === "object") {
        const a = document.createElement("a");
        a.href = cell.href;
        a.textContent = cell.text;
        td.append(a);
      } else {
        td.textContent = String(cell);
      }
      tr.append(td);
    });
    tbody.append(tr);
  }
  if (table.rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = table.columns.length;
    td.textContent = "No data.";
    tr.append(td);
    tbody.append(tr);
  }
  tableEl.append(caption, thead, tbody);
  scroll.append(tableEl);
  details.append(summary, scroll);
  return details;
}

/**
 * @param {string} titleText
 * @param {(a11y: { labelledBy: string, describedBy: string }) => HTMLElement} createChart
 *   builds the chart node shown in the dialog
 * @param {{ note?: string, footer?: (() => HTMLElement) | null, summary: Lazy<string>, table: Lazy<import("../models/chartData.js").ChartTable>, state?: ChartState | null }} blocks
 */
function openChartExpandDialog(titleText, createChart, blocks) {
  const uid = ++chartUid;
  const titleId = `flow-chart-expand-title-${uid}`;
  const summaryId = `flow-chart-expand-summary-${uid}`;

  const dialog = document.createElement("dialog");
  dialog.className = "flow-modal flow-modal--chart-expand";
  dialog.setAttribute("aria-labelledby", titleId);

  const h2 = document.createElement("h2");
  h2.id = titleId;
  h2.className = "flow-modal-title";
  h2.textContent = titleText;

  const plotHost = createChart({ labelledBy: titleId, describedBy: summaryId });
  const summaryEl = createChartSummary(summaryId, resolveLazy(blocks.summary));
  const wrap = document.createElement("div");
  wrap.className = "charts-svg-wrap charts-svg-wrap--expanded";
  wrap.append(plotHost, summaryEl);

  const actions = document.createElement("div");
  actions.className = "flow-modal-actions flow-modal-actions--chart-expand";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "flow-btn flow-btn-primary";
  closeBtn.textContent = "Close";
  actions.append(closeBtn);

  dialog.append(h2);
  if (blocks.note) {
    const noteEl = document.createElement("p");
    noteEl.className = "charts-note charts-expand-note";
    noteEl.textContent = blocks.note;
    dialog.append(noteEl);
  }
  dialog.append(wrap);
  if (blocks.footer) dialog.append(blocks.footer());
  let tableEl = createChartDataTable(titleText, resolveLazy(blocks.table));
  dialog.append(tableEl, actions);

  // A legend toggle or forecast input changes the chart: redraw it here too.
  blocks.state?.subscribe(() => {
    if (!dialog.isConnected) return false;
    redrawPlot(plotHost);
    summaryEl.textContent = resolveLazy(blocks.summary);
    const open = /** @type {HTMLDetailsElement} */ (tableEl).open;
    const next = createChartDataTable(titleText, resolveLazy(blocks.table));
    /** @type {HTMLDetailsElement} */ (next).open = open;
    tableEl.replaceWith(next);
    tableEl = next;
    return true;
  });

  document.body.append(dialog);

  function destroy() {
    dialog.remove();
  }

  closeBtn.addEventListener("click", () => {
    dialog.close();
  });

  dialog.addEventListener("close", destroy);

  let backdropPointerDown = false;
  dialog.addEventListener("pointerdown", (e) => {
    backdropPointerDown = e.target === dialog;
  });
  dialog.addEventListener("click", (e) => {
    const isBackdrop = backdropPointerDown && e.target === dialog;
    backdropPointerDown = false;
    if (isBackdrop) dialog.close();
  });

  dialog.showModal();
}

/**
 * Shown in place of a chart whose data failed to load. "Try again" reloads
 * the Charts tab's data.
 * @param {string} message
 */
function createChartLoadError(message) {
  const box = document.createElement("div");
  box.className = "charts-load-error";
  const lead = document.createElement("p");
  lead.className = "charts-load-error__lead";
  lead.textContent = "Couldn't load this chart.";
  const detail = document.createElement("p");
  detail.className = "charts-load-error__detail";
  detail.textContent = message;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "flow-btn";
  retry.textContent = "Try again";
  retry.addEventListener("click", () => {
    document.dispatchEvent(new CustomEvent("flow:refresh-board"));
  });
  box.append(lead, detail, retry);
  return box;
}

/**
 * A chart request that failed, in place of its payload, so one failure
 * leaves the other charts on the page.
 * @typedef {{ loadError: string }} ChartLoadFailure
 */

/** @param {unknown} data @returns {string | null} */
function chartLoadError(data) {
  return data && typeof data === "object" && typeof data.loadError === "string"
    ? data.loadError
    : null;
}

/**
 * @template T
 * @typedef {T | (() => T)} Lazy a value, or a function that works it out now
 */

/**
 * @template T
 * @param {Lazy<T>} v
 * @returns {T}
 */
const resolveLazy = (v) => (typeof v === "function" ? /** @type {() => T} */ (v)() : v);

/**
 * What a chart's controls (legend toggles, forecast inputs) share with its
 * tile and its expand dialog. `changed()` calls every subscriber; one that
 * returns false (its element has left the page) is dropped.
 * @typedef {{ subscribe: (fn: () => boolean) => void, changed: () => void }} ChartState
 */

/** @returns {ChartState} */
function createChartState() {
  /** @type {Set<() => boolean>} */
  const subs = new Set();
  return {
    subscribe: (fn) => {
      subs.add(fn);
    },
    changed: () => {
      for (const fn of [...subs]) {
        if (fn() === false) subs.delete(fn);
      }
    },
  };
}

/**
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.note
 * @param {(size: { width: number, height: number }) => Element} opts.plot
 *   chart renderer, drawn at the tile's width and redrawn larger when expanded
 * @param {Lazy<string>} opts.summary plain-language description for screen readers
 * @param {Lazy<import("../models/chartData.js").ChartTable>} opts.table
 *   the numbers behind the chart, shown in the expand dialog
 * @param {(() => HTMLElement) | null} [opts.footer] builds the stats or
 *   legend under the chart; called once for the tile and once per dialog
 * @param {ChartState | null} [opts.state] redraws the chart when it changes
 * @param {string | null} [opts.error] why this chart's data failed to load;
 *   the card then shows that and a retry button instead of the chart
 * @param {string} [opts.className] extra class on the card
 */
function createChartCard(opts) {
  const {
    title,
    note,
    plot,
    summary,
    table,
    footer = null,
    state = null,
    error = null,
  } = opts;

  const uid = ++chartUid;
  const titleId = `flow-chart-title-${uid}`;
  const summaryId = `flow-chart-summary-${uid}`;

  const card = document.createElement("section");
  card.className = "charts-chart-card";
  if (opts.className) card.classList.add(opts.className);

  const header = document.createElement("div");
  header.className = "charts-chart-card__header";

  const h = document.createElement("h2");
  h.className = "charts-chart-card__title";
  h.id = titleId;
  h.textContent = title;

  const expandBtn = createChartExpandButton(title);
  expandBtn.addEventListener("click", () => {
    openChartExpandDialog(
      title,
      (a11y) => createResponsivePlot(plot, expandedPlotHeight, a11y),
      { note, footer, summary, table, state }
    );
  });

  const heading = document.createElement("div");
  heading.className = "charts-chart-card__heading";
  heading.append(h, createChartInfo(title, note));

  header.append(heading);
  if (!error) header.append(expandBtn);
  card.append(header);

  const chartWrap = document.createElement("div");
  chartWrap.className = "charts-svg-wrap charts-svg-wrap--tile";
  if (error) {
    chartWrap.append(createChartLoadError(error));
    card.append(chartWrap);
    return card;
  }
  const plotHost = createResponsivePlot(plot, tilePlotHeight, {
    labelledBy: titleId,
    describedBy: summaryId,
  });
  const summaryEl = createChartSummary(summaryId, resolveLazy(summary));
  chartWrap.append(plotHost, summaryEl);
  card.append(chartWrap);

  if (footer) card.append(footer());

  state?.subscribe(() => {
    if (!card.isConnected) return false;
    redrawPlot(plotHost);
    summaryEl.textContent = resolveLazy(summary);
    return true;
  });

  return card;
}

/**
 * Per-period medians, for payloads without `periodStats`.
 * @param {{ closed?: string, t?: string, bucket?: string, d: number }[]} points
 */
function buildCycleTimePeriodStatsFromPoints(points) {
  /** @type {Map<string, number[]>} */
  const byBucket = new Map();
  for (const p of points) {
    const key = cyclePointBucketKey(p);
    if (!key) continue;
    if (!byBucket.has(key)) byBucket.set(key, []);
    byBucket.get(key).push(p.d);
  }
  return [...byBucket.entries()]
    .sort(([a], [b]) => Date.parse(a) - Date.parse(b))
    .map(([t, values]) => ({
      t,
      medianDays: median(values),
      count: values.length,
    }));
}

/**
 * Time extent of one close period: from the midpoint with the previous bucket
 * to the midpoint with the next. End buckets mirror their only neighbour.
 * @param {string[]} sortedBucketIsos sorted ascending
 * @param {number} i
 * @param {{ tLo: number, tHi: number }} timeDomain
 * @returns {{ start: Date, end: Date }}
 */
function cyclePeriodTimeRange(sortedBucketIsos, i, { tLo, tHi }) {
  const n = sortedBucketIsos.length;
  if (n <= 1) return { start: new Date(tLo), end: new Date(tHi) };
  const tm = Date.parse(sortedBucketIsos[i]);
  const prev =
    i > 0
      ? Date.parse(sortedBucketIsos[i - 1])
      : tm - (Date.parse(sortedBucketIsos[i + 1]) - tm);
  const next = i < n - 1 ? Date.parse(sortedBucketIsos[i + 1]) : tm + (tm - prev);
  return {
    start: new Date(Math.max(tLo, (prev + tm) / 2)),
    end: new Date(Math.min(tHi, (tm + next) / 2)),
  };
}

/** @param {unknown} v */
const finiteOrNull = (v) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * Cycle time chart: one dot per closed card, a step line for each close
 * period's median, and dashed reference lines for the median and 85th
 * percentile across every card.
 * @param {Record<string, unknown>} cyclePayload
 * @param {ReturnType<typeof cycleTimeStats>} stats
 * @param {Granularity} granularity
 * @param {{ tLo: number, tHi: number }} timeDomain
 * @param {{ width: number, height: number }} size
 * @returns {SVGElement | HTMLElement}
 */
function renderCycleTimePlot(cyclePayload, stats, granularity, timeDomain, size, extras) {
  const points = Array.isArray(cyclePayload.points)
    ? /** @type {CyclePoint[]} */ (cyclePayload.points)
    : [];
  const periodStats = Array.isArray(cyclePayload.periodStats)
    ? /** @type {{ t: string, medianDays: number | null, count: number }[]} */ (
        cyclePayload.periodStats
      )
    : [];
  const effectivePeriodStats =
    periodStats.length > 0
      ? periodStats
      : buildCycleTimePeriodStatsFromPoints(points);

  const dots = points
    .map((p) => ({ ...p, closed: new Date(cyclePointClosedMs(p)), d: p.d }))
    .filter((p) => Number.isFinite(p.closed.getTime()) && Number.isFinite(p.d));

  if (dots.length === 0) {
    return plotEmpty(
      "No cards with both created and close dates (or no positive cycle length)."
    );
  }

  const bucketIsos = effectivePeriodStats.map((ps) => ps.t);
  const medianSteps = effectivePeriodStats
    .map((ps, i) => ({
      ...cyclePeriodTimeRange(bucketIsos, i, timeDomain),
      median: finiteOrNull(ps.medianDays),
      count: Number(ps.count) || 0,
    }))
    .filter((p) => p.median != null && p.count > 0)
    .flatMap((p) => [
      { t: p.start, y: p.median },
      { t: p.end, y: p.median },
    ]);

  const refs = referenceLineMarks(stats);
  const yMax = Math.max(0.25, ...dots.map((p) => p.d));
  const y = {
    ...niceTicks(yMax * 1.05, size.height, false),
    grid: true,
    label: "Cycle time (days)",
    labelArrow: "none",
  };

  return linkPlotToCards(
    finishPlot(Plot.plot({
      ...plotFrame(
        size,
        `Cycle time in days by close date (UTC), with the median per ${granularity} period`,
        y
      ),
      marginRight: refs.marginRight,
      x: timeAxis(timeDomain, size.width, "Close date (UTC)"),
      y,
      marks: [
        Plot.ruleY([0], { stroke: "var(--border)" }),
        ...refs.marks,
        ...markerMarks(extras.markers, timeDomain),
        Plot.lineY(medianSteps, {
          x: "t",
          y: "y",
          stroke: "var(--purple)",
          strokeWidth: 2,
          strokeOpacity: 0.6,
          clip: true,
        }),
        Plot.dot(dots, {
          x: "closed",
          y: "d",
          r: dots.length > 1000 ? 2 : dots.length > 200 ? 3 : 4.5,
          fill: "var(--purple-medium)",
          fillOpacity: dots.length > 200 ? 0.5 : 1,
          stroke: "var(--purple)",
          strokeWidth: dots.length > 200 ? 0.5 : 1.25,
          strokeOpacity: dots.length > 200 ? 0.5 : 1,
        }),
        Plot.tip(
          dots,
          Plot.pointer({
            x: "closed",
            y: "d",
            title: (p) =>
              [
                p.title || p.card || null,
                `Closed ${formatCloseDateLabel(p.closed.toISOString())}`,
                `${p.d.toFixed(2)} days (close − create)`,
                p.card ? "Click to find the card" : null,
              ]
                .filter(Boolean)
                .join("\n"),
          })
        ),
      ],
    })),
    (p) => (p.card ? extras.hrefOf(p) : null)
  );
}

/** Colours for the arrivals vs. completions lines. */
const ARRIVED_COLOR = "hsl(28 85% 52%)";
const CLOSED_COLOR = "var(--accent-solid)";

/**
 * Cards created and closed per period, as two lines.
 * @param {{ t: string, arrived: number, closed: number }[]} rows
 * @param {Granularity} granularity
 * @param {{ tLo: number, tHi: number }} timeDomain
 * @param {{ width: number, height: number }} size
 * @param {ChartMarker[]} markers
 */
function renderArrivalsPlot(rows, granularity, timeDomain, size, markers) {
  if (rows.length === 0) return plotEmpty("No cards created or closed yet.");
  const points = rows.flatMap((r) => {
    const start = new Date(r.t);
    const mid = new Date((start.getTime() + bucketEnd(r.t, granularity).getTime()) / 2);
    return [
      { mid, series: "Arrived", n: r.arrived },
      { mid, series: "Closed", n: r.closed },
    ];
  });
  const totals = rows.map((r) => {
    const start = new Date(r.t);
    const net = r.arrived - r.closed;
    return {
      t: new Date((start.getTime() + bucketEnd(r.t, granularity).getTime()) / 2),
      total: Math.max(r.arrived, r.closed),
      title: [
        periodLabel(r.t, granularity),
        `Arrived: ${r.arrived}`,
        `Closed: ${r.closed}`,
        `Net: ${net > 0 ? "+" : ""}${net}`,
      ].join("\n"),
    };
  });
  const y = countAxis(Math.max(...points.map((p) => p.n)), size.height, "Cards");
  const lineOpts = {
    x: "mid",
    y: "n",
    stroke: "series",
    strokeWidth: 2,
    clip: true,
  };
  return finishPlot(
    Plot.plot({
      ...plotFrame(size, `Cards created and closed per ${granularity} period (UTC)`, y),
      x: timeAxis(timeDomain, size.width, "Period (UTC)"),
      y,
      color: { domain: ["Arrived", "Closed"], range: [ARRIVED_COLOR, CLOSED_COLOR] },
      marks: [
        Plot.ruleY([0], { stroke: "var(--border)" }),
        Plot.lineY(points, lineOpts),
        Plot.dot(points, { ...lineOpts, r: rows.length > 60 ? 0 : 2.5, fill: "series" }),
        ...markerMarks(markers, timeDomain),
        ...periodTipMarks(totals),
      ],
    })
  );
}

/**
 * How many cards took how long: a histogram of cycle time with the median
 * and 85th percentile marked.
 * @param {{ lo: number, hi: number, n: number }[]} bins
 * @param {{ median: number | null, p85: number | null }} stats
 * @param {{ width: number, height: number }} size
 */
function renderCycleHistogramPlot(bins, stats, size) {
  if (bins.length === 0) {
    return plotEmpty("No cards with both created and close dates.");
  }
  const xMax = bins[bins.length - 1].hi;
  const y = countAxis(Math.max(...bins.map((b) => b.n)), size.height, "Cards");
  // The median label sits left of its line and the 85th percentile's right of
  // it, so close values stay apart; near an edge a label flips inward, and if
  // both end up on one side the second steps down a line.
  /** @type {{ x: number, label: string, dash: string, anchor: "start" | "end", dy: number }[]} */
  const lines = [];
  if (stats.median != null) {
    lines.push({
      x: stats.median,
      label: `50%: ${stats.median.toFixed(1)} d`,
      dash: "2 3",
      anchor: stats.median < xMax * 0.25 ? "start" : "end",
      dy: 2,
    });
  }
  if (stats.p85 != null) {
    const anchor = stats.p85 > xMax * 0.75 ? "end" : "start";
    lines.push({
      x: stats.p85,
      label: `85%: ${stats.p85.toFixed(1)} d`,
      dash: "6 4",
      anchor,
      dy: lines.some((l) => l.anchor === anchor) ? 17 : 2,
    });
  }
  return finishPlot(
    Plot.plot({
      ...plotFrame(size, "Distribution of cycle time in days", y),
      x: {
        domain: [0, xMax],
        label: "Cycle time (days)",
        labelAnchor: "center",
        labelArrow: "none",
        ticks: Math.max(2, Math.floor(size.width / 80)),
      },
      y,
      marks: [
        Plot.rectY(bins, {
          x1: "lo",
          x2: "hi",
          y: "n",
          insetLeft: 1,
          insetRight: 1,
          fill: "var(--purple-medium)",
          stroke: "var(--purple)",
          strokeWidth: 1,
          title: (b) => `${binLabel(b)}\n${plural(b.n, "card")}`,
          tip: true,
        }),
        Plot.ruleY([0], { stroke: "var(--border)" }),
        ...lines.map((r) =>
          Plot.ruleX([r], {
          x: "x",
          stroke: "var(--text)",
          strokeOpacity: 0.55,
          strokeWidth: 1.25,
          strokeDasharray: r.dash,
        })
        ),
        ...lines.map((l) =>
          Plot.text([l], {
            x: "x",
            text: "label",
            frameAnchor: "top",
            textAnchor: l.anchor,
            lineAnchor: "top",
            dx: l.anchor === "start" ? 4 : -4,
            dy: l.dy,
            fill: "var(--text)",
            stroke: "var(--bg)",
            strokeWidth: 3,
            paintOrder: "stroke",
          })
        ),
      ],
    })
  );
}

/** Colours for open cards by how their age compares with cycle time. */
const AGEING_COLORS = {
  ok: "hsl(210 55% 52%)",
  "over-median": "var(--warning)",
  "over-p85": "var(--error)",
};

/**
 * A stable spread of -1…1 for a card, so dots in one column sit side by side
 * and do not move between redraws.
 * @param {string} key
 */
function jitterFor(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/**
 * Work item ageing: each open card is a dot in its column at its age, with
 * the cycle time median and 85th percentile across the chart. A dot above
 * the 85% line is already older than 85% of finished work took.
 * @param {import("../models/chartData.js").AgeingCard[]} cards
 * @param {import("../models/chartData.js").AgeingColumn[]} columns
 * @param {{ median: number | null, p85: number | null }} stats
 * @param {{ width: number, height: number }} size
 * @param {(card: import("../models/chartData.js").AgeingCard) => string} hrefOf
 */
function renderAgeingPlot(cards, columns, stats, size, hrefOf) {
  if (cards.length === 0 || columns.length === 0) {
    return plotEmpty("No open cards with a created date on the board.");
  }
  const slot = new Map(columns.map((c, i) => [c.index, i]));
  const labels = columns.map((c) => c.label);
  const crowded = cards.length > 150;
  const dots = cards
    .filter((c) => slot.has(c.columnIndex))
    .map((c) => ({
      ...c,
      x: /** @type {number} */ (slot.get(c.columnIndex)) + jitterFor(c.card) * 0.3,
      band: ageingBand(c.ageDays, stats),
      column: labels[/** @type {number} */ (slot.get(c.columnIndex))],
    }));
  const refs = referenceLineMarks(stats);
  const yMax = Math.max(0.25, ...dots.map((d) => d.ageDays), stats.p85 ?? 0);
  const y = {
    ...niceTicks(yMax * 1.05, size.height, false),
    grid: true,
    label: "Age (days)",
    labelArrow: "none",
  };
  const plotWidth = size.width - refs.marginRight - 40;
  const chars = Math.max(3, Math.floor((plotWidth / columns.length - 6) / 7));
  return linkPlotToCards(
    finishPlot(
      Plot.plot({
        ...plotFrame(size, "Age of each open card by column, against cycle time percentiles", y),
        marginRight: refs.marginRight,
        marginBottom: 32,
        x: {
          domain: [-0.5, columns.length - 0.5],
          ticks: columns.map((_, i) => i),
          tickFormat: (i) => truncate(labels[i] ?? "", chars),
          tickSize: 0,
          label: null,
        },
        y,
        color: {
          domain: Object.keys(AGEING_COLORS),
          range: Object.values(AGEING_COLORS),
        },
        marks: [
          Plot.ruleX(
            columns.slice(1).map((_, i) => i + 0.5),
            { stroke: "var(--border-subtle)" }
          ),
          Plot.ruleY([0], { stroke: "var(--border)" }),
          ...refs.marks,
          Plot.dot(dots, {
            x: "x",
            y: "ageDays",
            r: crowded ? 3 : 4.5,
            fill: "band",
            fillOpacity: crowded ? 0.6 : 0.85,
            stroke: "var(--bg)",
            strokeWidth: 1,
          }),
          Plot.tip(
            dots,
            Plot.pointer({
              x: "x",
              y: "ageDays",
              title: (d) =>
                `${d.title || d.card}\n${d.column}\n${d.ageDays.toFixed(1)} days old\nClick to open the card`,
            })
          ),
        ],
      })
    ),
    (d) => hrefOf(d)
  );
}

/**
 * When the remaining cards are likely to be done: the share of forecast
 * trials finishing in each week, with the 50%, 85% and 95% dates marked.
 * @param {ReturnType<typeof forecastWhen> | null} when
 * @param {string | null} unavailable why there is no forecast
 * @param {number} nowMs
 * @param {{ width: number, height: number }} size
 */
function renderForecastPlot(when, unavailable, nowMs, size) {
  if (!when) return plotEmpty(unavailable ?? "No forecast.");
  const WEEK = 7 * 86400000;
  const bars = [...when.weeks.entries()]
    .filter(([w]) => w > 0)
    .map(([w, n]) => ({
      w,
      start: new Date(nowMs + (w - 1) * WEEK),
      end: new Date(nowMs + w * WEEK),
      pct: (100 * n) / when.trials,
    }));
  if (bars.length === 0) return plotEmpty("Nothing left to finish.");
  /** @type {Map<number, string[]>} */
  const byWeek = new Map();
  for (const [w, label] of /** @type {const} */ ([
    [when.p50, "50%"],
    [when.p85, "85%"],
    [when.p95, "95%"],
  ])) {
    byWeek.set(w, [...(byWeek.get(w) ?? []), label]);
  }
  // Equal weeks share a label; labels step down so close ones stay apart.
  const lines = [...byWeek.entries()].map(([w, labels], i) => ({
    w,
    label: labels.join(", "),
    dash: labels.includes("50%") ? "2 3" : "6 4",
    dy: 2 + i * 15,
    at: new Date(nowMs + w * WEEK),
  }));
  const lastEnd = Math.max(...bars.map((b) => b.end.getTime()));
  const y = {
    ...niceTicks(Math.max(...bars.map((b) => b.pct)), size.height, false),
    grid: true,
    label: "Trials (%)",
    labelArrow: "none",
  };
  return finishPlot(
    Plot.plot({
      ...plotFrame(size, "Forecast: share of trials finishing in each week", y),
      x: {
        type: "utc",
        domain: [new Date(nowMs), new Date(lastEnd + WEEK / 2)],
        ticks: Math.max(2, Math.floor(size.width / 120)),
        label: "Done by (UTC)",
        labelAnchor: "center",
        labelArrow: "none",
      },
      y,
      marks: [
        Plot.rectY(bars, {
          x1: "start",
          x2: "end",
          y: "pct",
          insetLeft: 1,
          insetRight: 1,
          fill: "var(--accent-solid)",
          fillOpacity: 0.85,
          title: (b) =>
            `Done in week ${b.w} (by ${formatCloseDateLabel(b.end.toISOString())})\n${b.pct.toFixed(1)}% of trials`,
          tip: true,
        }),
        Plot.ruleY([0], { stroke: "var(--border)" }),
        ...lines.map((r) =>
          Plot.ruleX([r], {
          x: "at",
          stroke: "var(--text)",
          strokeOpacity: 0.6,
          strokeWidth: 1.25,
          strokeDasharray: r.dash,
        })
        ),
        ...lines.map((l) =>
          Plot.text([l], {
            x: "at",
            text: "label",
            frameAnchor: "top",
            textAnchor: "end",
            lineAnchor: "top",
            dx: -3,
            dy: l.dy,
            fill: "var(--text)",
            stroke: "var(--bg)",
            strokeWidth: 3,
            paintOrder: "stroke",
          })
        ),
      ],
    })
  );
}

/**
 * A host element that draws a Plot chart at its own width and redraws when
 * that width changes. Stops observing once it has been removed from the page.
 * Screen readers get one image named by the chart title and described by its
 * summary, instead of the SVG's individual ticks and labels.
 * @param {(size: { width: number, height: number }) => Element} render
 * @param {(width: number) => number} heightFor
 * @param {{ labelledBy: string, describedBy: string }} a11y element ids
 */
function createResponsivePlot(render, heightFor, a11y) {
  const host = document.createElement("div");
  host.className = "charts-plot-host";
  host.setAttribute("role", "img");
  host.setAttribute("aria-labelledby", a11y.labelledBy);
  host.setAttribute("aria-describedby", a11y.describedBy);
  let lastWidth = 0;
  const draw = () => {
    if (lastWidth < 1) return;
    host.replaceChildren(
      render({ width: lastWidth, height: Math.round(heightFor(lastWidth)) })
    );
  };
  plotRedraws.set(host, draw);
  const ro = new ResizeObserver((entries) => {
    if (!host.isConnected) {
      ro.disconnect();
      return;
    }
    const width = Math.floor(entries[0].contentRect.width);
    if (width < 1 || width === lastWidth) return;
    lastWidth = width;
    draw();
  });
  ro.observe(host);
  return host;
}

/** @type {WeakMap<HTMLElement, () => void>} */
const plotRedraws = new WeakMap();

/** Draw a plot host again at its current size (its data or options changed). */
function redrawPlot(host) {
  plotRedraws.get(host)?.();
}

/**
 * Let a click open whatever card the chart's hover tip is showing. Plot
 * exposes the datum under the pointer as the figure's `value`. The data
 * table in the expand dialog links to the same cards, for keyboards.
 * @template T
 * @param {SVGElement | HTMLElement} el a Plot figure
 * @param {(datum: T) => string | null} hrefOf
 */
function linkPlotToCards(el, hrefOf) {
  const current = () => {
    const v = /** @type {{ value?: T }} */ (/** @type {unknown} */ (el)).value;
    return v == null ? null : hrefOf(v);
  };
  el.addEventListener("input", () => {
    el.style.cursor = current() ? "pointer" : "";
  });
  el.addEventListener("click", () => {
    const href = current();
    if (href) window.location.assign(href);
  });
  return el;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** @param {number} w */
const tilePlotHeight = (w) => clamp(w * 0.45, 220, 300);
/** @param {number} w */
const expandedPlotHeight = (w) =>
  clamp(w * 0.55, 260, Math.min(560, window.innerHeight * 0.62));

const WEEK_MS = 7 * 86400000;

/**
 * Forecast card: how long the remaining cards are likely to take, and how
 * many cards the next few weeks are likely to finish, from past weekly
 * completions (Monte Carlo). Its two inputs redraw the chart.
 * @param {{ weeklyCompletionData: Record<string, unknown>, defaultRemaining: number }} opts
 */
function createForecastCard(opts) {
  const { weeklyCompletionData, defaultRemaining } = opts;
  /** @type {{ t: string, n: number }[]} */
  const weekly = Array.isArray(weeklyCompletionData.buckets)
    ? weeklyCompletionData.buckets
    : [];
  const nowMs = Date.now();
  const samples = weeklyThroughputSamples(weekly, nowMs);
  const unavailable = forecastUnavailableReason(samples);
  const state = createChartState();
  const input = { remaining: Math.min(5000, defaultRemaining), horizon: 4 };
  /** @param {number} w */
  const dateIn = (w) => formatCloseDateLabel(new Date(nowMs + w * WEEK_MS).toISOString());

  /** @type {{ key: string, when: ReturnType<typeof forecastWhen>, howMany: ReturnType<typeof forecastHowMany> } | null} */
  let cache = null;
  const compute = () => {
    if (unavailable) return null;
    const key = `${input.remaining}/${input.horizon}`;
    if (cache?.key !== key) {
      cache = {
        key,
        when: forecastWhen(samples, input.remaining),
        howMany: forecastHowMany(samples, input.horizon),
      };
    }
    return cache;
  };

  /** A number field bound to `input[key]`, kept in step with its twin in the dialog. */
  const field = (key, label, min, max) => {
    const id = `flow-forecast-${key}-${++chartUid}`;
    const wrap = document.createElement("span");
    wrap.className = "charts-forecast__field";
    const lab = document.createElement("label");
    lab.htmlFor = id;
    lab.textContent = label;
    const el = document.createElement("input");
    el.type = "number";
    el.id = id;
    el.min = String(min);
    el.max = String(max);
    el.step = "1";
    el.inputMode = "numeric";
    el.className = "charts-forecast__input";
    el.value = String(input[key]);
    el.addEventListener("change", () => {
      const n = Math.round(Number(el.value));
      if (!Number.isFinite(n) || n < min || n > max) {
        el.value = String(input[key]);
        return;
      }
      input[key] = n;
      state.changed();
    });
    wrap.append(lab, el);
    return { wrap, el };
  };

  const footer = () => {
    const box = document.createElement("div");
    box.className = "charts-forecast";
    if (unavailable) return box;
    const remaining = field("remaining", "Cards to finish", 1, 5000);
    const horizon = field("horizon", "Weeks ahead", 1, 52);
    const controls = document.createElement("div");
    controls.className = "charts-forecast__controls";
    controls.append(remaining.wrap, horizon.wrap);
    const results = document.createElement("div");
    results.className = "charts-cycle-stats";
    results.setAttribute("aria-live", "polite");
    const fill = () => {
      const f = compute();
      if (!f) return;
      /** @param {string} label @param {string} value */
      const chip = (label, value) => {
        const span = document.createElement("span");
        span.className = "charts-stat";
        const strong = document.createElement("strong");
        strong.textContent = value;
        span.append(label, strong);
        return span;
      };
      const slow = f.when.tooLong > f.when.trials * 0.05;
      results.replaceChildren(
        ...(slow
          ? [chip("Done by ", "over 10 years at this pace")]
          : [
              chip("50% by ", dateIn(f.when.p50)),
              chip("85% by ", dateIn(f.when.p85)),
              chip("95% by ", dateIn(f.when.p95)),
            ]),
        chip(`Next ${plural(input.horizon, "week")}: at least `, `${f.howMany.p85} (85%)`)
      );
    };
    fill();
    state.subscribe(() => {
      if (!box.isConnected) return false;
      remaining.el.value = String(input.remaining);
      horizon.el.value = String(input.horizon);
      fill();
      return true;
    });
    box.append(controls, results);
    return box;
  };

  return createChartCard({
    title: "Forecast",
    className: "charts-chart-card--wide",
    note:
      `Replays the last ${FORECAST_HISTORY_WEEKS} weeks of completions (or fewer, if the board is newer) ${FORECAST_TRIALS.toLocaleString()} times to see how long the cards left are likely to take. Each bar is the share of trials that finished in that week. Read the 85% date as \u201clikely\u201d and the 50% date as a coin toss. It assumes the coming weeks look like recent ones and that no new work is added.`,
    plot: (size) => renderForecastPlot(compute()?.when ?? null, unavailable, nowMs, size),
    error: chartLoadError(weeklyCompletionData),
    summary: () => {
      const f = compute();
      return f
        ? forecastSummary(samples, input.remaining, f.when, input.horizon, f.howMany, dateIn)
        : /** @type {string} */ (unavailable);
    },
    table: () => {
      const f = compute();
      return f
        ? forecastTable(f.when, dateIn)
        : { columns: ["Done by", "Trials (%)", "Done by then (%)"], rows: [] };
    },
    state,
    footer,
  });
}

/**
 * Board markers (releases, team changes) shown on the time charts, with a
 * form to add one and a button to remove each. They are saved in the
 * board's definition file, so everyone sees them.
 * @param {import("../models/boardModel.js").BoardModel} model
 * @param {string} storageSlug the board file to save to
 */
function createMarkersPanel(model, storageSlug) {
  const wrap = document.createElement("div");
  wrap.className = "charts-markers";
  const heading = document.createElement("span");
  heading.className = "board-owner-filter-label";
  heading.id = `flow-chart-markers-${++chartUid}`;
  heading.textContent = "Markers";
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-labelledby", heading.id);

  const error = document.createElement("p");
  error.className = "charts-markers__error";
  error.setAttribute("role", "alert");
  error.hidden = true;

  // Each save reads the board file, changes it and writes it back, so a
  // second save started before the first finishes would overwrite it. Allow
  // one at a time, and disable the panel's controls while it runs.
  let saving = false;
  /** @param {boolean} busy */
  const setBusy = (busy) => {
    saving = busy;
    wrap.classList.toggle("charts-markers--saving", busy);
    wrap.setAttribute("aria-busy", String(busy));
    for (const el of wrap.querySelectorAll("button, input")) {
      /** @type {HTMLButtonElement | HTMLInputElement} */ (el).disabled = busy;
    }
  };

  /** @param {(markers: ChartMarker[]) => ChartMarker[]} change */
  const save = async (change) => {
    if (saving) return;
    error.hidden = true;
    setBusy(true);
    try {
      const current = parseBoardIni(await fetchBoardIni(storageSlug));
      const next = change(current.markers ?? []).map((m, i) => ({ ...m, index: i + 1 }));
      if (next.length) current.markers = next;
      else delete current.markers;
      await updateBoardDefinition({
        boardSlug: storageSlug,
        text: serializeBoardIniFromModel(current),
      });
      document.dispatchEvent(new CustomEvent("flow:refresh-board"));
    } catch (e) {
      error.textContent = `Could not save markers: ${e instanceof Error ? e.message : String(e)}`;
      error.hidden = false;
    } finally {
      setBusy(false);
    }
  };

  const list = document.createElement("ul");
  list.className = "charts-markers__list";
  for (const m of model.markers ?? []) {
    const li = document.createElement("li");
    li.className = "charts-markers__item";
    const text = document.createElement("span");
    text.textContent = `${formatCloseDateLabel(`${m.date}T00:00:00Z`)}: ${m.label}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "flow-btn flow-btn-icon charts-markers__remove";
    remove.setAttribute("aria-label", `Remove marker ${m.label}`);
    remove.title = "Remove marker";
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      // Remove one marker only, even if another has the same date and label.
      void save((all) => {
        const at = all.findIndex((x) => x.date === m.date && x.label === m.label);
        return at < 0 ? all : all.filter((_, i) => i !== at);
      });
    });
    li.append(text, remove);
    list.append(li);
  }

  const form = document.createElement("form");
  form.className = "charts-markers__form";
  const date = document.createElement("input");
  date.type = "date";
  date.required = true;
  date.className = "board-owner-filter-select charts-markers__date";
  date.setAttribute("aria-label", "Marker date");
  const label = document.createElement("input");
  label.type = "text";
  label.required = true;
  label.maxLength = 60;
  label.placeholder = "e.g. v2 release";
  label.className = "board-owner-filter-select charts-markers__label";
  label.setAttribute("aria-label", "Marker label");
  const add = document.createElement("button");
  add.type = "submit";
  add.className = "flow-btn";
  add.textContent = "Add marker";
  form.append(date, label, add);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = date.value;
    const l = label.value.trim();
    if (!isCalendarDate(d) || !l) return;
    void save((all) => [...all, { index: 0, date: d, label: l }]);
  });

  wrap.append(heading);
  if (list.childElementCount) wrap.append(list);
  wrap.append(form, error);
  return wrap;
}

/**
 * Every chart's data, as loaded; a chart whose request failed has a
 * `loadError` instead.
 * @typedef {{
 *   completionData: Record<string, unknown>,
 *   weeklyCompletionData: Record<string, unknown>,
 *   arrivalData: Record<string, unknown>,
 *   cycleData: Record<string, unknown>,
 *   swimlaneStackData: Record<string, unknown>,
 *   cumulativeFlowData: Record<string, unknown>,
 *   columnStackData: Record<string, unknown>,
 *   ageDistData: Record<string, unknown>,
 * }} ChartsData
 */

/**
 * Link for a card a chart mark stands for: an open card opens on the board;
 * a closed one is found on the Completed tab (it may be archived).
 * @param {{ card?: string, boardSlug?: string }} ref
 * @param {string} boardSlug
 * @param {boolean} open
 */
function cardHref(ref, boardSlug, open) {
  const card = String(ref.card ?? "").trim();
  if (!card) return "";
  if (open) {
    const q = new URLSearchParams({ board: ref.boardSlug || boardSlug, card });
    return `/?${q}`;
  }
  return `/complete/?${new URLSearchParams({ q: card })}`;
}

/**
 * @param {import("../models/boardModel.js").BoardModel} model
 * @param {Granularity} granularity
 * @param {ChartsData} data
 * @param {{ boards: { slug: string, name: string }[], activeSlug: string }} flowCtx
 */
function renderChartsShell(model, granularity, data, flowCtx) {
  const {
    completionData,
    weeklyCompletionData,
    arrivalData,
    cycleData,
    swimlaneStackData,
    cumulativeFlowData,
    columnStackData,
    ageDistData,
  } = data;
  const name = model.board.name?.trim() || "Board";
  const boardSlug = boardSlugFrom(model.board);
  const markers = model.markers ?? [];
  setFlowDocumentTitle("Charts", name);
  /** @type {{ t: string, n: number }[]} */
  const buckets = Array.isArray(completionData.buckets)
    ? completionData.buckets
    : [];
  /** @type {{ t: string, n: number }[]} */
  const arrivalBuckets = Array.isArray(arrivalData.buckets) ? arrivalData.buckets : [];
  const cyclePoints = Array.isArray(cycleData.points)
    ? /** @type {CyclePoint[]} */ (cycleData.points)
    : [];
  const stackBuckets = Array.isArray(swimlaneStackData.buckets)
    ? /** @type {{ t: string }[]} */ (swimlaneStackData.buckets)
    : [];
  const cumulativeBuckets = Array.isArray(cumulativeFlowData.buckets)
    ? /** @type {{ t: string }[]} */ (cumulativeFlowData.buckets)
    : [];
  const timeDomain = sharedTimeDomain(
    granularity,
    [...buckets, ...stackBuckets, ...cumulativeBuckets, ...arrivalBuckets],
    cyclePoints
  );
  const totalClosedCards = buckets.reduce(
    (sum, b) => sum + (Number(b.n) || 0),
    0
  );
  const cycleCards = cyclePoints
    .map((p) => ({ ms: cyclePointClosedMs(p), d: p.d }))
    .filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.d))
    .map((p) => ({ closed: new Date(p.ms).toISOString(), d: p.d }));
  const cycleStats = cycleTimeStats(cycleCards);
  /** @param {string} iso */
  const labelPeriod = (iso) => periodLabel(iso, granularity);
  const ageMedianDays =
    typeof ageDistData.medianDays === "number" ? ageDistData.medianDays : null;
  const ageCount = Number(ageDistData.count) || 0;
  /** @type {import("../models/chartData.js").AgeingCard[]} */
  const ageingCards = Array.isArray(ageDistData.cards) ? ageDistData.cards : [];
  /** @type {import("../models/chartData.js").AgeingColumn[]} */
  const ageingColumns = Array.isArray(ageDistData.columns) ? ageDistData.columns : [];
  /** @param {{ card?: string, boardSlug?: string }} ref */
  const openCardHref = (ref) => cardHref(ref, boardSlug, true);
  /** @param {{ card?: string, boardSlug?: string }} ref */
  const closedCardHref = (ref) => cardHref(ref, boardSlug, false);

  const root = document.createElement("div");
  root.className = "board-shell charts-shell";

  const top = document.createElement("div");
  top.className = "board-top";

  const topLeft = document.createElement("div");
  topLeft.className = "board-top-left";

  const brand = createMillraceBrandMark();

  const titleOrPicker = createBoardTitlePicker(
    { boards: flowCtx.boards, activeSlug: flowCtx.activeSlug },
    (slug) => {
      writeStoredActiveBoardSlug(slug);
      document.dispatchEvent(new CustomEvent("flow:active-board-changed"));
    }
  );
  if (titleOrPicker instanceof HTMLHeadingElement) {
    titleOrPicker.textContent = name;
    titleOrPicker.title = name;
  }

  const granWrap = document.createElement("div");
  granWrap.className = "board-owner-filter";

  const granLabel = document.createElement("label");
  granLabel.className = "board-owner-filter-label";
  granLabel.htmlFor = "flow-chart-granularity";
  granLabel.textContent = "Group by";

  const granSelect = document.createElement("select");
  granSelect.id = "flow-chart-granularity";
  granSelect.className = "board-owner-filter-select";
  granSelect.setAttribute("aria-label", "Bucket size for completion chart");

  for (const [value, label] of /** @type {const} */ ([
    ["weekly", "Weekly"],
    ["monthly", "Monthly"],
  ])) {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    granSelect.append(o);
  }
  granSelect.value = granularity;

  granSelect.addEventListener("change", () => {
    const v = granSelect.value;
    const next =
      v === "monthly" ? "monthly" : /** @type {Granularity} */ ("weekly");
    void (async () => {
      try {
        await patchLocalUserChartsGranularity(next);
      } catch {
        /* static host / offline — still update URL */
      }
      const u = new URL(window.location.href);
      u.searchParams.set("g", next);
      window.location.href = u.pathname + u.search + u.hash;
    })();
  });

  granWrap.append(granLabel, granSelect);
  topLeft.append(brand, titleOrPicker);

  const {
    toggle: filterToggle,
    panel: filterPanel,
  } = createCollapsibleFiltersPanel({
    open: chartsFiltersOpen,
    onOpenChange: (open) => {
      chartsFiltersOpen = open;
    },
    panelId: CHARTS_FILTERS_PANEL_ID,
    children: [granWrap, createMarkersPanel(model, flowCtx.activeSlug)],
  });

  const topActions = document.createElement("div");
  topActions.className = "board-top-actions";

  const navMenu = createFlowNavMenu({ current: "charts" });

  topActions.append(filterToggle, navMenu);
  top.append(topLeft, topActions);

  const body = document.createElement("div");
  body.className = "charts-body";

  /** @param {string} label @param {string} value */
  const stat = (label, value) => {
    const span = document.createElement("span");
    span.className = "charts-stat";
    const strong = document.createElement("strong");
    strong.textContent = value;
    span.append(label, strong);
    return span;
  };
  /** @param {...HTMLElement} children */
  const statsRow = (...children) => {
    const row = document.createElement("div");
    row.className = "charts-cycle-stats";
    row.append(...children);
    return row;
  };
  /** @param {...HTMLElement} children */
  const footerOf = (...children) => {
    const wrap = document.createElement("div");
    wrap.className = "charts-card-footer";
    wrap.append(...children);
    return wrap;
  };
  const unit = granularity === "monthly" ? "month" : "week";
  const timeMarkers = markers.filter((m) => {
    const ms = Date.parse(`${m.date}T00:00:00Z`);
    return ms >= timeDomain.tLo && ms <= timeDomain.tHi;
  });
  const markerNote = markerSentence(timeMarkers);

  // ── Throughput ──
  const filledCompletions = fillPeriods(buckets, granularity);
  const completionAvg = rollingMean(
    filledCompletions.map((b) => b.n),
    ROLLING_WINDOW
  );
  const latestAvg = completionAvg[completionAvg.length - 1];
  const cardCompletions = createChartCard({
    title: "Completions",
    note:
      `How many cards were closed in each ${unit} (UTC). The line is the average of the last ${ROLLING_WINDOW} ${unit}s, so one slow or busy ${unit} doesn't read as a trend. Hover a bar for its count.`,
    plot: (size) =>
      renderCompletionsPlot(buckets, granularity, timeDomain, size, markers),
    error: chartLoadError(completionData),
    summary:
      completionsSummary(buckets, granularity, labelPeriod) +
      (latestAvg != null
        ? ` ${ROLLING_WINDOW}-${unit} average now ${latestAvg.toFixed(1)}.`
        : "") +
      markerNote,
    table: {
      columns: ["Period", "Cards closed", `${ROLLING_WINDOW}-${unit} average`],
      rows: filledCompletions.map((b, i) => [
        labelPeriod(b.t),
        b.n,
        completionAvg[i] == null ? "—" : /** @type {number} */ (completionAvg[i]).toFixed(1),
      ]),
    },
    footer: () =>
      footerOf(
        statsRow(
          (() => {
            const row = stat("Total ", String(totalClosedCards));
            row.append(" closed cards");
            return row;
          })()
        ),
        renderStaticLegend(
          filledCompletions.length >= ROLLING_WINDOW
            ? [{ label: `${ROLLING_WINDOW}-${unit} average`, color: "var(--text)", shape: "line" }]
            : []
        )
      ),
  });

  const arrivalRows = arrivalsVsCompletions(arrivalBuckets, buckets, granularity);
  const arrivalsError = chartLoadError(arrivalData) ?? chartLoadError(completionData);
  const cardArrivals = createChartCard({
    title: "Arrivals vs. completions",
    note:
      `Cards created (arrived) and closed in each ${unit}. When arrivals stay above completions, open work is piling up; when completions lead, the backlog is shrinking.`,
    plot: (size) => renderArrivalsPlot(arrivalRows, granularity, timeDomain, size, markers),
    error: arrivalsError,
    summary: arrivalsSummary(arrivalRows, granularity) + markerNote,
    table: arrivalsTable(arrivalRows, labelPeriod),
    footer: () =>
      renderStaticLegend(
        arrivalRows.length
          ? [
              { label: "Arrived", color: ARRIVED_COLOR, shape: "line" },
              { label: "Closed", color: CLOSED_COLOR, shape: "line" },
            ]
          : []
      ),
  });

  // ── Flow ──
  const cumulativeFlowSeries = Array.isArray(cumulativeFlowData.series)
    ? /** @type {{ key: string, label: string, index: number }[]} */ (
        cumulativeFlowData.series
      )
    : [];
  const cumulativeHidden = new Set();
  const cumulativeState = createChartState();
  const cardCumulativeFlow = createChartCard({
    title: "Cumulative flow",
    note:
      "How many cards sat in each column at the end of each period, from board snapshots, with Done as a running total of cards closed. Bands that widen over time mean work is arriving faster than it finishes; a rising Done band means it's getting finished. Click a column in the key to hide it.",
    plot: (size) =>
      renderStackedAreaPlot(cumulativeFlowData, granularity, timeDomain, size, {
        ariaLabel: `Cumulative flow by column per ${granularity} period (UTC buckets)`,
        xLabel: "Period (UTC)",
        yLabel: "Cards",
        emptyLabel: "No snapshot or completion data yet.",
        stackSeries: cumulativeFlowStackSeries(cumulativeFlowSeries),
        hidden: cumulativeHidden,
        markers,
      }),
    error: chartLoadError(cumulativeFlowData),
    summary: cumulativeFlowSummary(cumulativeFlowData, labelPeriod) + markerNote,
    table: stackTable(cumulativeFlowData, labelPeriod),
    state: cumulativeState,
    footer: () =>
      renderSwimlaneStackLegend(cumulativeFlowData, {
        hidden: cumulativeHidden,
        state: cumulativeState,
      }),
  });

  const swimlaneHidden = new Set();
  const swimlaneState = createChartState();
  const cardStack = createChartCard({
    title: "Completions by swimlane",
    note:
      "Cards closed in each period, split by swimlane. The total height matches Completions; each band shows how much of that work came from one swimlane. Click a swimlane in the key to hide it.",
    plot: (size) =>
      renderStackedAreaPlot(swimlaneStackData, granularity, timeDomain, size, {
        ariaLabel: `Completions by swimlane per ${granularity} period (UTC buckets)`,
        xLabel: "Close period (UTC)",
        yLabel: "Completions",
        emptyLabel: "No completions with a close date yet.",
        hidden: swimlaneHidden,
        markers,
      }),
    error: chartLoadError(swimlaneStackData),
    summary: swimlaneCompletionsSummary(swimlaneStackData) + markerNote,
    table: stackTable(swimlaneStackData, labelPeriod),
    state: swimlaneState,
    footer: () =>
      renderSwimlaneStackLegend(swimlaneStackData, {
        hidden: swimlaneHidden,
        state: swimlaneState,
      }),
  });

  // ── Cycle time ──
  const cycleStatsRow = () =>
    statsRow(
      stat("Median ", fmtDays(cycleStats.median)),
      stat("85th percentile ", fmtDays(cycleStats.p85)),
      stat("n = ", String(cycleStats.count))
    );
  const cardCycle = createChartCard({
    title: "Cycle time (created → closed)",
    note:
      "Days from when each card was created to when it was closed. Each dot is a closed card; the stepped line is each period's median. The 50% and 85% lines cover every card: 85% closed within the 85% line (shown once 5 or more cards have closed). Click a dot to find that card.",
    plot: (size) =>
      renderCycleTimePlot(cycleData, cycleStats, granularity, timeDomain, size, {
        markers,
        hrefOf: closedCardHref,
      }),
    error: chartLoadError(cycleData),
    summary: cycleTimeSummary(cycleStats) + markerNote,
    table: {
      columns: ["Card", "Closed", "Cycle time (days)"],
      rows: cyclePoints
        .map((p) => ({ p, ms: cyclePointClosedMs(p) }))
        .filter(({ p, ms }) => Number.isFinite(ms) && Number.isFinite(p.d))
        .sort((a, b) => a.ms - b.ms)
        .map(({ p, ms }) => [
          p.card
            ? { text: p.title || p.card, href: closedCardHref(p) }
            : "—",
          formatCloseDateLabel(new Date(ms).toISOString()),
          p.d.toFixed(2),
        ]),
    },
    footer: cycleStatsRow,
  });

  const cycleBins = histogramBins(cycleCards.map((c) => c.d));
  const cardCycleHistogram = createChartCard({
    title: "Cycle time distribution",
    note:
      "How many closed cards took how long, from created to closed. A long tail to the right means some work takes far longer than usual; the 85% line is a fair answer to \u201chow long will a card take?\u201d",
    plot: (size) => renderCycleHistogramPlot(cycleBins, cycleStats, size),
    error: chartLoadError(cycleData),
    summary: cycleHistogramSummary(cycleBins),
    table: cycleHistogramTable(cycleBins),
    footer: cycleStatsRow,
  });

  // ── Open work ──
  const overP85 =
    cycleStats.p85 != null
      ? ageingCards.filter((c) => c.ageDays > /** @type {number} */ (cycleStats.p85)).length
      : null;
  const cardAgeing = createChartCard({
    title: "Work item ageing",
    note:
      "Each open card as a dot in its column, by how many days it has been open, against the cycle time median and 85th percentile. A card above the 85% line is already older than 85% of finished work took: check whether it's stuck. Click a dot to open the card.",
    plot: (size) =>
      renderAgeingPlot(ageingCards, ageingColumns, cycleStats, size, openCardHref),
    error: chartLoadError(ageDistData),
    summary: ageingSummary(ageingCards, ageingColumns, cycleStats),
    table: ageingTable(ageingCards, ageingColumns, openCardHref),
    footer: () =>
      footerOf(
        renderStaticLegend(
          ageingCards.length
            ? cycleStats.median == null
              ? [{ label: "Open card", color: AGEING_COLORS.ok, shape: "dot" }]
              : [
                  { label: "Younger than median", color: AGEING_COLORS.ok, shape: "dot" },
                  { label: "Older than median", color: AGEING_COLORS["over-median"], shape: "dot" },
                  ...(cycleStats.p85 != null
                    ? [{ label: "Older than 85th percentile", color: AGEING_COLORS["over-p85"], shape: "dot" }]
                    : []),
                ]
            : []
        ),
        overP85 != null && ageingCards.length
          ? statsRow(stat("Older than 85th percentile ", String(overP85)))
          : statsRow()
      ),
  });

  const columnHidden = new Set();
  const columnState = createChartState();
  const cardColumnStack = createChartCard({
    title: "Open cards by column",
    note:
      "Open cards in each column right now, split by swimlane. A tall column can point to a bottleneck: work piling up faster than the next column takes it. Click a swimlane in the key to hide it.",
    plot: (size) => renderColumnStackPlot(columnStackData, size, columnHidden),
    error: chartLoadError(columnStackData),
    summary: columnStackSummary(columnStackData),
    table: columnStackTable(columnStackData),
    state: columnState,
    footer: () =>
      renderSwimlaneStackLegend(columnStackData, {
        hidden: columnHidden,
        state: columnState,
      }),
  });

  const cardAge = createChartCard({
    title: "Age of open cards",
    note:
      "How long open cards have existed, in days since each was created (UTC). Bars to the right are older work worth checking: it may be stuck, blocked or no longer needed.",
    plot: (size) => renderAgeDistributionPlot(ageDistData, size),
    error: chartLoadError(ageDistData),
    summary: ageSummary(ageDistData),
    table: ageTable(ageDistData),
    footer: () =>
      statsRow(stat("Median ", fmtDays(ageMedianDays)), stat("n = ", String(ageCount))),
  });

  // ── Forecast ──
  const cardForecast = createForecastCard({
    weeklyCompletionData,
    defaultRemaining: Math.max(1, Number(columnStackData.totalOpen) || ageCount || 10),
  });

  const dashboard = document.createElement("div");
  dashboard.className = "charts-dashboard";
  dashboard.append(
    cardCompletions,
    cardArrivals,
    cardCumulativeFlow,
    cardStack,
    cardCycle,
    cardCycleHistogram,
    cardAgeing,
    cardColumnStack,
    cardAge,
    cardForecast
  );

  body.append(dashboard);
  root.append(top, filterPanel, body);
  return root;
}

async function main() {
  void initFlowTheme();
  const mount = document.getElementById("app");
  if (!mount) return;

  const params = new URLSearchParams(window.location.search);
  const gParam = params.get("g");
  /** @type {Granularity} */
  let granularity = "weekly";
  if (gParam != null && gParam !== "") {
    granularity =
      gParam.toLowerCase() === "monthly" ? "monthly" : "weekly";
  }

  setFlowDocumentTitle("Charts");
  mount.innerHTML = `<div class="app-loading">Loading…</div>`;

  try {
    if (gParam == null || gParam === "") {
      const profile = await fetchLocalUserProfile();
      const saved = String(profile.chartsGranularity ?? "")
        .trim()
        .toLowerCase();
      if (saved === "monthly" || saved === "weekly") {
        granularity = /** @type {Granularity} */ (saved);
      }
    }

    const { boards, activeSlug } = await resolveActiveBoardSelection();
    const flowCtx = { boards, activeSlug };
    const text = await fetchBoardIni(activeSlug);
    let model = parseBoardIni(text);
    model = enrichAggregateBoardModel(model, boards);
    if (model.columns.length === 0) {
      mount.innerHTML = `<div class="app-error">No columns found in board.ini.</div>`;
      return;
    }
    const boardSlug = boardSlugFrom(model.board);
    const requests = {
      completionData: fetchCompletionBuckets(boardSlug, granularity),
      // The forecast samples weeks, whatever the page is grouped by.
      weeklyCompletionData:
        granularity === "weekly" ? null : fetchCompletionBuckets(boardSlug, "weekly"),
      arrivalData: fetchArrivalBuckets(boardSlug, granularity),
      cycleData: fetchCycleTimeScatter(boardSlug, granularity),
      swimlaneStackData: fetchCompletionSwimlaneStack(boardSlug, granularity),
      cumulativeFlowData: fetchCumulativeFlowStack(boardSlug, granularity),
      columnStackData: fetchColumnSwimlaneStack(boardSlug),
      ageDistData: fetchCardAgeDistribution(boardSlug),
    };
    if (!requests.weeklyCompletionData) {
      requests.weeklyCompletionData = requests.completionData;
    }
    const keys = Object.keys(requests);
    const settled = await Promise.allSettled(Object.values(requests));
    // Each chart loads on its own: a failure becomes that chart's error.
    const data = /** @type {ChartsData} */ (
      Object.fromEntries(
        settled.map((r, i) => [
          keys[i],
          r.status === "fulfilled"
            ? r.value
            : /** @type {ChartLoadFailure} */ ({
                loadError:
                  r.reason instanceof Error ? r.reason.message : String(r.reason),
              }),
        ])
      )
    );

    mount.replaceChildren();
    mount.append(renderChartsShell(model, granularity, data, flowCtx));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    mount.innerHTML = `<div class="app-error">Could not load chart: ${escapeHtml(msg)}</div>`;
  }
}

document.addEventListener("flow:refresh-board", () => {
  void main();
});

document.addEventListener("flow:active-board-changed", () => {
  void main();
});

void main();
