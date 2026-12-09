import assert from "node:assert";
import { Given, Then } from "@cucumber/cucumber";
import {
  ageSummary,
  ageingBand,
  ageingSummary,
  ageingTable,
  arrivalsSummary,
  arrivalsTable,
  arrivalsVsCompletions,
  columnStackSummary,
  columnStackTable,
  completionsSummary,
  cumulativeFlowSummary,
  cycleTimeStats,
  cycleTimeSummary,
  cycleHistogramTable,
  cycleTimeTable,
  fillPeriods,
  forecastHowMany,
  forecastUnavailableReason,
  forecastWhen,
  histogramBins,
  median,
  percentileNearestRank,
  rollingMean,
  stackTable,
  swimlaneCompletionsSummary,
  weeklyThroughputSamples,
} from "../../assets/js/models/chartData.js";

/** @param {string} raw */
const list = (raw) => (raw.trim() ? raw.split(",").map((v) => v.trim()) : []);
/** @param {number | null} v */
const show = (v) => (v == null ? "none" : String(v));
/** Dates in these scenarios label themselves (YYYY-MM-DD). */
const isoDay = (iso) => iso.slice(0, 10);
/** @param {(string | number)[][]} rows */
const rowsText = (rows) => rows.map((r) => r.join("|")).join(";");
/** "a=1|b=2" → { a: 1, b: 2 } */
const counts = (raw) =>
  Object.fromEntries(
    raw.split("|").filter(Boolean).map((kv) => {
      const [k, v] = kv.split("=");
      return [k, Number(v)];
    })
  );
/** "key:Label,key2:Label 2" → series */
const seriesOf = (raw) =>
  list(raw).map((s) => {
    const [key, label] = s.split(":");
    return { key, label };
  });

Given("the chart values {string}", function (raw) {
  this.chartValues = list(raw).map(Number);
});

Then("the {int}th percentile should be {string}", function (p, expected) {
  assert.strictEqual(show(percentileNearestRank(this.chartValues, p)), expected);
});

Then("the median should be {string}", function (expected) {
  assert.strictEqual(show(median(this.chartValues)), expected);
});

Given("cycle times of {string} days", function (raw) {
  this.cycleStats = cycleTimeStats(list(raw).map((d) => ({ d: Number(d) })));
});

Then("the cycle time 85th percentile should be {string}", function (expected) {
  assert.strictEqual(show(this.cycleStats.p85), expected);
});

Then("the cycle time summary should be {string}", function (expected) {
  assert.strictEqual(cycleTimeSummary(this.cycleStats), expected);
});

Given("cycle time cards closed {string}", function (raw) {
  this.cycleCards = list(raw).map((entry) => {
    const [day, d] = entry.split(":");
    return { closed: `${day}T12:00:00.000Z`, d: Number(d) };
  });
});

Then("the cycle time table rows should be {string}", function (expected) {
  assert.strictEqual(rowsText(cycleTimeTable(this.cycleCards, isoDay).rows), expected);
});

Given("completion buckets {string}", function (raw) {
  this.completionBuckets = list(raw).map((entry) => {
    const [day, n] = entry.split(":");
    return { t: `${day}T00:00:00.000Z`, n: Number(n) };
  });
});

Then("the weekly completions summary should be {string}", function (expected) {
  assert.strictEqual(
    completionsSummary(this.completionBuckets, "weekly", isoDay),
    expected
  );
});

Given(
  "a stack payload with series {string} and buckets {string}",
  function (seriesRaw, bucketsRaw) {
    this.stackPayload = {
      series: seriesOf(seriesRaw),
      buckets: list(bucketsRaw).map((entry) => {
        const [day, c] = entry.split(":");
        return { t: `${day}T00:00:00.000Z`, counts: counts(c) };
      }),
    };
  }
);

Then("the stack table rows should be {string}", function (expected) {
  assert.strictEqual(rowsText(stackTable(this.stackPayload, isoDay).rows), expected);
});

Then("the swimlane completions summary should be {string}", function (expected) {
  assert.strictEqual(swimlaneCompletionsSummary(this.stackPayload), expected);
});

Then("the cumulative flow summary should be {string}", function (expected) {
  assert.strictEqual(cumulativeFlowSummary(this.stackPayload, isoDay), expected);
});

Given(
  "a column stack payload with series {string} and columns {string}",
  function (seriesRaw, columnsRaw) {
    this.columnPayload = {
      series: seriesOf(seriesRaw),
      columns: list(columnsRaw).map((entry) => {
        const [key, label, c] = entry.split(":");
        return { key, label, counts: counts(c) };
      }),
    };
  }
);

Then("the column stack table rows should be {string}", function (expected) {
  assert.strictEqual(rowsText(columnStackTable(this.columnPayload).rows), expected);
});

Then("the column stack summary should be {string}", function (expected) {
  assert.strictEqual(columnStackSummary(this.columnPayload), expected);
});

Given(
  "an age payload with bins {string} median {float} and count {int}",
  function (binsRaw, medianDays, count) {
    this.agePayload = {
      bins: list(binsRaw).map((entry) => {
        const [label, n] = entry.split(":");
        return { label, n: Number(n) };
      }),
      medianDays,
      count,
    };
  }
);

