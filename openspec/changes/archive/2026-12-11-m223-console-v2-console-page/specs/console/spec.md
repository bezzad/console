## ADDED Requirements

### Requirement: CON-177 The Console page like the approved prototype
The Console page in Settings SHALL show a hero card (the Console name, its tagline and a Ready state), then an Installation box with the version and the data folder, then a Maintenance box with one row each for Restart, Hard refresh, Check for update (only when the console can update), Automatic update (same condition) and the Log. Each row SHALL show its name, one grey note and its button or switch at the end. What each button does SHALL not change.

#### Scenario: The page rows
- **WHEN** the Console page is open
- **THEN** the hero card, the Installation box and the Maintenance box show, and Hard refresh is a button at the end of its row
