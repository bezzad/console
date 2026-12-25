## ADDED Requirements

### Requirement: CON-342 The header's logo and words share one centre line
The app header's C logo, its name, its version and the usage pill SHALL share one centre line, within 1 px, for any top
padding of the header: in a browser tab and in the installed app, in both languages, on a phone and a computer.

#### Scenario: The installed app on a computer
- **GIVEN** the console installed as an app on a 1280 px screen, so the header has its larger top padding
- **WHEN** the owner opens it
- **THEN** the centre of the logo above the dock is within 1 px of the centre of "Dalan Console v2" and of the usage pill
