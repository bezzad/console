## ADDED Requirements

### Requirement: CON-157 Usage as two concentric rings
The header's usage button SHALL show the 5-hour use as the outer ring and the weekly use as the inner ring, each with its
number in its own window's colour; its popover SHALL be a non-modal dialog that does not block the page.

#### Scenario: Two windows
- **GIVEN** an account at 30% of its 5 hours and 60% of its week
- **THEN** the outer ring is 30% full and the inner ring 60%

#### Scenario: A panel that does not block
- **WHEN** the owner opens the usage panel
- **THEN** it is a dialog with `aria-modal="false"`, the chosen account under its title, Close, and Token history
  and Manage accounts at its foot
- **AND** a tab under it works at once and closes the panel
