import { createRequire } from "module";
import path from "path";

const require = createRequire(import.meta.url);

/**
 * Browser builds of the Charts tab's chart library, served from the
 * installed npm packages: Observable Plot and the d3 version it depends on
 * (resolved from Plot, so the two always match).
 * @returns {Record<string, string>} URL path → file on disk
 */
function vendorFiles() {
  const plotEntry = require.resolve("@observablehq/plot");
  const d3Entry = createRequire(plotEntry).resolve("d3");
  return {
    "/vendor/d3.min.js": path.join(path.dirname(d3Entry), "..", "dist", "d3.min.js"),
    "/vendor/plot.umd.min.js": path.join(path.dirname(plotEntry), "plot.umd.min.js"),
  };
}

/** @param {import("express").Application} app */
export function registerVendorRoutes(app) {
  for (const [url, file] of Object.entries(vendorFiles())) {
    app.get(url, (req, res) => {
      res.type("application/javascript");
      // pnpm keeps packages under node_modules/.pnpm; these are fixed
      // paths, not user input, so the dot folder is safe to serve from.
      //
      // The URLs carry no version, so browsers must check back each load
      // (a cheap 304 via the ETag) or they would keep an old Plot for a day
      // after an upgrade.
      res.sendFile(file, { maxAge: 0, etag: true, dotfiles: "allow" });
    });
  }
}
