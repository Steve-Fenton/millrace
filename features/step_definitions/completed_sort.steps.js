import assert from "node:assert";
import { Given, Then, When } from "@cucumber/cucumber";
import { nextCompletedSort } from "../../assets/js/models/completedSort.js";

Given("the completed table is sorted by {string} {string}", function (sort, dir) {
  this.completedTableSort = { sort, dir };
});

When("I click the {string} sort header", function (column) {
  this.completedTableSort = nextCompletedSort(this.completedTableSort, column);
});

Then("the completed table should be sorted by {string} {string}", function (sort, dir) {
  assert.deepStrictEqual(this.completedTableSort, { sort, dir });
});
