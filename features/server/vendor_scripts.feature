Feature: Chart library scripts
  The Charts page loads Observable Plot and d3 from /vendor/, served from
  their npm packages in node_modules.

  Background:
    Given the Millrace integration server has profile "charts"

  Scenario: Observable Plot is served at the version package.json pins
    When I request the script "/vendor/plot.umd.min.js"
    Then the script response status should be 200
    And the script should be served as JavaScript
    And the script should start with the Observable Plot banner for the pinned version

  Scenario: d3 is served for Plot
    When I request the script "/vendor/d3.min.js"
    Then the script response status should be 200
    And the script should be served as JavaScript
    And the script should start with "// https://d3js.org v7"

  Scenario: browsers check for a newer script on each load
    When I request the script "/vendor/plot.umd.min.js"
    Then the script should be revalidated on each load
