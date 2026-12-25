## ADDED Requirements

### Requirement: CON-83 The app icon fits a mask
The console's manifest (the file and the one inside the page) SHALL list a "maskable" icon of its own, 512 by 512:
the console icon in the safe zone on a full square of the manifest's `background_color`, with no clear or white
pixels. No other icon SHALL be "maskable".

#### Scenario: Android splash screen
- **GIVEN** the console installed as an app on Android
- **WHEN** the owner opens it
- **THEN** the splash shows the console icon on the dark ground, with no white square around it

#### Scenario: The page's manifest
- **WHEN** the page is loaded
- **THEN** its manifest has exactly one "maskable" icon, a 512 PNG whose corner pixels are the manifest's `background_color`
