## ADDED Requirements

### Requirement: CON-176 Project groups like the approved prototype
The Projects list SHALL show a Pinned group over an All projects group when a project is pinned. A project row SHALL show its icon, its name and, under it on one line, its active threads. The row's gear (the project's settings) SHALL take no room and appear on hover or keyboard focus where there is a mouse, and SHALL always show on a touch screen. What Pin, the gear and a tap on a row do SHALL not change.

#### Scenario: Groups and room
- **WHEN** one project is pinned
- **THEN** the list shows Pinned over All projects, and a row's threads line is not cut

#### Scenario: The gear on a mouse screen
- **WHEN** the mouse is over a row
- **THEN** its gear shows and opens that project's settings
