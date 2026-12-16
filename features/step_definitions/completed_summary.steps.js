import assert from "node:assert";
import { Given, Then, When } from "@cucumber/cucumber";
import {
  binPastP85,
  completedSummaryTiles,
  cycleCellModel,
  summaryPointTip,
  summaryWeekTip,
} from "../../assets/js/models/completedSummary.js";

/** @param {string} v */
const numOrNull = (v) => (v === "none" ? null : Number(v));

Given(
  "a completed summary with weekly counts {string} and cycle median {float}, p85 {word}, longest {float} from {int} cards",
  function (counts, median, p85, longest, count) {
    const weekly = counts.split(",").map((n, i) => ({
      t: `2026-03-${String(2 + 7 * i).padStart(2, "0")}T00:00:00.000Z`,
      n: Number(n),
      medianDays: null,
    }));
    this.completedSummary = {
      count,
      cycle: { count, median, p85: numOrNull(p85), longest },
      histogram: [],
      weekly,
    };
  }
);

Given("an empty completed summary", function () {
  this.completedSummary = {
    count: 0,
    cycle: { count: 0, median: null, p85: null, longest: null },
    histogram: [],
    weekly: [],
  };
});

Then(
  "the summary tile {string} should read {string} with detail {string}",
  function (key, value, detail) {
    const tile = completedSummaryTiles(this.completedSummary).find((t) => t.key === key);
    assert.ok(tile, `no tile ${key}`);
    assert.deepStrictEqual({ value: tile.value, detail: tile.detail }, { value, detail });
  }
);

Then(
  "the summary week tip for {string} with {int} card(s) and median {float} should be {string}",
  function (t, n, medianDays, expected) {
    assert.strictEqual(
      summaryWeekTip({ t, n, medianDays }, (iso) => iso),
      expected.split("|").join("\n")
    );
  }
);

Then(
  "the summary week tip for {string} with {int} card(s) and no median should be {string}",
  function (t, n, expected) {
    assert.strictEqual(
      summaryWeekTip({ t, n, medianDays: null }, (iso) => iso),
      expected.split("|").join("\n")
    );
  }
);

Then(
  "a bin from {float} to {float} days with p85 {word} should be past it: {word}",
  function (lo, hi, p85, past) {
    assert.strictEqual(binPastP85({ lo, hi, n: 1 }, numOrNull(p85)), past === "true");
  }
);

Given(
  "the cycle times have median {float}, p85 {word} and longest {float}",
  function (median, p85, longest) {
    this.summaryCycle = { count: 10, median, p85: numOrNull(p85), longest };
  }
);

When("I work out the cycle cell for {float} days", function (days) {
  this.cycleCell = cycleCellModel(days, this.summaryCycle);
});

When("I work out the cycle cell for no days", function () {
  this.cycleCell = cycleCellModel(null, this.summaryCycle);
});

Then(
  "the cycle cell should read {string} and not be among the slowest",
  function (label) {
    assert.deepStrictEqual(
      { label: this.cycleCell.label, past: this.cycleCell.past },
      { label, past: false }
    );
  }
);

Then("the cycle cell should read {string} and be among the slowest", function (label) {
  assert.deepStrictEqual(
    { label: this.cycleCell.label, past: this.cycleCell.past },
    { label, past: true }
  );
});

Then("the cycle cell title should be {string}", function (title) {
  assert.strictEqual(this.cycleCell.title, title);
});

Then("there should be no cycle cell", function () {
  assert.strictEqual(this.cycleCell, null);
});

Then(
  "the summary point tip for {string} taking {float} days closed {string} with p85 {float} should be {string}",
  function (title, d, closed, p85, expected) {
    assert.strictEqual(
      summaryPointTip({ title, d, closed, card: "c" }, p85, (iso) => iso).split("\n").join("|"),
      expected
    );
  }
);

Then(
  "the summary point tip for {string} taking {float} days closed {string} with no p85 should be {string}",
  function (title, d, closed, expected) {
    assert.strictEqual(
      summaryPointTip({ title, d, closed, card: "c" }, null, (iso) => iso).split("\n").join("|"),
      expected
    );
  }
);
