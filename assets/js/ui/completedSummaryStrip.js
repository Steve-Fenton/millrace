import {
  binPastP85,
  completedSummaryTiles,
  formatDays,
  pointPastP85,
  summaryPointTip,
  summaryWeekTip,
} from "../models/completedSummary.js";
import { createChartInfo } from "./chartInfo.js";

/**
 * Observable Plot, from the vendor script tag on the page (it sets
 * `window.Plot`). Without it the tiles still show their numbers.
 */
const Plot = /** @type {any} */ (globalThis).Plot;

/**
 * Sparkline height in pixels. Each sparkline is drawn at its tile's real
 * width, and redrawn when that changes.
 */
const SPARK_HEIGHT = 40;

/**
 * A drawn sparkline and, for its tooltip, where each bar or dot sits in it
 * (pixels from the left, and for a dot from the top) with the text to show
 * for it. The tips are HTML rather than Plot's own, because a 40px-tall
 * chart has no room inside it for a tip of several lines.
 * @typedef {{ x: number, y?: number, text: string }} SparkTip
 * @typedef {{ chart: SVGElement | HTMLElement, tips: SparkTip[] }} Spark
 */

/** @param {string} iso */
const dayLabel = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** @param {string} iso */
const weekLabel = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/**
 * Shared Plot options for a sparkline: no axes, no margins.
 * @param {string} ariaLabel
 * @param {number} width
 */
