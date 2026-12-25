## ADDED Requirements

### Requirement: CON-36 Select sessions
Every session card on the Sessions page SHALL have a checkbox. While one or more are selected, a bar at the top SHALL show how many, a "Select all" for the sessions shown, Archive (Unarchive when all selected are archived), Delete and Cancel. Delete SHALL ask once for all the selected sessions.

#### Scenario: Select all and delete
- **WHEN** the owner ticks "Select all" and presses Delete and confirms once
- **THEN** every session that was shown is deleted, and the list shows the result

### Requirement: CON-37 Many sessions in one call
The console SHALL archive, unarchive or delete many sessions in one call. Archive and unarchive SHALL write the sealed store once. A session that can not be changed (outside the allowed folders, open in the console, busy on the PC) SHALL be named with its reason while the others are done. Each session SHALL be audited (CON-07).

#### Scenario: One fails
- **GIVEN** two sessions in a project and one outside the allowed folders
- **WHEN** the page deletes all three in one call
- **THEN** the two are gone and the answer names the third with its reason
