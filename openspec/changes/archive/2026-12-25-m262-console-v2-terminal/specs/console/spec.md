## ADDED Requirements

### Requirement: CON-233 Terminal tabs are raised and joined to the toolbar
In the Terminal tab each shell SHALL be a raised tab: no frame while it is not shown, a frame on the sides and top while shown,
no bottom edge, and the colour of the row under it so both are one piece. A tab SHALL hold a status dot (filled green while
its stream is open, a ring otherwise), the shell's name and a small ×. The new-shell button SHALL be a square + at the
start of the row, before the tabs.

#### Scenario: Two shells
- **GIVEN** two shells are open
- **WHEN** the owner opens the Terminal tab
- **THEN** the shown tab touches the folder row below it and has its colour, the other has no frame
- **AND** the shown tab's dot is filled, the + is a square before the first tab, in both directions

### Requirement: CON-234 The toolbar shows the shells' folder
The row under the tabs SHALL show a folder icon and the folder the shells start in (`~`), then rename, search, copy and clear
as icon buttons on one centre line. The shell's own name SHALL be shown in its tab only.

#### Scenario: Rename
- **WHEN** the owner renames the shell to Build
- **THEN** the tab says Build and the folder row still says `~`

### Requirement: CON-235 Phone keys are an even grid
On a touch screen the key bar SHALL be twelve keys in a grid of six equal columns and two rows: Esc, Tab, Shift, Ctrl, ↑, ↓ on
the first row; Enter, ^C, Paste, Photo, ←, → on the second. Every key SHALL have the same width.

#### Scenario: A phone
- **WHEN** the owner opens the Terminal tab on a 390 px touch screen
- **THEN** ↑ and ↓ share the first row, ← and → the second, and all keys are as wide as Esc
