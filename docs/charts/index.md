# Charts

The **Charts** view includes a number of *informational* charts you can use to inform your continuous improvement process. The dashboard is designed to avoid accidentally creating *motivational* measures, which trigger unintended issues (like Goodhart's Law).

![Screenshot: Charts dashboard](../screenshots/demo-charts-full.png)

>[!NOTE]
> Charts cannot be de-aggregated (i.e., you cannot show numbers for an individual) and we won't accept feature requests that compromise the informational value of the charts.

You can use the **Expand** icon to view a larger version of each chart, with a **Data table** of the numbers behind it. Hover over a chart to see individual values, and the **info** icon beside each title for what the chart shows and how to read it. Screen readers announce each chart with a short summary of what it shows.

On charts with a colour key of swimlanes or columns, click an entry in the key to hide or show it. On **Cycle time** and **Work item ageing**, click a dot to go to that card: an open card opens on the board, and a closed card is found on the **Completed** tab. The data tables link to the same cards.

## Granularity

Click the **filter** icon in the header to show or hide the filter row. Use **Group by** to set chart granularity (weekly or monthly). That preference is stored with your local profile (see [Preferences](../preferences/index.md) and `tasks/localuser.ini` in the main docs).

## Markers

Markers label dated events, such as a release or a team change, on every chart with a time axis, so you can see whether something changed after them. In the filter row, under **Markers**, pick a date, type a short label and select **Add marker**; select **×** beside a marker to remove it. Markers are saved in the board's definition file (`[markers.1]`, `[markers.2]`, … with a `date` and a `label`), so everyone using the board sees them.

## Completions

For the selected granularity, this chart shows the total cards completed, with one bar per period. The line is the average of the last four periods, so one slow or busy week doesn't read as a trend.

![Screenshot: Completions chart](../screenshots/demo-chart-expand-completions.png)

## Arrivals vs. completions

For the selected granularity, this chart shows the cards created (arrived) and the cards closed in each period. When arrivals stay above completions, open work is growing; when completions lead, the backlog is shrinking.

![Screenshot: Arrivals vs. completions](../screenshots/demo-chart-expand-arrivals.png)

## Completions by swimlane

For the selected granularity, this chart shows the total cards completed, grouped by swimlane.

![Screenshot: Completions by swimlane](../screenshots/demo-chart-expand-swimlane.png)

## Cumulative flow

For the selected granularity, this chart shows how work accumulates over time. Open card counts in each column come from daily snapshots stored in `tasks/{board-slug}/snapshots.json` (captured automatically once per day); the **Done** band is a running total of cards closed in each period. On aggregate boards, columns are matched by **type** rather than name.

![Screenshot: Cumulative flow](../screenshots/demo-chart-expand-cumulative-flow.png)

## Cycle time

For the selected granularity, this chart shows the time it took a card to be completed. Each dot is placed on the card’s close date, and the solid line shows the median **per close period** (weekly or monthly). Dashed lines mark the median and the 85th percentile across all cards: 85% of cards closed within that many days. The 85th percentile appears once there are at least five completed cards.

![Screenshot: Cycle times](../screenshots/demo-chart-expand-cycle-time.png)

## Cycle time distribution

How many closed cards took how long, from created to closed, with the median and 85th percentile marked. A long tail to the right means some work takes far longer than usual.

![Screenshot: Cycle time distribution](../screenshots/demo-chart-expand-cycle-time-distribution.png)

## Work item ageing

Each open card is a dot in its column, placed by how many days it has been open, with the cycle time median and 85th percentile across the chart. A card above the 85th percentile line is already older than 85% of finished work took, which is often the first sign that it is stuck. Dots are coloured by whether they are younger than the median, older than the median, or older than the 85th percentile.

![Screenshot: Work item ageing](../screenshots/demo-chart-expand-work-item-ageing.png)

## Open cards by column

A snapshot of open cards on the board: count per column, stacked by swimlane.

![Screenshot: Open cards by column](../screenshots/demo-chart-expand-column-stack.png)

## Age of open cards

Distribution of how long open cards have been on the board, in UTC days (today − created date).

![Screenshot: Age of open cards](../screenshots/demo-chart-expand-card-age.png)

## Forecast

How long the cards left are likely to take, from the board's own history. The forecast replays the last 26 complete weeks of completions (or fewer, if the board is newer) 10,000 times and shows the share of those trials that finished in each week, with the dates by which 50%, 85% and 95% of trials were done. Read the 85% date as "likely" and the 50% date as a coin toss. Change **Cards to finish** (it starts at the number of open cards) and **Weeks ahead** (how many cards the next few weeks are likely to finish).

The forecast assumes the coming weeks look like recent ones and that no new work is added. It needs at least six complete weeks of completions, and says so when a board has fewer.

![Screenshot: Forecast](../screenshots/demo-chart-expand-forecast.png)

[← Millrace documentation](../index.md)
