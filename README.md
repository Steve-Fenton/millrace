# Millrace

A millrace channels water to and from a water wheel. It has a narrow fast current with plenty of power. You control the flow of water to the wheel using the head race, and the water flows away from the wheel along the tail race.

The ability to control the flow of water along the millrace is crucial. The goal is an optimal flow that efficiently turns the water wheel. When it comes to mills, that's the backshot wheel (the water enters at the top of the wheel, in the opposite direction to the flow of the tail race), but for knowledge work it's Kanban with strategic <abbr title="work in process">WIP</abbr> limits.

![Millrace](assets/svg/millrace.svg)

Millrace is a lightweight git-friendly work management tool designed for optimal flow.

Because it doesn't try to be a project plan, resource schedule, or Gantt chart, Millrace is the backshot wheel of the *project management tools* category. And it's ideal for software teams as it lives in a Git repository.

Millrace is a **git-friendly** work item manager with a **Kanban-first** workflow. You create a git repository for your work, add the Millrace package from npm, and run the app to visually manage work, while git does all the hard work tracking changes in high-fidelity.

This isn't a waterfall. It's engineering.

[Read the documentation](docs/index.md).

## Automatic screenshots

This project uses Playwright to automate screenshots. They can be refreshed using these steps:

1. Installing packages `pnpm install`
2. Installing screenshot dependencies `pnpm screenshots:install`
3. Running the app `pnpm start`
4. Running Playwright `pnpm screenshots`

This uses the test data reset script (see below).

## Notes on testing

There is a test data reset mechanism for the test board, "Demo".

This lives within the `scripts` folder.

- `reset-demo-board.mjs`
  - Uses the set of INI files to reset the board
  - Sets dates to be relative to now for easier testing
- `demo-board-template/`
  - Contains a set of INI files
  - `archive/` holds six weeks of earlier completed cards, restored to `tasks/demo/archive/`, so the Charts tab has enough history to draw the forecast
- `demo-board-snapshots-template.json`
  - Snapshot seed data restored with the demo board

Run `pnpm reset-demo` to reset the Demo board without taking screenshots. Cucumber tests live under `features/` (`pnpm test`).

## App design

