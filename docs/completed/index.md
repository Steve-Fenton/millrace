# Completed

The **Completed** view shows cards that are finished. By default these come from the active board folder and the archive. Tick **Search all** and click **Search** to also include cold storage, abandoned cards, and in-flight (open) cards.

![Screenshot: The completed view](../screenshots/demo-completed-full.png)

Above the table, a summary strip shows three figures for the cards closed in the last ten weeks that match the filters, not only the page you are on. Abandoned cards are left out, even when **Search all** includes them in the table, because they were never finished:

- **Closed last week**: cards closed in the last complete week, with a bar for each of the last ten weeks. The last, grey bar is this week so far.
- **Median cycle time**: half the cards closed in the last ten weeks took less time than this from created to closed, with a dot for each of those cards (further right closed more recently, higher took longer). Dots above the dashed 85% line are orange. Point at a dot to see which card it is, how long it took and when it closed.
- **85% closed within**: 85% of the cards closed in the last ten weeks took this long or less, with a small histogram whose bars past that point are highlighted. It needs at least five cards.

Weeks start on Monday at midnight in your browser's time zone. Hover over a sparkline to see a week's or a bar's figures, or over the ⓘ beside a figure for what it counts.

Click the **filter** icon in the header to show or hide the filter row (aligned to the right). You can filter the card list by owner, swimlane, and **Closed** date (this week, this month, last week, last month, or all). Use **Search** to match title, owner, links, and related fields.

Click a column heading to sort by it, and click it again to reverse the order. Text columns start A to Z, and **Owner** and **Swimlane** sort by the names shown in the table; **Cycle time**, **Created** and **Closed** start longest or newest first. The order covers every page, not only the one you are on, and the default is most recently closed first.

The **Cycle time** column shows how long each card took from created to closed. There are no estimates involved. An orange dot means the card was slower than 85% of the cards closed in the last ten weeks that match the filters (the slowest 15%); a blue dot means it was not. To compare against one person's cards only, set **Cards** to that person.

Each row shows a source badge: **Board**, **Archive**, **Cold**, **Abandoned**, or **In-flight**, so you can tell where a card was found.

You can use the **Completed** view to see all closed tasks, while the [Board](../board/index.md) view shows at most five recent cards per Done column.

For aggregate trends across completions, use [Charts](../charts/index.md).

[← Millrace documentation](../index.md)
