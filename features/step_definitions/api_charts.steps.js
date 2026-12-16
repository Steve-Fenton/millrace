import assert from "node:assert";
import { Then } from "@cucumber/cucumber";

Then(
  "the first completed card title should be {string}",
  function (expectedTitle) {
    const cards = this.lastJson.cards;
    assert.ok(Array.isArray(cards) && cards.length > 0);
    assert.strictEqual(cards[0].title, expectedTitle);
  }
);

Then(
  "some bucket in the last response should have count at least {int}",
  function (min) {
    const buckets = this.lastJson.buckets;
    assert.ok(Array.isArray(buckets));
    const ok = buckets.some((b) => typeof b.n === "number" && b.n >= min);
    assert.ok(ok, `expected a bucket with n >= ${min}, got ${JSON.stringify(buckets)}`);
  }
);

Then(
  "the first cycle scatter point should have field {string}",
  function (field) {
    const points = this.lastJson.points;
    assert.ok(Array.isArray(points) && points.length > 0);
    assert.ok(
      Object.hasOwn(points[0], field),
      `expected points[0] to have ${field}, got ${JSON.stringify(points[0])}`
    );
  }
);

Then(
  "the first cycle scatter point should link to card {string} titled {string}",
  function (card, title) {
    const p = this.lastJson.points?.[0];
    assert.ok(p, "expected at least one scatter point");
    assert.strictEqual(p.card, card);
    assert.strictEqual(p.title, title);
  }
);

Then(
  "the open card ages should include {string} in column {int}",
  function (card, columnIndex) {
    const cards = this.lastJson.cards;
    assert.ok(Array.isArray(cards), "expected a cards array");
    const hit = cards.find((c) => c.card === card);
    assert.ok(hit, `expected ${card} in ${JSON.stringify(cards)}`);
    assert.strictEqual(hit.columnIndex, columnIndex);
    assert.ok(typeof hit.ageDays === "number" && hit.ageDays >= 0);
    assert.ok(hit.title, "expected a title");
  }
);

Then(
  "the bucket counts in the last response should sum to {int}",
  function (total) {
    const buckets = this.lastJson.buckets;
    assert.ok(Array.isArray(buckets));
    assert.strictEqual(
      buckets.reduce((sum, b) => sum + b.n, 0),
      total,
      JSON.stringify(buckets)
    );
  }
);

/** @param {string} list comma-separated titles */
const titleList = (list) =>
  list
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

Then("the completed card titles should be {string}", function (expected) {
  const cards = this.lastJson.cards;
  assert.ok(Array.isArray(cards), JSON.stringify(this.lastJson));
  assert.deepStrictEqual(
    cards.map((c) => c.title),
    titleList(expected)
  );
});

Then(
  "the first completed card cycle time should be {int} days",
  function (expected) {
    const card = this.lastJson.cards?.[0];
    assert.ok(card, JSON.stringify(this.lastJson));
    assert.ok(
      Math.abs(card.cycleDays - expected) < 0.01,
      `cycleDays ${card.cycleDays}`
    );
  }
);

/** @param {any} root @param {string} dotted */
const pathValue = (root, dotted) =>
  dotted.split(".").reduce((v, key) => (v == null ? v : v[key]), root);

Then(
  "the completed summary field {string} should equal number {float}",
  function (field, expected) {
    const v = pathValue(this.lastJson.summary, field);
    assert.ok(
      typeof v === "number" && Math.abs(v - expected) < 0.01,
      `${field} = ${JSON.stringify(v)}`
    );
  }
);

Then("the completed summary field {string} should be null", function (field) {
  assert.strictEqual(pathValue(this.lastJson.summary, field), null);
});

Then(
  "the completed summary histogram should count {int} cards",
  function (expected) {
    const bins = this.lastJson.summary?.histogram;
    assert.ok(Array.isArray(bins) && bins.length > 0, JSON.stringify(bins));
    assert.strictEqual(
      bins.reduce((s, b) => s + b.n, 0),
      expected
    );
  }
);

Then(
  "the completed summary should have {int} weeks counting {int} cards",
  function (weeks, cards) {
    const weekly = this.lastJson.summary?.weekly;
    assert.ok(Array.isArray(weekly), JSON.stringify(this.lastJson.summary));
    assert.strictEqual(weekly.length, weeks);
    assert.strictEqual(
      weekly.reduce((s, w) => s + w.n, 0),
      cards
    );
    const starts = weekly.map((w) => Date.parse(w.t));
    for (let i = 1; i < starts.length; i++) {
      assert.ok(starts[i] > starts[i - 1], JSON.stringify(weekly));
    }
  }
);

Then("the completed summary points should be {string}", function (expected) {
  const points = this.lastJson.summary?.points;
  assert.ok(Array.isArray(points), JSON.stringify(this.lastJson.summary));
  assert.deepStrictEqual(
    points.map((p) => p.title),
    titleList(expected)
  );
  for (const p of points) {
    assert.ok(typeof p.d === "number" && p.card && !Number.isNaN(Date.parse(p.closed)), JSON.stringify(p));
  }
});