We use the [Web UI Boilerplate Storybook](https://basher.github.io/Web-UI-Boilerplate/?path=/docs/web-ui-storybook-introduction--docs) by [Basher](https://basher.biz) for guidance on accessible modern UI.

## `server.js`

The API for the application: Express serves the static UI and `/api/*`, reads and writes `tasks/*.ini`, and runs git operations for sync and history. It imports the same `assets/js` ini, models, and git helpers as the browser bundles so parsing stays consistent.

API route reference: [API.md](API.md).

### How the server code is organized

The **`millrace` npm binary** points at the repo-root **`server.js`**. That file stays small on purpose: it re-exports `app`, `setMillraceDataRootForTesting`, and `millraceIntegrationStartup` for integration tests, starts listening only when Node’s main module is `server.js`, and delegates the rest to **`server/`**.

- **`server/createApp.js`** — Builds the Express app: JSON body parser, registers all HTTP handlers, then mounts static file serving (your millrace data directory first, then the packaged UI from the repo root).
- **`server/routes/`** — Each route file exports a `register…Routes(app)` function for one area (flow, boards, columns and charts, cards, git sync, local user, npm update). Card handlers are split under **`routes/card/`** (read, CRUD, move/reorder).
- **`server/archive/`** — Retention policy: moving stale closed cards to `archive/` and `cold-storage/`, plus startup git sync after moves.
- **`server/analytics/`** — Chart and completed-view data: time buckets, card row readers, completion/cycle-time/board-state aggregations.
- **`server/board/`** — Board catalog INI (`catalog.js`), model loading (`model.js`), and card path helpers (`cardPaths.js`).
- **`server/snapshots/`** — Column snapshot JSON format (`format.js`), storage/migration/capture (`storage.js`), and cumulative-flow chart building.
- **Other top-level `server/` modules** — Data root and CLI parsing, INI read/write for `tasks/localuser.ini`, git subprocess helpers, npm update checks, and so on.

Dependencies generally flow in one direction: route modules call domain helpers; domain helpers do not import the Express app. That keeps circular imports predictable.

```mermaid
flowchart TB
  subgraph entry [Entry]
    rootServer[server.js]
  end
  subgraph assembly [App wiring]
    createApp[createApp.js]
    routeLayer[routes register functions]
  end
  subgraph domain [Domain modules]
    archive[archive retention]
    analytics[analytics charts and rows]
    board[board catalog and model]
    snapshots[snapshots and cumulative flow]
    shared[dataRoot gitOps localUserIni ...]
  end
  subgraph paths [Where files live]
    userData[dataRoot tasks localuser git]
    packagedUi[REPO_ROOT static UI assets]
  end
  rootServer --> createApp
  createApp --> routeLayer
  routeLayer --> domain
  domain --> shared
  shared --> userData
  createApp -->|"express.static"| userData
  createApp -->|"express.static"| packagedUi
```

At runtime the picture is still “browser talks HTTP to Express, which reads and writes your repo”:

```mermaid
flowchart LR
  subgraph browser["Browser"]
    bundles["Bundled JS"]
  end
  subgraph millraceServer["Millrace server Express"]
    api["Static files plus /api"]
  end
  subgraph repo["Repo data root"]
    ini["tasks/*.ini"]
    git["git"]
  end
  bundles <-->|"HTTP"| api
  api --> ini
  api --> git
```

### `assets/js`

Bundled browser modules. Route-specific entry scripts live under **`pages/`**; shared libraries sit in the folders below (alongside top-level modules such as `app.js` and `client.js`).

Each route’s `index.html` loads one entry module:

```mermaid
flowchart LR
  r1["/"] --> e1["app.js"]
  r2["/admin/"] --> e2["pages/admin.js"]
  r3["/charts/"] --> e3["pages/charts.js"]
  r4["/complete/"] --> e4["pages/complete.js"]
  r5["/preferences/"] --> e5["pages/preferences.js"]
  r6["/users/"] --> e6["pages/users.js"]
```

Conceptually, shared code stacks from route and app entry points down through UI and domain layers to parsing and small utilities:

```mermaid
flowchart TB
  subgraph entry["Entry"]
    app["app.js · client.js"]
    pages["pages/"]
  end
  subgraph presentation["Presentation"]
    dialogs["dialogs/"]
    ui["ui/"]
  end
  subgraph domain["Domain"]
    models["models/"]
  end
  subgraph utilities["Parsing & utilities"]
    ini["ini/"]
    html["html/"]
    git["git/"]
  end
  entry --> presentation
  entry --> domain
  presentation --> domain
  domain --> utilities
  presentation --> utilities
```

- **`dialogs/`**: Modal flows for creating, editing, or renaming boards and task cards, plus Git conflict resolution (DOM, validation, and API calls).
- **`git/`**: Board/task INI diffs, sync-flow helpers, and merge-conflict marker handling (detecting hunks, choosing a side) — not a full Git client.
- **`html/`**: Low-level helpers: escape text for HTML, derive URL-safe slugs, parse markup strings into DOM nodes.
- **`ini/`**: INI parsing plus board/card helpers (sections, columns, swimlanes).
- **`models/`**: Structured board and task-card models derived from parsed INI text (including aggregate board views).
- **`pages/`**: Page entry bundles wired from each route’s `index.html` (admin, charts, completed work, preferences, users).
- **`ui/`**: Shared presentation pieces: brand mark, menus, filters, owner/theme helpers, limited markdown, card links and editors, and styled modal alerts/confirms (replacing `alert` / `confirm`).

## features

Gherkin-syntax tests with cucumber.js steps.