function sparkFrame(ariaLabel, width) {
  return {
    width,
    height: SPARK_HEIGHT,
    margin: 0,
    marginTop: 3,
    marginBottom: 1,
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

/**
 * @param {import("../models/completedSummary.js").SummaryWeek[]} weekly
 * @param {number} width
 */
function throughputSpark(weekly, width) {
  const max = Math.max(1, ...weekly.map((w) => w.n));
  const chart = Plot.plot({
    ...sparkFrame("Cards closed each week", width),
    x: { type: "band", axis: null, padding: 0.25 },
    y: { axis: null, domain: [0, max] },
    marks: [
      Plot.barY(weekly, {
        x: "t",
        y: "n",
        fill: (_, i) => (i === weekly.length - 1 ? "var(--text-muted)" : "var(--accent-solid)"),
        rx: 1,
      }),
      Plot.ruleY([0], { stroke: "var(--border)" }),
    ],
  });
  const x = chart.scale("x");
  return {
    chart,
    tips: weekly.map((w) => ({
      x: x.apply(w.t) + x.bandwidth / 2,
      text: summaryWeekTip(w, weekLabel),
    })),
  };
}

/**
 * A mini cycle time scatterplot: one dot per card closed in the summary's
 * weeks, placed by when it closed (across) and how long it took (up), with
 * a dashed line at the 85th percentile. Dots above it are orange.
 * @param {import("../models/completedSummary.js").SummaryPoint[]} points
 * @param {import("../models/completedSummary.js").SummaryWeek[]} weekly
 * @param {number | null} p85
 * @param {number} width
 */
function cycleSpark(points, weekly, p85, width) {
  if (points.length === 0) return null;
  const dots = points.map((p) => ({ ...p, date: new Date(p.closed) }));
  const max = Math.max(1, p85 ?? 0, ...dots.map((p) => p.d));
  const from = weekly.length > 0 ? new Date(weekly[0].t) : dots[0].date;
  const to = new Date(Math.max(Date.now(), dots.at(-1)?.date.getTime() ?? 0));
  const chart = Plot.plot({
    ...sparkFrame("Cycle time of each card closed in the last ten weeks", width),
    marginLeft: 3,
    marginRight: 3,
    marginTop: 4,
    marginBottom: 3,
    x: { type: "utc", axis: null, domain: [from, to] },
    y: { axis: null, domain: [0, max] },
    marks: [
      Plot.ruleY([0], { stroke: "var(--border)" }),
      p85 != null
        ? Plot.ruleY([p85], { stroke: "var(--text-muted)", strokeDasharray: "3,3", strokeOpacity: 0.8 })
        : null,
      Plot.dot(dots, {
        x: "date",
        y: "d",
        r: 2.25,
        fill: (p) => (pointPastP85(p.d, p85) ? "var(--warning)" : "var(--accent-solid)"),
        fillOpacity: 0.85,
      }),
    ],
  });
  const x = chart.scale("x");
  const y = chart.scale("y");
  return {
    chart,
    tips: dots.map((p) => ({
      x: x.apply(p.date),
      y: y.apply(p.d),
      text: summaryPointTip(p, p85, dayLabel),
    })),
  };
}

/**
 * @param {import("../models/completedSummary.js").SummaryBin[]} bins
 * @param {number | null} p85
 * @param {number} width
 */
function spreadSpark(bins, p85, width) {
  if (bins.length === 0) return null;
  const max = Math.max(1, ...bins.map((b) => b.n));
  const chart = Plot.plot({
    ...sparkFrame("How many cards took how long", width),
    x: { axis: null, domain: [0, bins.at(-1)?.hi ?? 1] },
    y: { axis: null, domain: [0, max] },
    marks: [
      Plot.rectY(bins, {
        x1: "lo",
        x2: "hi",
        y: "n",
        insetLeft: 1,
        insetRight: 1,
        fill: (b) => (binPastP85(b, p85) ? "var(--warning)" : "var(--accent-solid)"),
      }),
      Plot.ruleY([0], { stroke: "var(--border)" }),
    ],
  });
  const x = chart.scale("x");
  return {
    chart,
    tips: bins.map((b) => ({
      x: x.apply((b.lo + b.hi) / 2),
      text: [
        `${formatDays(b.lo)} to ${formatDays(b.hi)}`,
        `${b.n} ${b.n === 1 ? "card" : "cards"}`,
        binPastP85(b, p85) ? "Slowest 15%" : null,
      ]
        .filter(Boolean)
        .join("\n"),
    })),
  };
}

/**
 * A box that draws a sparkline at its own width once it is on the page, and
 * again whenever that width changes. Pointing at it shows the nearest bar's
 * or dot's figures in a tip under the sparkline, kept inside the box, with a
 * guide line at that bar, or a ring round that dot.
 * @param {(width: number) => Spark | null} draw
 */
function createSparkHost(draw) {
  const host = document.createElement("div");
  host.className = "complete-summary__spark-host";
  const guide = document.createElement("div");
  guide.className = "complete-summary__guide";
  guide.hidden = true;
  const ring = document.createElement("div");
  ring.className = "complete-summary__ring";
  ring.hidden = true;
  const tip = document.createElement("div");
  tip.className = "complete-summary__tip";
  tip.hidden = true;

  /** @type {Spark["tips"]} */
  let tips = [];
  let drawnWidth = 0;
  const render = () => {
    const width = Math.floor(host.clientWidth);
    if (width <= 0 || width === drawnWidth) return;
    drawnWidth = width;
    /** @type {Spark | null} */
    let spark = null;
    try {
      spark = draw(width);
    } catch (e) {
      console.error(e);
    }
    tips =
      spark?.tips.filter((t) => Number.isFinite(t.x) && (t.y == null || Number.isFinite(t.y))) ??
      [];
    if (spark) spark.chart.classList.add("complete-summary__spark");
    host.classList.toggle(
      "complete-summary__spark-host--points",
      tips.some((t) => t.y != null)
    );
    host.replaceChildren(...(spark ? [spark.chart] : []), guide, ring, tip);
    hide();
  };
  const hide = () => {
    guide.hidden = true;
    ring.hidden = true;
    tip.hidden = true;
  };

  host.addEventListener("pointermove", (e) => {
    if (tips.length === 0) return;
    const box = host.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    /** @param {SparkTip} t */
    const dist = (t) => (t.y == null ? Math.abs(t.x - px) : Math.hypot(t.x - px, t.y - py));
    const near = tips.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    tip.textContent = near.text;
    tip.hidden = false;
    if (near.y == null) {
      guide.hidden = false;
      ring.hidden = true;
      guide.style.left = `${Math.round(near.x)}px`;
    } else {
      guide.hidden = true;
      ring.hidden = false;
      ring.style.left = `${Math.round(near.x)}px`;
      ring.style.top = `${Math.round(near.y)}px`;
    }
    const w = tip.offsetWidth;
    tip.style.left = `${Math.round(Math.max(0, Math.min(box.width - w, near.x - w / 2)))}px`;
  });
  host.addEventListener("pointerleave", hide);

  new ResizeObserver(render).observe(host);
  return host;
}

/**
 * The Completed page's summary strip: three tiles, each a number, a line of
 * detail and a sparkline, for the cards closed in the last ten weeks that
 * match the filters.
 * @param {import("../models/completedSummary.js").CompletedSummary | undefined} summary
 * @returns {HTMLElement | null} null when the response has no summary
 */
export function createCompletedSummaryStrip(summary) {
  if (!summary || typeof summary !== "object") return null;
  const weekly = Array.isArray(summary.weekly) ? summary.weekly : [];
  const bins = Array.isArray(summary.histogram) ? summary.histogram : [];
  const points = Array.isArray(summary.points) ? summary.points : [];
  const p85 = summary.cycle?.p85 ?? null;

  const strip = document.createElement("section");
  strip.className = "complete-summary";
  strip.setAttribute("aria-label", "Summary of the cards shown");

  for (const tile of completedSummaryTiles(summary)) {
    const el = document.createElement("div");
    el.className = `complete-summary__tile complete-summary__tile--${tile.key}`;

    const label = document.createElement("div");
    label.className = "complete-summary__label";
    const labelText = document.createElement("span");
    labelText.textContent = tile.label;
    label.append(labelText, createChartInfo(tile.label, tile.info));

    const value = document.createElement("div");
    value.className = "complete-summary__value";
    value.textContent = tile.value;

    const detail = document.createElement("div");
    detail.className = "complete-summary__detail";
    detail.textContent = tile.detail;

    el.append(label, value);

    if (Plot) {
      /** @type {(width: number) => Spark | null} */
      const draw =
        tile.key === "throughput"
          ? (w) => (weekly.length > 0 ? throughputSpark(weekly, w) : null)
          : tile.key === "cycle"
            ? (w) => cycleSpark(points, weekly, p85, w)
            : (w) => spreadSpark(bins, p85, w);
      el.append(createSparkHost(draw));
    }

    el.append(detail);
    strip.append(el);
  }
  return strip;
}
