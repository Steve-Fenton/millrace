Feature: Completed table sort headers
  Clicking a header sorts by that column; clicking it again flips the
  direction. The page and the API read sort and dir with the same rules.

  Scenario Outline: clicking a header picks the next sort
    Given the completed table is sorted by "<sort>" "<dir>"
    When I click the "<column>" sort header
    Then the completed table should be sorted by "<nextSort>" "<nextDir>"

    Examples:
      | sort   | dir  | column   | nextSort | nextDir |
      | closed | desc | closed   | closed   | asc     |
      | closed | asc  | closed   | closed   | desc    |
      | closed | desc | title    | title    | asc     |
      | title  | asc  | cycle    | cycle    | desc    |
      | cycle  | desc | owner    | owner    | asc     |
      | owner  | asc  | created  | created  | desc    |
