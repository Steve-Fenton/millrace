import path from "path";
import { expect, test } from "@playwright/test";

const ACTIVE_BOARD_KEY = "flow:active-board-slug";

/** Matches chart cards in {@link renderChartsShell} (`assets/js/pages/charts.js`). */
const CHART_EXPAND_SHOTS = [
  {
    file: "demo-chart-expand-completions.png", 
    title: "Completions" 
  },{
    file: "demo-chart-expand-arrivals.png",
    title: "Arrivals vs. completions",
  },{
    file: "demo-chart-expand-swimlane.png",
    title: "Completions by swimlane",
  },{
    file: "demo-chart-expand-cumulative-flow.png",
    title: "Cumulative flow",
  },{
    file: "demo-chart-expand-cycle-time.png",
    title: "Cycle time (created → closed)",
  },{
    file: "demo-chart-expand-cycle-time-distribution.png",
    title: "Cycle time distribution",
  },{
    file: "demo-chart-expand-work-item-ageing.png",
    title: "Work item ageing",
  },{
    file: "demo-chart-expand-column-stack.png",
    title: "Open cards by column",
  },{
    file: "demo-chart-expand-card-age.png",
    title: "Age of open cards",
  },{
    file: "demo-chart-expand-forecast.png",
    title: "Forecast",
  },
];

