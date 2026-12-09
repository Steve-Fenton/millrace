@chart_data
Feature: Chart statistics, summaries and data tables
  The Charts tab works out cycle-time percentiles in the browser and gives
  every chart a plain-language summary for screen readers and a data table
  in the expand dialog.

  Scenario Outline: nearest-rank percentile
    Given the chart values "<values>"
    Then the <p>th percentile should be "<expected>"

    Examples:
      | values               | p  | expected |
      | 1,2,3,4,5,6,7,8,9,10 | 85 | 9        |
      | 1,2,3,4,5,6,7,8,9,10 | 50 | 5        |
      | 10,1,7,3             | 85 | 10       |
      | 4                    | 85 | 4        |
      |                      | 85 | none     |

  Scenario Outline: median averages the middle pair
    Given the chart values "<values>"
    Then the median should be "<expected>"

    Examples:
      | values  | expected |
      | 3,1,2   | 2        |
      | 4,1,3,2 | 2.5      |
      |         | none     |

  Scenario: the 85th percentile needs at least five cards
    Given cycle times of "2,4,6,8" days
    Then the cycle time 85th percentile should be "none"
    And the cycle time summary should be "4 cards closed. Median 5.0 days. Longest 8.0 days."

  Scenario: cycle time summary with an 85th percentile
    Given cycle times of "1,2,3,4,5,6,7,8,9,10" days
    Then the cycle time 85th percentile should be "9"
    And the cycle time summary should be "10 cards closed. Median 5.5 days. 85% closed within 9.0 days. Longest 10.0 days."

  Scenario: cycle time table lists cards by close date
    Given cycle time cards closed "2026-11-20:3.5,2026-11-02:1.25"
    Then the cycle time table rows should be "2026-11-02|1.25;2026-11-20|3.50"

  Scenario: completions summary names the busiest and latest periods
    Given completion buckets "2026-11-02:1,2026-11-09:5,2026-11-16:3"
    Then the weekly completions summary should be "9 cards closed over 3 weeks. Busiest: 2026-11-09, 5. Latest: 2026-11-16, 3."

  Scenario: completions summary with no data
    Given completion buckets ""
    Then the weekly completions summary should be "No completions with a close date yet."

  Scenario: stacked series table and summaries
    Given a stack payload with series "default:Default,desserts:Desserts" and buckets "2026-11-02:default=2|desserts=1,2026-11-09:default=3"
    Then the stack table rows should be "2026-11-02|2|1;2026-11-09|3|0"
    And the swimlane completions summary should be "Cards closed by swimlane, all periods: Default 5, Desserts 1."
    And the cumulative flow summary should be "Latest period, 2026-11-09: Default 3, Desserts 0."

  Scenario: open cards by column table adds a total
    Given a column stack payload with series "a:Default,b:Desserts" and columns "todo:To Do:a=19|b=4,doing:Doing:a=2|b=1"
    Then the column stack table rows should be "To Do|19|4|23;Doing|2|1|3"
    And the column stack summary should be "26 open cards: To Do 23, Doing 3."

  Scenario: age summary names the oldest bin with cards
    Given an age payload with bins "0–6 d:2,7–13 d:0,14–20 d:1,21–27 d:0" median 9.5 and count 3
    Then the age summary should be "3 open cards. Median age 9.5 days. Oldest: 14–20 d, 1."

  Scenario: empty weeks are filled with zero
    Then filling weekly buckets "2026-11-02:2,2026-11-23:1" should give "2026-11-02:2,2026-11-09:0,2026-11-16:0,2026-11-23:1"

  Scenario: empty months are filled with zero
    Then filling monthly buckets "2026-09-01:2,2026-12-01:1" should give "2026-09-01:2,2026-10-01:0,2026-11-01:0,2026-12-01:1"

  Scenario: rolling mean starts once the window is full
    Then the 4-period rolling mean of "1,2,3,4,5,0" should be "none,none,none,2.5,3.5,3"

  Scenario: arrivals vs. completions over every period either covers
    Given weekly arrivals "2026-11-02:3,2026-11-16:2" and completions "2026-11-09:1,2026-11-16:1"
    Then the arrivals table rows should be "2026-11-02|3|0|+3;2026-11-09|0|1|-1;2026-11-16|2|1|+1"
    And the arrivals summary should be "Over 3 weeks, 5 cards arrived and 2 closed, so open work grew by 3."

  Scenario: arrivals summary when the backlog shrinks
    Given weekly arrivals "2026-11-02:1" and completions "2026-11-02:4"
    Then the arrivals summary should be "Over 1 week, 1 card arrived and 4 closed, so open work shrank by 3."

  Scenario: work item ageing against cycle time percentiles
    Given open cards "A:Alpha:1:30,B:Beta:2:3,C:Gamma:2:12" in columns "1:To Do,2:Doing"
    Then with a cycle time median of 5.0 and 85th percentile of 10.0 the ageing summary should be "3 open cards. Oldest: Alpha, 30.0 days in To Do. 2 older than the 85th percentile cycle time (10.0 days)."
    And the ageing table rows should be "Alpha<#A>|To Do|30.0;Gamma<#C>|Doing|12.0;Beta<#B>|Doing|3.0"

  Scenario Outline: an open card's age band
    Then an age of <age> days against median 5.0 and 85th percentile 10.0 should be "<band>"

    Examples:
      | age  | band        |
      | 3.0  | ok          |
      | 7.0  | over-median |
      | 12.0 | over-p85    |

  Scenario: cycle time histogram bins and running share
    Then the cycle time histogram of "0.5,1.5,1.2,3.9,2" should have rows "0–0.5 d|0|0;0.5–1 d|1|20;1–1.5 d|1|40;1.5–2 d|1|60;2–2.5 d|1|80;2.5–3 d|0|80;3–3.5 d|0|80;3.5–4 d|1|100"

  Scenario: the forecast samples complete weeks, including empty ones
    Given weekly completions "2026-11-02:2,2026-11-16:1,2026-12-07:5" as of "2026-12-10"
    Then the forecast samples should be "2,0,1,0,0"
    And the forecast should not be available because "A forecast needs at least 6 complete weeks of completions; this board has 5."

  Scenario: a steady pace forecasts exactly
    Given weekly completions "2026-10-05:3,2026-10-12:3,2026-10-19:3,2026-10-26:3,2026-11-02:3,2026-11-09:3" as of "2026-11-18"
    Then the forecast should be available
    And finishing 12 cards should take 4 weeks at every confidence
    And the next 5 weeks should finish 15 cards at every confidence

  Scenario: an uneven pace gives later dates at higher confidence
    Given weekly completions "2026-10-05:0,2026-10-12:6,2026-10-19:1,2026-10-26:4,2026-11-02:0,2026-11-09:2,2026-11-16:5" as of "2026-11-25"
    Then the forecast percentiles for 25 cards should run later with more confidence
