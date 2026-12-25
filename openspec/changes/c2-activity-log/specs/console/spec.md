## MODIFIED Requirements

### Requirement: CON-187 Appearance and Console page as the approved design
Appearance SHALL show the theme as three cards with a small picture, an accent grid with Custom, a Custom color box with a
picker and a hex field, and a Reduce motion switch kept on this device that stops transitions and moving progress. The
Console page SHALL show the Activity log navigation row and a Source row with the build's revision and View source.

#### Scenario: Reduce motion
- **WHEN** the owner turns Reduce motion on
- **THEN** the page stops its transitions and animations on this device, also after a reload

#### Scenario: A hex color
- **WHEN** the owner types `#C0392B` in Hex color
- **THEN** the accent becomes that color and Custom is picked

## ADDED Requirements

### Requirement: CON-483 Browse and export the activity log
Console settings SHALL show the Activity log row without fetching or showing any log entries. The Activity log page SHALL open on the newest entries and update while visible. Older entries SHALL load on scroll through bounded cursor pages. New entries SHALL preserve the reader's place when they scroll into history. The page SHALL provide the existing scrubbed export.

#### Scenario: Open and read on a phone
- **WHEN** the owner opens Activity log from Console settings
- **THEN** the page shows the latest entries first and wraps long lines at 320 px in either direction and theme
- **AND** scrolling loads older entries to the start, while new entries arrive without moving the reader
- **AND** leaving or hiding the page stops its live reads until it is visible again

#### Scenario: Read a growing log
- **WHEN** the owner reads the latest bounded page, then reads older entries and checks for new ones
- **THEN** each cursor yields its own ordered entries without gaps or duplicates and the oldest page has no previous cursor
- **AND** the existing tail API and export remain scrubbed

### Requirement: CON-484 Clear the activity log with an audit entry
A same-origin, CSRF-protected POST by the signed-in owner SHALL clear the activity log after the page's destructive confirmation. Clearing SHALL atomically replace the sealed log with one entry naming the owner and time, with mode 0600 where supported. Appends SHALL be ordered before or after the replacement. The audit CLI SHALL read the result.

#### Scenario: Confirm or cancel
- **WHEN** the owner presses Clear logs on the Activity log page
- **THEN** the console dialog asks for confirmation
- **AND** Cancel keeps the entries while confirmation clears the visible history

#### Scenario: Clear access and persistence
- **WHEN** a signed-in owner sends a same-origin POST with valid CSRF
- **THEN** older cursors cannot read deleted entries and the CLI reads the sealed clear entry with the actor and time
- **AND** a missing session, cross-origin request, or missing CSRF cannot clear the log