test.describe("doc screenshots", () => {
  test.beforeEach(async ({ context, page }) => {
    await context.addInitScript((key) => {
      localStorage.setItem(key, "demo");
    }, ACTIVE_BOARD_KEY);
    await useTheme(page, "dark");
  });

  /**
   * Force a theme via preferences API so screenshots do not depend on local settings.
   * @param {import("@playwright/test").Page} page
   * @param {"dark" | "light"} theme
   */
  async function useTheme(page, theme) {
    await page.unroute("**/api/local-user/preferences");
    await page.route("**/api/local-user/preferences", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...data, theme }),
      });
    });
  }

  /** @param {import("@playwright/test").Page} page */
  async function useLightTheme(page) {
    await useTheme(page, "light");
  }

  test("demo board — full page", async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector(".board-shell", { timeout: 30_000 });

    /** Limit Default swimlane height so the full-page shot fits without tall lanes. */
    const defaultLaneRow = page.locator(".kanban-row").filter({
      has: page.getByRole("rowheader", { name: "Swimlane Default" }),
    });
    const collapseToggle = defaultLaneRow.locator(".swimlane-collapse-toggle");
    await expect(collapseToggle).toBeVisible({ timeout: 15_000 });

    const mode = await collapseToggle.getAttribute("data-mode");
    if (mode === "open") {
      await collapseToggle.click();
    } else if (mode === "collapsed") {
      await collapseToggle.click();
      await expect(collapseToggle).toHaveAttribute("data-mode", "open");
      await collapseToggle.click();
    }
    await expect(defaultLaneRow).toHaveClass(/kanban-row--scroll/);

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-board-full.png"
    );
    await page.screenshot({
      path: out,
      fullPage: true,
      /** 1 CSS px per image px; default "device" scales with DPR and can break full-page shots. */
      scale: "css",
    });
  });

  test("demo board — single card with move icons", async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector(".board-shell", { timeout: 30_000 });

    const firstCard = page.locator(".column-card--editable").first();
    await expect(firstCard).toBeVisible({ timeout: 15_000 });
    await firstCard.hover();
    const moveBtn = firstCard.locator(".flow-card-move-btn");
    await expect(moveBtn).toBeVisible();
    const [cardBox, moveBox] = await Promise.all([
      firstCard.boundingBox(),
      moveBtn.boundingBox(),
    ]);
    expect(cardBox).toBeTruthy();
    expect(moveBox).toBeTruthy();
    expect(moveBox.y - cardBox.y).toBeLessThanOrEqual(6);
    expect(
      cardBox.x + cardBox.width - (moveBox.x + moveBox.width)
    ).toBeLessThanOrEqual(6);
    await moveBtn.click();

    const openCard = page.locator(".column-card--compass-open").first();
    await expect(openCard).toBeVisible();
    await openCard
      .locator(".column-card-compass")
      .click({ position: { x: 8, y: 8 } });
    await expect(page.locator("dialog.flow-modal--edit-card")).toBeHidden();

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-card-move-icons.png"
    );
    await openCard.screenshot({ path: out, scale: "css" });
  });

  test("demo board — header with filters expanded", async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector(".board-shell", { timeout: 30_000 });

    const filterToggle = page.getByRole("button", { name: "Filters" });
    await expect(filterToggle).toBeVisible({ timeout: 15_000 });
    await filterToggle.click();

    const filterPanel = page.locator("#flow-board-filters-panel");
    await expect(filterPanel).toHaveClass(/board-filters-panel--open/);
    await expect(
      page.getByRole("textbox", { name: "Search cards on the board" })
    ).toBeVisible();
    /** Wait until the open transition has given the panel a real height. */
    await expect
      .poll(async () => {
        const box = await filterPanel.boundingBox();
        return box?.height ?? 0;
      })
      .toBeGreaterThan(40);

    const topActions = page.locator(".board-top-actions");
    const ownerFilter = page.locator(".board-filters-panel .board-owner-filter");
    const cardSearch = page.locator(".board-filters-panel .board-card-search");
    const actionsBox = await topActions.boundingBox();
    const ownerBox = await ownerFilter.boundingBox();
    const searchBox = await cardSearch.boundingBox();
    expect(actionsBox).toBeTruthy();
    expect(ownerBox).toBeTruthy();
    expect(searchBox).toBeTruthy();

    /** Right-hand crop: header actions + Cards/Search controls (not the full-width panel). */
    const pad = 12;
    const x = Math.max(
      0,
      Math.min(actionsBox.x, ownerBox.x, searchBox.x) - pad
    );
    const y = Math.max(
      0,
      Math.min(actionsBox.y, ownerBox.y, searchBox.y) - pad
    );
    const right =
      Math.max(
        actionsBox.x + actionsBox.width,
        ownerBox.x + ownerBox.width,
        searchBox.x + searchBox.width
      ) + pad;
    const bottom =
      Math.max(
        actionsBox.y + actionsBox.height,
        ownerBox.y + ownerBox.height,
        searchBox.y + searchBox.height
      ) + pad;

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-board-filters.png"
    );
    await page.screenshot({
      path: out,
      scale: "css",
      clip: {
        x,
        y,
        width: right - x,
        height: bottom - y,
      },
    });
  });

  test("demo board — edit card dialog", async ({ page }) => {
    /** The dialog caps at `calc(100dvh - 2rem)` and starts scrolling on the default
     *  1280×800 viewport, which crops the Links row in the screenshot. Give the page
     *  a tall viewport so the full dialog fits without internal scrolling. */
    await page.setViewportSize({ width: 1280, height: 1400 });

    await page.goto("/");
    await page.waitForSelector(".board-shell", { timeout: 30_000 });

    const card = page.locator(".column-card--editable").first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.locator(".column-card-title").click();

    const dialog = page.locator("dialog.flow-modal--edit-card");
    await expect(dialog).toBeVisible({ timeout: 15_000 });

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-edit-card-dialog.png"
    );
    await dialog.screenshot({ path: out, scale: "css" });
  });

  test("demo board — completed page full page", async ({ page }) => {
    await page.goto("/complete/");
    await page.waitForSelector(".complete-shell", { timeout: 30_000 });

    const filterToggle = page.getByRole("button", { name: "Filters" });
    await expect(filterToggle).toBeVisible({ timeout: 15_000 });
    await filterToggle.click();
    const filterPanel = page.locator("#flow-complete-filters-panel");
    await expect(filterPanel).toHaveClass(/board-filters-panel--open/);
    await expect
      .poll(async () => {
        const box = await filterPanel.boundingBox();
        return box?.height ?? 0;
      })
      .toBeGreaterThan(40);

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-completed-full.png"
    );
    await page.screenshot({
      path: out,
      fullPage: true,
      scale: "css",
    });
  });

  test("demo board — charts page full page", async ({ page }) => {
    /** Half as wide again as the other shots (1280 → 1920), so more charts sit side by side. */
    await page.setViewportSize({ width: 1920, height: 800 });
    /** Pin "Group by" to Weekly so screenshots are deterministic regardless of saved profile. */
    await page.goto("/charts/?g=weekly");
    await page.waitForSelector(".charts-shell", { timeout: 30_000 });
    await expect(page.locator("#flow-chart-granularity")).toHaveValue("weekly");

    const filterToggle = page.getByRole("button", { name: "Filters" });
    await expect(filterToggle).toBeVisible({ timeout: 15_000 });
    await filterToggle.click();
    const filterPanel = page.locator("#flow-charts-filters-panel");
    await expect(filterPanel).toHaveClass(/board-filters-panel--open/);
    await expect
      .poll(async () => {
        const box = await filterPanel.boundingBox();
        return box?.height ?? 0;
      })
      .toBeGreaterThan(40);

    /** Every chart must be on the page and drawn at the wider size before the shot. */
    await expect(page.locator("section.charts-chart-card")).toHaveCount(
      CHART_EXPAND_SHOTS.length
    );
    for (const { title } of CHART_EXPAND_SHOTS) {
      const card = page.locator("section.charts-chart-card").filter({
        has: page.getByRole("heading", { level: 2, name: title, exact: true }),
      });
      await expect(card.locator(".charts-svg-wrap--tile svg").first()).toBeVisible();
    }

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-charts-full.png"
    );
    await page.screenshot({
      path: out,
      fullPage: true,
      scale: "css",
    });
  });

  test("demo board — preferences page full page", async ({ page }) => {
    await page.goto("/preferences/");
    await page.waitForSelector(".preferences-shell", { timeout: 30_000 });
    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-preferences-full.png"
    );
    await page.screenshot({
      path: out,
      fullPage: true,
      scale: "css",
    });
  });

  test("demo board — boards page full page", async ({ page }) => {
    await page.goto("/admin/");
    /** Boards uses `admin-shell` without `preferences-shell` (preferences adds that class). */
    await page.waitForSelector(".board-shell.admin-shell:not(.preferences-shell)", {
      timeout: 30_000,
    });
    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-boards-full.png"
    );
    await page.screenshot({
      path: out,
      fullPage: true,
      scale: "css",
    });
  });

  test("demo board — users page full page", async ({ page }) => {
    await page.goto("/users/");
    await page.waitForSelector(".users-shell", { timeout: 30_000 });
    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-users-full.png"
    );
    await page.screenshot({
      path: out,
      fullPage: true,
      scale: "css",
    });
  });

  test("demo board — users page with empty catalog", async ({ page }) => {
    await page.route("**/api/millrace-users", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ users: [] }),
      });
    });

    await page.goto("/users/");
    await page.waitForSelector(".users-shell", { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add user" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
    await expect(page.locator(".flow-nav-menu__links a[aria-current='page']")).toHaveText(
      "Users"
    );
  });

  test("demo board — boards edit board dialog (Demo row)", async ({ page }) => {
    await page.goto("/admin/");
    await page.waitForSelector(".board-shell.admin-shell:not(.preferences-shell)", {
      timeout: 30_000,
    });

    await page
      .getByRole("button", { name: "Edit board Demo", exact: true })
      .click();

    const dialog = page.locator("dialog.flow-modal--edit-board");
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(dialog.locator(".flow-board-user-access-loading")).toHaveCount(0);
    await expect(
      dialog.locator(".flow-board-user-access-list .flow-board-user-access-option").first()
    ).toBeVisible({ timeout: 15_000 });

    /** The dialog caps at `calc(100dvh - 2rem)` and scrolls inside on the default
     *  1280×800 viewport, which crops the swimlanes and buttons in the screenshot.
     *  Grow the viewport to the dialog's full height (it gets taller as columns and
     *  swimlanes are added), then check nothing is left scrolling. */
    const fullHeight = await dialog.evaluate((el) => el.scrollHeight);
    await page.setViewportSize({ width: 1280, height: Math.ceil(fullHeight) + 64 });
    await expect
      .poll(() => dialog.evaluate((el) => el.scrollHeight <= el.clientHeight))
      .toBe(true);

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-boards-edit-board-dialog.png"
    );
    await dialog.screenshot({ path: out, scale: "css" });

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator("dialog.flow-modal--edit-board")).toHaveCount(0);
  });

  test("demo board — each chart expanded (dialog only)", async ({ page }) => {
    /** Pin "Group by" to Weekly so screenshots are deterministic regardless of saved profile. */
    await page.goto("/charts/?g=weekly");
    await page.waitForSelector(".charts-shell", { timeout: 30_000 });
    await expect(page.locator("#flow-chart-granularity")).toHaveValue("weekly");

    for (const { file, title } of CHART_EXPAND_SHOTS) {
      const card = page.locator("section.charts-chart-card").filter({
        has: page.getByRole("heading", {
          level: 2,
          name: title,
          exact: true,
        }),
      });
      await expect(card).toBeVisible();
      await card.getByRole("button", { name: "Expand chart" }).click();

      const dialog = page.locator("dialog.flow-modal--chart-expand");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("heading", { level: 2 })).toHaveText(title);
      await expect(dialog.locator(".charts-svg-wrap--expanded svg")).toBeVisible();

      const out = path.join(process.cwd(), "docs/screenshots", file);
      await dialog.screenshot({ path: out, scale: "css" });

      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(
        page.locator("dialog.flow-modal--chart-expand")
      ).toHaveCount(0);
    }
  });

  test("demo board — light theme board full page", async ({ page }) => {
    await useLightTheme(page);
    await page.goto("/");
    await page.waitForSelector(".board-shell", { timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    const defaultLaneRow = page.locator(".kanban-row").filter({
      has: page.getByRole("rowheader", { name: "Swimlane Default" }),
    });
    const collapseToggle = defaultLaneRow.locator(".swimlane-collapse-toggle");
    await expect(collapseToggle).toBeVisible({ timeout: 15_000 });
    const mode = await collapseToggle.getAttribute("data-mode");
    if (mode === "open") {
      await collapseToggle.click();
    } else if (mode === "collapsed") {
      await collapseToggle.click();
      await expect(collapseToggle).toHaveAttribute("data-mode", "open");
      await collapseToggle.click();
    }
    await expect(defaultLaneRow).toHaveClass(/kanban-row--scroll/);

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-board-full-light.png"
    );
    await page.screenshot({ path: out, fullPage: true, scale: "css" });
  });

  test("demo board — light theme charts page", async ({ page }) => {
    await useLightTheme(page);
    await page.goto("/charts/?g=weekly");
    await page.waitForSelector(".charts-shell", { timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("#flow-chart-granularity")).toHaveValue("weekly");

    const filterToggle = page.getByRole("button", { name: "Filters" });
    await expect(filterToggle).toBeVisible({ timeout: 15_000 });
    await filterToggle.click();
    const filterPanel = page.locator("#flow-charts-filters-panel");
    await expect(filterPanel).toHaveClass(/board-filters-panel--open/);
    await expect
      .poll(async () => {
        const box = await filterPanel.boundingBox();
        return box?.height ?? 0;
      })
      .toBeGreaterThan(40);

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-charts-full-light.png"
    );
    await page.screenshot({ path: out, fullPage: true, scale: "css" });
  });

  test("demo board — light theme preferences page", async ({ page }) => {
    await useLightTheme(page);
    await page.goto("/preferences/");
    await page.waitForSelector(".preferences-shell", { timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-preferences-full-light.png"
    );
    await page.screenshot({ path: out, fullPage: true, scale: "css" });
  });

  test("demo board — light theme edit card dialog", async ({ page }) => {
    await useLightTheme(page);
    await page.setViewportSize({ width: 1280, height: 1400 });
    await page.goto("/");
    await page.waitForSelector(".board-shell", { timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    const card = page.locator(".column-card--editable").first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.locator(".column-card-title").click();

    const dialog = page.locator("dialog.flow-modal--edit-card");
    await expect(dialog).toBeVisible({ timeout: 15_000 });

    const out = path.join(
      process.cwd(),
      "docs/screenshots/demo-edit-card-dialog-light.png"
    );
    await dialog.screenshot({ path: out, scale: "css" });
  });
});
