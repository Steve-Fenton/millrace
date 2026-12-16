/**
 * The ⓘ button beside a chart or figure: its tip says what the figure
 * counts, on hover, on keyboard focus, or on a tap (touch screens have no
 * hover). One tip is open at a time; a click elsewhere or Escape closes it.
 * Shared by the Charts and Completed pages; styles are `.charts-info*`.
 */

let infoUid = 0;

/** @type {HTMLButtonElement | null} the info button whose tip a tap opened */
let openChartInfo = null;

/** @param {HTMLButtonElement | null} btn */
function setOpenChartInfo(btn) {
  if (openChartInfo && openChartInfo !== btn) {
    openChartInfo.setAttribute("aria-expanded", "false");
  }
  openChartInfo = btn;
  btn?.setAttribute("aria-expanded", "true");
}

document.addEventListener("click", (e) => {
  if (openChartInfo && !openChartInfo.contains(/** @type {Node} */ (e.target))) {
    setOpenChartInfo(null);
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openChartInfo) {
    const btn = openChartInfo;
    setOpenChartInfo(null);
    btn.blur();
  }
});

/**
 * @param {string} chartTitle names the figure in the button's label
 * @param {string} note the tip's text
 */
export function createChartInfo(chartTitle, note) {
  const tipId = `flow-chart-info-${++infoUid}`;
  const wrap = document.createElement("span");
  wrap.className = "charts-info";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "charts-info__btn";
  btn.setAttribute("aria-label", `About ${chartTitle}`);
  btn.setAttribute("aria-describedby", tipId);
  btn.setAttribute("aria-expanded", "false");
  btn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.6" r="0.6" fill="currentColor"/></svg>';
  btn.addEventListener("click", (e) => {
    // Inside a sortable header, a tap on ⓘ must not also sort.
    e.stopPropagation();
    setOpenChartInfo(btn.getAttribute("aria-expanded") === "true" ? null : btn);
  });

  const tip = document.createElement("span");
  tip.id = tipId;
  tip.className = "charts-info__tip";
  tip.setAttribute("role", "tooltip");
  tip.textContent = note;

  wrap.append(btn, tip);
  return wrap;
}
