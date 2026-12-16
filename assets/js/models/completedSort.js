/**
 * Sort columns for the Completed table, shared by the page (header buttons,
 * URL) and the server (`/api/completed-cards`), so both read `sort` and
 * `dir` the same way.
 */

/** Columns the Completed table can sort by. */
export const COMPLETED_SORT_KEYS = /** @type {const} */ ([
  "closed",
  "created",
  "title",
  "owner",
  "swimlane",
  "cycle",
]);

/** @typedef {typeof COMPLETED_SORT_KEYS[number]} CompletedSortKey */
/** @typedef {"asc" | "desc"} SortDir */
/** @typedef {{ sort: CompletedSortKey, dir: SortDir }} CompletedSort */

/** The table's order when nothing is chosen: most recently closed first. */
export const DEFAULT_COMPLETED_SORT = /** @type {CompletedSort} */ ({
  sort: "closed",
  dir: "desc",
});

/** Text columns read A to Z first; dates and durations newest or longest first. */
const TEXT_KEYS = new Set(["title", "owner", "swimlane"]);

/**
 * The direction a column sorts in when first chosen.
 * @param {CompletedSortKey} sort
 * @returns {SortDir}
 */
export function defaultSortDir(sort) {
  return TEXT_KEYS.has(sort) ? "asc" : "desc";
}

/**
 * Sort column and direction from query values. Unknown values fall back to
 * {@link DEFAULT_COMPLETED_SORT}; a known column with no direction takes its
 * {@link defaultSortDir}.
 * @param {unknown} sortRaw
 * @param {unknown} dirRaw
 * @returns {CompletedSort}
 */
export function parseCompletedSort(sortRaw, dirRaw) {
  const s = String(sortRaw ?? "").trim().toLowerCase();
  const sort = /** @type {CompletedSortKey} */ (
    COMPLETED_SORT_KEYS.includes(/** @type {CompletedSortKey} */ (s))
      ? s
      : DEFAULT_COMPLETED_SORT.sort
  );
  const d = String(dirRaw ?? "").trim().toLowerCase();
  const dir = d === "asc" || d === "desc" ? d : defaultSortDir(sort);
  return { sort, dir };
}

/**
 * The sort after a header is clicked: the same column flips direction, a new
 * column starts in its default direction.
 * @param {CompletedSort} current
 * @param {CompletedSortKey} key
 * @returns {CompletedSort}
 */
export function nextCompletedSort(current, key) {
  if (current.sort === key) {
    return { sort: key, dir: current.dir === "asc" ? "desc" : "asc" };
  }
  return { sort: key, dir: defaultSortDir(key) };
}
