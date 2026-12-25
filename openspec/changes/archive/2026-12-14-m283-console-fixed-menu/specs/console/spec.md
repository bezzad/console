## ADDED Requirements

### Requirement: CON-275 The console's menus stay in place while the content scrolls
On a computer the console's dock, its header and the Settings side menu SHALL keep their place on the screen while the
content scrolls; only the content area SHALL scroll. The Settings side menu SHALL be as tall as the visible part of the
view. No script focus or scroll SHALL move the area that holds the views. A phone SHALL keep its bottom bar and the
one-column Settings, in both directions.

#### Scenario: Scroll a long Settings section
- **GIVEN** the console on a 1280×800 screen, in English or Persian, on a long Settings section
- **WHEN** the owner scrolls the section to its end
- **THEN** the section scrolls and the dock, the header and the Settings side menu stay where they were

#### Scenario: A script tries to scroll the views' area
- **GIVEN** the console on a computer
- **WHEN** a script sets the scroll of the area that holds the views
- **THEN** it stays at the top, so a view's own header never moves away
