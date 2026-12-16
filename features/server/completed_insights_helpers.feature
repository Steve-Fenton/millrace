Feature: Completed cards sorting and summary helpers
  Sort parsing, cycle time per card, and weekly summary buckets, with fixed
  dates so week boundaries are exact.

  Scenario Outline: sort query values parse to a column and direction
    When I parse the completed sort "<sort>" and direction "<dir>"
    Then the completed sort should be "<wantSort>" "<wantDir>"

    Examples:
      | sort     | dir  | wantSort | wantDir |
      |          |      | closed   | desc    |
      | TITLE    |      | title    | asc     |
      | owner    | DESC | owner    | desc    |
      | cycle    |      | cycle    | desc    |
      | created  | asc  | created  | asc     |
      | nonsense | up   | closed   | desc    |

  Scenario: cycle time is null when the card closed before it was created
    When I work out the cycle days from "2026-03-10T00:00:00.000Z" to "2026-03-01T00:00:00.000Z"
    Then the cycle days should be null

  Scenario: cycle time is null without a created date
    When I work out the cycle days from "" to "2026-03-01T00:00:00.000Z"
    Then the cycle days should be null

  Scenario: cycle time counts fractional days
    When I work out the cycle days from "2026-03-01T00:00:00.000Z" to "2026-03-03T12:00:00.000Z"
    Then the cycle days should equal 2.5

  Scenario: weekly summary buckets start on Monday and end with this week
    Given completed rows closed at:
      | created                  | closed                   |
      | 2026-03-01T00:00:00.000Z | 2026-03-02T00:00:00.000Z |
      | 2026-03-01T23:59:59.000Z | 2026-03-08T23:59:59.000Z |
      | 2026-03-05T00:00:00.000Z | 2026-03-09T00:00:00.000Z |
      | 2025-01-01T00:00:00.000Z | 2025-01-02T00:00:00.000Z |
    When I summarize the completed rows at "2026-03-11T12:00:00.000Z" over 3 weeks
    Then the completed summary weeks should be:
      | t                        | n | medianDays |
      | 2026-02-23T00:00:00.000Z | 0 |            |
      | 2026-03-02T00:00:00.000Z | 2 | 4          |
      | 2026-03-09T00:00:00.000Z | 1 | 4          |
    And the completed summary count should be 4
    And the completed summary cycle count should be 3
    And the completed summary should have 3 points, the last closed "2026-03-09T00:00:00.000Z"

  Scenario Outline: time zone names resolve to a zone the runtime knows
    When I resolve the time zone "<raw>"
    Then the resolved time zone should be "<zone>"

    Examples:
      | raw              | zone             |
      | Europe/London    | Europe/London    |
      | Pacific/Auckland | Pacific/Auckland |
      |                  | UTC              |
      | Mars/Olympus     | UTC              |
      | not a zone       | UTC              |

  Scenario: this week starts at Monday midnight in the visitor's time zone
    When I work out the completed range "this_week" in "Pacific/Auckland" at now "2026-03-11T12:00:00.000Z"
    Then the completed range should run from "2026-03-08T11:00:00.000Z" to "2026-03-15T11:00:00.000Z"

  Scenario: a card closed on Monday in Auckland counts this week there but not in UTC
    When I check completedClosedInWhenRange with when "this_week" and closed "2026-03-08T12:00:00.000Z" at now "2026-03-11T12:00:00.000Z" in "Pacific/Auckland"
    Then the closed when range match should be true
    When I check completedClosedInWhenRange with when "this_week" and closed "2026-03-08T12:00:00.000Z" at now "2026-03-11T12:00:00.000Z" in "UTC"
    Then the closed when range match should be false

  Scenario: weekly summary buckets follow the visitor's midnight across a clock change
    Given the visitor time zone is "Europe/London"
    And completed rows closed at:
      | created                  | closed                   |
      | 2026-03-28T22:30:00.000Z | 2026-03-29T22:30:00.000Z |
      | 2026-03-27T23:30:00.000Z | 2026-03-29T23:30:00.000Z |
    When I summarize the completed rows at "2026-04-01T12:00:00.000Z" over 2 weeks
    Then the completed summary weeks should be:
      | t                        | n | medianDays |
      | 2026-03-23T00:00:00.000Z | 1 | 1          |
      | 2026-03-29T23:00:00.000Z | 1 | 2          |

  Scenario: abandoned cards are left out of the summary figures
    Given completed rows closed at:
      | source    | created                  | closed                   |
      | board     | 2026-03-01T00:00:00.000Z | 2026-03-03T00:00:00.000Z |
      | archive   | 2026-03-02T00:00:00.000Z | 2026-03-06T00:00:00.000Z |
      | abandoned | 2026-02-01T00:00:00.000Z | 2026-03-10T00:00:00.000Z |
    When I summarize the completed rows at "2026-03-11T12:00:00.000Z" over 2 weeks
    Then the completed summary weeks should be:
      | t                        | n | medianDays |
      | 2026-03-02T00:00:00.000Z | 2 | 3          |
      | 2026-03-09T00:00:00.000Z | 0 |            |
    And the completed summary count should be 2
    And the completed summary cycle count should be 2
    And the completed summary should have 2 points, the last closed "2026-03-06T00:00:00.000Z"

  Scenario: owner sorts by the name shown, not the email
    Given completed rows owned by:
      | title | owner              |
      | One   | zoe@example.com    |
      | Two   | adam@example.com   |
      | Three |                    |
    And the owner names shown are:
      | email            | name        |
      | zoe@example.com  | Alice Zoe   |
      | adam@example.com | Zack Adams  |
    When I sort the completed rows by "owner" "asc" using the names shown
    Then the sorted completed titles should be "One, Two, Three"

  Scenario: swimlane sorts by the lane title shown, not the raw value
    Given completed rows owned by:
      | title | swimlane |
      | One   | 2        |
      | Two   |          |
      | Three | Alpha    |
    And the swimlane titles shown are:
      | raw   | title |
      | 2     | Beta  |
      |       | Alpha |
      | Alpha | Alpha |
    When I sort the completed rows by "swimlane" "asc" using the names shown
    Then the sorted completed titles should be "Two, Three, One"