Then("the age summary should be {string}", function (expected) {
  assert.strictEqual(ageSummary(this.agePayload), expected);
});

/** "2026-11-02:1,2026-11-09:5" → buckets */
const bucketsOf = (raw) =>
  list(raw).map((s) => {
    const [day, n] = s.split(":");
    return { t: `${day}T00:00:00.000Z`, n: Number(n) };
  });
const nums = (raw) => list(raw).map(Number);

Then(
  "filling weekly buckets {string} should give {string}",
  function (raw, expected) {
    const got = fillPeriods(bucketsOf(raw), "weekly")
      .map((b) => `${isoDay(b.t)}:${b.n}`)
      .join(",");
    assert.strictEqual(got, expected);
  }
);

Then(
  "filling monthly buckets {string} should give {string}",
  function (raw, expected) {
    const got = fillPeriods(bucketsOf(raw), "monthly")
      .map((b) => `${isoDay(b.t)}:${b.n}`)
      .join(",");
    assert.strictEqual(got, expected);
  }
);

Then(
  "the {int}-period rolling mean of {string} should be {string}",
  function (window, raw, expected) {
    const got = rollingMean(nums(raw), window).map(show).join(",");
    assert.strictEqual(got, expected);
  }
);

Given(
  "weekly arrivals {string} and completions {string}",
  function (arrivals, completions) {
    this.arrivalRows = arrivalsVsCompletions(
      bucketsOf(arrivals),
      bucketsOf(completions),
      "weekly"
    );
  }
);

Then("the arrivals table rows should be {string}", function (expected) {
  assert.strictEqual(rowsText(arrivalsTable(this.arrivalRows, isoDay).rows), expected);
});

Then("the arrivals summary should be {string}", function (expected) {
  assert.strictEqual(arrivalsSummary(this.arrivalRows, "weekly"), expected);
});

Given(
  "open cards {string} in columns {string}",
  function (cardsRaw, colsRaw) {
    // "A:Alpha:1:30" = card id, title, column index, age in days
    this.ageingCards = list(cardsRaw).map((s) => {
      const [card, title, col, age] = s.split(":");
      return { card, title, columnIndex: Number(col), ageDays: Number(age) };
    });
    this.ageingColumns = list(colsRaw).map((s) => {
      const [index, label] = s.split(":");
      return { index: Number(index), label };
    });
  }
);

Then(
  "with a cycle time median of {float} and 85th percentile of {float} the ageing summary should be {string}",
  function (med, p85, expected) {
    assert.strictEqual(
      ageingSummary(this.ageingCards, this.ageingColumns, { median: med, p85 }),
      expected
    );
  }
);

Then("the ageing table rows should be {string}", function (expected) {
  const table = ageingTable(this.ageingCards, this.ageingColumns, (c) => `#${c.card}`);
  const text = table.rows
    .map((r) => r.map((cell) => (typeof cell === "object" ? `${cell.text}<${cell.href}>` : cell)).join("|"))
    .join(";");
  assert.strictEqual(text, expected);
});

Then(
  "an age of {float} days against median {float} and 85th percentile {float} should be {string}",
  function (age, med, p85, expected) {
    assert.strictEqual(ageingBand(age, { median: med, p85 }), expected);
  }
);

Then(
  "the cycle time histogram of {string} should have rows {string}",
  function (raw, expected) {
    assert.strictEqual(rowsText(cycleHistogramTable(histogramBins(nums(raw))).rows), expected);
  }
);

Given(
  "weekly completions {string} as of {string}",
  function (raw, today) {
    this.samples = weeklyThroughputSamples(bucketsOf(raw), Date.parse(`${today}T12:00:00Z`));
  }
);

Then("the forecast samples should be {string}", function (expected) {
  assert.strictEqual(this.samples.join(","), expected);
});

Then("the forecast should not be available because {string}", function (expected) {
  assert.strictEqual(forecastUnavailableReason(this.samples), expected);
});

Then("the forecast should be available", function () {
  assert.strictEqual(forecastUnavailableReason(this.samples), null);
});

Then(
  "finishing {int} cards should take {int} weeks at every confidence",
  function (remaining, weeks) {
    const w = forecastWhen(this.samples, remaining, { trials: 500 });
    assert.deepStrictEqual([w.p50, w.p85, w.p95], [weeks, weeks, weeks]);
  }
);

Then(
  "the next {int} weeks should finish {int} cards at every confidence",
  function (weeks, n) {
    const h = forecastHowMany(this.samples, weeks, { trials: 500 });
    assert.deepStrictEqual([h.p50, h.p85, h.p95], [n, n, n]);
  }
);

Then(
  "the forecast percentiles for {int} cards should run later with more confidence",
  function (remaining) {
    const w = forecastWhen(this.samples, remaining);
    assert.ok(w.p50 <= w.p85 && w.p85 <= w.p95, JSON.stringify(w));
    const again = forecastWhen(this.samples, remaining);
    assert.deepStrictEqual([again.p50, again.p85, again.p95], [w.p50, w.p85, w.p95], "same history, same forecast");
  }
);
