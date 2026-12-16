import assert from "node:assert";
import { Given, Then, When } from "@cucumber/cucumber";
import {
  completedClosedInWhenRange,
  completedWhenRangeBoundsMs,
  resolveTimeZone,
} from "../../server/analytics/time.js";
import {
  cycleDaysOf,
  parseCompletedSort,
  summarizeCompletedRows,
} from "../../server/analytics/completedInsights.js";

When(
  "I parse the completed sort {string} and direction {string}",
  function (sort, dir) {
    this.completedSort = parseCompletedSort(sort, dir);
  }
);

Then("the completed sort should be {string} {string}", function (sort, dir) {
  assert.deepStrictEqual(this.completedSort, { sort, dir });
});

When(
  "I work out the cycle days from {string} to {string}",
  function (created, closed) {
    this.cycleDays = cycleDaysOf({ created, closed });
  }
);

Then("the cycle days should be null", function () {
  assert.strictEqual(this.cycleDays, null);
});

Then("the cycle days should equal {float}", function (expected) {
  assert.ok(Math.abs(this.cycleDays - expected) < 1e-9, String(this.cycleDays));
});

Given("completed rows closed at:", function (table) {
  this.completedRows = table.hashes();
});

Given("the visitor time zone is {string}", function (timeZone) {
  this.completedTimeZone = timeZone;
});

When(
  "I summarize the completed rows at {string} over {int} weeks",
  function (nowIso, weeks) {
    this.completedSummary = summarizeCompletedRows(
      this.completedRows,
      Date.parse(nowIso),
      { weeks, timeZone: this.completedTimeZone }
    );
  }
);

Then("the completed summary weeks should be:", function (table) {
  const want = table.hashes().map((r) => ({
    t: r.t,
    n: Number(r.n),
    medianDays: r.medianDays === "" ? null : Number(r.medianDays),
  }));
  assert.deepStrictEqual(this.completedSummary.weekly, want);
});

Then("the completed summary count should be {int}", function (expected) {
  assert.strictEqual(this.completedSummary.count, expected);
});

When("I resolve the time zone {string}", function (raw) {
  this.resolvedTimeZone = resolveTimeZone(raw);
});

Then("the resolved time zone should be {string}", function (expected) {
  assert.strictEqual(this.resolvedTimeZone, expected);
});

When(
  "I work out the completed range {string} in {string} at now {string}",
  function (when, timeZone, nowIso) {
    this.completedRange = completedWhenRangeBoundsMs(when, Date.parse(nowIso), timeZone);
  }
);

Then(
  "the completed range should run from {string} to {string}",
  function (fromIso, toIso) {
    assert.deepStrictEqual(
      {
        from: new Date(this.completedRange.startMs).toISOString(),
        to: new Date(this.completedRange.endMs).toISOString(),
      },
      { from: fromIso, to: toIso }
    );
  }
);

When(
  "I check completedClosedInWhenRange with when {string} and closed {string} at now {string} in {string}",
  function (when, closed, nowIso, timeZone) {
    this.closedWhenRangeMatch = completedClosedInWhenRange(
      closed,
      when,
      Date.parse(nowIso),
      timeZone
    );
  }
);

Then(
  "the completed summary should have {int} points, the last closed {string}",
  function (n, lastClosed) {
    const points = this.completedSummary.points;
    assert.strictEqual(points.length, n, JSON.stringify(points));
    assert.strictEqual(points.at(-1).closed, lastClosed);
  }
);

Then("the completed summary cycle count should be {int}", function (n) {
  assert.strictEqual(this.completedSummary.cycle.count, n);
});
