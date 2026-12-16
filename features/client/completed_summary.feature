Feature: Completed page summary strip text
  The three tiles read their numbers from the API's summary: cards closed in
  the last complete week, median cycle time, and the 85th percentile.

  Scenario: tiles show last week, the median and the 85th percentile
    Given a completed summary with weekly counts "3, 5, 2" and cycle median 4.25, p85 9, longest 12 from 10 cards
    Then the summary tile "throughput" should read "5" with detail "2 so far this week · 10 cards in 3 weeks"
    And the summary tile "cycle" should read "4.3 days" with detail "10 cards in 3 weeks · longest 12 days"
    And the summary tile "spread" should read "9 days" with detail "10 cards in 3 weeks"

  Scenario: the 85th percentile explains when there are too few cards
    Given a completed summary with weekly counts "1, 2" and cycle median 1, p85 none, longest 3 from 3 cards
    Then the summary tile "cycle" should read "1 day" with detail "3 cards in 2 weeks · longest 3 days"
    And the summary tile "spread" should read "—" with detail "Needs at least 5 cards"

  Scenario: an empty summary shows dashes
    Given an empty completed summary
    Then the summary tile "throughput" should read "—" with detail "No weeks to show"
    And the summary tile "cycle" should read "—" with detail "No cards closed in 0 weeks"

  Scenario: a week's tooltip names the week, the count and the median
    Then the summary week tip for "2026-03-02" with 1 card and median 2.5 should be "Week of 2026-03-02|1 card closed|Median cycle time 2.5 days"
    And the summary week tip for "2026-03-09" with 0 cards and no median should be "Week of 2026-03-09|0 cards closed"

  Scenario: a card's dot in the cycle time scatterplot names the card
    Then the summary point tip for "Kitchen Deep Clean" taking 8.8 days closed "2026-11-10" with p85 6 should be "Kitchen Deep Clean|8.8 days · closed 2026-11-10|Slowest 15%"
    And the summary point tip for "Fix Typo" taking 1 days closed "2026-11-11" with p85 6 should be "Fix Typo|1 day · closed 2026-11-11"
    And the summary point tip for "Fix Typo" taking 6 days closed "2026-11-11" with no p85 should be "Fix Typo|6 days · closed 2026-11-11"

  Scenario Outline: histogram bins past the 85th percentile are marked
    Then a bin from <lo> to <hi> days with p85 <p85> should be past it: <past>

    Examples:
      | lo | hi | p85  | past  |
      | 6  | 7  | 5.6  | true  |
      | 5  | 6  | 5.6  | false |
      | 9  | 10 | none | false |

  Scenario: a typical card shows its cycle time with a blue dot
    Given the cycle times have median 4, p85 10 and longest 30
    When I work out the cycle cell for 6 days
    Then the cycle cell should read "6 days" and not be among the slowest
    And the cycle cell title should be "6 days, over the median"

  Scenario: a card slower than 85% of the rest gets an orange dot
    Given the cycle times have median 4, p85 10 and longest 30
    When I work out the cycle cell for 12.5 days
    Then the cycle cell should read "12.5 days" and be among the slowest
    And the cycle cell title should be "12.5 days, slower than 85% of cards closed in the last ten weeks"

  Scenario: with too few cards nothing is marked as slow
    Given the cycle times have median 2, p85 none and longest 8
    When I work out the cycle cell for 8 days
    Then the cycle cell should read "8 days" and not be among the slowest
    And the cycle cell title should be "8 days, over the median"

  Scenario: a card without both dates has no cycle time
    Given the cycle times have median 2, p85 none and longest 8
    When I work out the cycle cell for no days
    Then there should be no cycle cell
