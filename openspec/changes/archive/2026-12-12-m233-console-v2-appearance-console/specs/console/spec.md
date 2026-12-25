## ADDED Requirements

### Requirement: CON-187 Appearance and Console page as the approved design
Appearance SHALL show the theme as three cards with a small picture, an accent grid with Custom, a Custom color box with a
picker and a hex field, and a Reduce motion switch kept on this device that stops transitions and moving progress. The
Console page SHALL show the log's last lines with Export, and a Source row with the build's revision and View source.

#### Scenario: Reduce motion
- **WHEN** the owner turns Reduce motion on
- **THEN** the page stops its transitions and animations on this device, also after a reload

#### Scenario: A hex color
- **WHEN** the owner types `#C0392B` in Hex color
- **THEN** the accent becomes that color and Custom is picked
