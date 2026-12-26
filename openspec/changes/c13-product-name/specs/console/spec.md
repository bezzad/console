## MODIFIED Requirements

### Requirement: CON-160 The approved look
The console SHALL use the approved prototype's palette, surfaces, radii, type and density in dark and light, with text and
accent of readable contrast in both. The accent SHALL be Purple by default; Appearance SHALL offer the approved swatches
(Persian Blue, Persian Green, Green and others) and a custom colour (CON-187). The brand SHALL be the prototype's C mark and the program's name. The program SHALL call itself
"Console" («کنسول» in Persian) wherever the user reads its name (brand, Console page, welcome, update and network texts,
command help, the name of the log file); "Dalan" SHALL name only Dalan, the separate program, its sites and its commands.

#### Scenario: Dark theme
- **WHEN** the console opens in the dark theme with the default accent
- **THEN** its canvas, surfaces, lines, text and accent are the prototype's

#### Scenario: The name in Persian
- **WHEN** the console opens in Persian
- **THEN** the brand says «کنسول», and no text calls this program «دالان»

### Requirement: CON-246 Console hero and maintenance buttons
The Console page hero SHALL be named "Console" («کنسول»). Restart and Hard refresh SHALL each have an icon.

#### Scenario: Maintenance
- **WHEN** the owner opens the Console page
- **THEN** the hero says "Console" («کنسول») and the Restart and Hard refresh buttons each hold an icon

### Requirement: CON-256 Only the logo and the name hover
In the app header only the logo and the app's name ("Console vX.Y.Z") SHALL react to the pointer (hover, the logo's
turn, the press that opens the chat). The link SHALL be as wide as its words, left to right in both languages; the rest of
the bar SHALL be empty space.

#### Scenario: The pointer on the empty bar
- **GIVEN** the console at 390 px or 1280 px, in English or Persian
- **WHEN** the pointer rests on the bar between the name and the usage button
- **THEN** the logo does not turn, and the link ends where the version ends
- **AND** on the name the logo turns

### Requirement: CON-342 The header's logo and words share one centre line
The app header's C logo, its name, its version and the usage pill SHALL share one centre line, within 1 px, for any top
padding of the header: in a browser tab and in the installed app, in both languages, on a phone and a computer.

#### Scenario: The installed app on a computer
- **GIVEN** the console installed as an app on a 1280 px screen, so the header has its larger top padding
- **WHEN** the owner opens it
- **THEN** the centre of the logo above the dock is within 1 px of the centre of the name and of the usage pill
