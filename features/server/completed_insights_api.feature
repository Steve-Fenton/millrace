Feature: Completed cards sorting and summary API
  The Completed table sorts across every page on the server, and the response
  carries summary figures for every card that matches the filters.

  Background:
    Given the Millrace integration server has profile "completed-insights"

  Scenario: completed cards default to most recently closed first
    When I fetch JSON from "/api/completed-cards?boardSlug=test"
    Then the response status should be 200
    And the completed card titles should be "Chart Done Card, Zebra Fix, Alpha Report"
    And the last JSON field "sort" should be "closed"
    And the last JSON field "dir" should be "desc"

  Scenario: completed cards sort by title A to Z by default
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=title"
    Then the response status should be 200
    And the completed card titles should be "Alpha Report, Chart Done Card, Zebra Fix"
    And the last JSON field "dir" should be "asc"

  Scenario: completed cards sort by title Z to A
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=title&dir=desc"
    Then the response status should be 200
    And the completed card titles should be "Zebra Fix, Chart Done Card, Alpha Report"

  Scenario: completed cards sort by cycle time, longest first by default
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=cycle"
    Then the response status should be 200
    And the completed card titles should be "Alpha Report, Chart Done Card, Zebra Fix"

  Scenario: completed cards sort by cycle time, shortest first
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=cycle&dir=asc"
    Then the response status should be 200
    And the completed card titles should be "Zebra Fix, Chart Done Card, Alpha Report"

  Scenario: completed cards with no owner sort last in either direction
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=owner&dir=desc"
    Then the response status should be 200
    And the completed card titles should be "Chart Done Card, Alpha Report, Zebra Fix"

  Scenario: completed cards sort by the swimlane shown, so a card with no swimlane sorts as the default lane
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=swimlane"
    Then the response status should be 200
    And the completed card titles should be "Chart Done Card, Alpha Report, Zebra Fix"

  Scenario: completed cards sort by oldest closed first
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=closed&dir=asc"
    Then the response status should be 200
    And the completed card titles should be "Alpha Report, Zebra Fix, Chart Done Card"

  Scenario: sorting applies before paging
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=title&page=2&limit=2"
    Then the response status should be 200
    And the completed card titles should be "Zebra Fix"

  Scenario: an unknown sort falls back to the default order
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=colour&dir=sideways"
    Then the response status should be 200
    And the last JSON field "sort" should be "closed"
    And the last JSON field "dir" should be "desc"

  Scenario: each completed card carries its cycle time in days
    When I fetch JSON from "/api/completed-cards?boardSlug=test&sort=title"
    Then the response status should be 200
    And the first completed card cycle time should be 8 days

  Scenario: the summary covers every matching card, not only the page
    When I fetch JSON from "/api/completed-cards?boardSlug=test&limit=1"
    Then the response status should be 200
    And the completed summary field "count" should equal number 3
    And the completed summary field "cycle.count" should equal number 3
    And the completed summary field "cycle.median" should equal number 5
    And the completed summary field "cycle.longest" should equal number 8
    And the completed summary field "cycle.p85" should be null
    And the completed summary histogram should count 3 cards
    And the completed summary should have 10 weeks counting 3 cards
    And the completed summary points should be "Alpha Report, Zebra Fix, Chart Done Card"

  Scenario: the summary follows the filters
    When I fetch JSON from "/api/completed-cards?boardSlug=test&q=zebra"
    Then the response status should be 200
    And the completed summary field "count" should equal number 1
    And the completed summary field "cycle.median" should equal number 1
