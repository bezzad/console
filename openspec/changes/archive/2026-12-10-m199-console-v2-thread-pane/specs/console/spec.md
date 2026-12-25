## ADDED Requirements

### Requirement: CON-153 The thread beside its main session on a desktop
On a screen 1100px wide or more, opening a thread from its main session SHALL show the thread in a second pane beside
the main session, both live; Close SHALL leave the main session alone. A narrower screen SHALL keep one pane with Back.
Only the console's own page MAY frame the console.

#### Scenario: Desktop
- **GIVEN** a 1440px screen with a main session open
- **WHEN** the owner opens one of its threads
- **THEN** the thread shows beside the main session and both can be written to

#### Scenario: Narrow again
- **GIVEN** a thread open beside its main session
- **WHEN** the screen becomes narrower than 1100px
- **THEN** the pane closes and the thread opens in the one pane with Back
