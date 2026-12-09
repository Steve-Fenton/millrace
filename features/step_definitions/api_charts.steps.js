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
