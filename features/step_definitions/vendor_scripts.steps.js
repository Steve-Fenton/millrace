import assert from "node:assert";
import { readFile } from "node:fs/promises";
import { Then, When } from "@cucumber/cucumber";

When("I request the script {string}", async function (scriptPath) {
  const res = await this.flowApiAgent.get(scriptPath).buffer(true).parse((r, done) => {
    let text = "";
    r.setEncoding("utf8");
    r.on("data", (chunk) => (text += chunk));
    r.on("end", () => done(null, text));
  });
  this.scriptStatus = res.status;
  this.scriptContentType = res.headers["content-type"] ?? "";
  this.scriptText = res.body;
  this.scriptCacheControl = res.headers["cache-control"] ?? "";
  this.scriptEtag = res.headers.etag ?? "";
});

Then("the script should be revalidated on each load", function () {
  assert.match(this.scriptCacheControl, /max-age=0\b/);
  assert.ok(this.scriptEtag, "expected an ETag so revalidation can return 304");
});

Then("the script response status should be {int}", function (status) {
  assert.strictEqual(this.scriptStatus, status);
});

Then("the script should be served as JavaScript", function () {
  assert.match(this.scriptContentType, /^(application|text)\/javascript/);
});

Then("the script should start with {string}", function (prefix) {
  assert.ok(
    this.scriptText.startsWith(prefix),
    `expected script to start with ${JSON.stringify(prefix)}, got ${JSON.stringify(this.scriptText.slice(0, 80))}`
  );
});

Then(
  "the script should start with the Observable Plot banner for the pinned version",
  async function () {
    const pkg = JSON.parse(
      await readFile(new URL("../../package.json", import.meta.url), "utf8")
    );
    const pinned = pkg.dependencies["@observablehq/plot"];
    assert.match(pinned, /^\d+\.\d+\.\d+$/, `expected an exact version, got ${pinned}`);
    const banner = `// @observablehq/plot v${pinned} `;
    assert.ok(
      this.scriptText.startsWith(banner),
      `expected script to start with ${JSON.stringify(banner)}, got ${JSON.stringify(this.scriptText.slice(0, 80))}`
    );
  }
);
