## ADDED Requirements

### Requirement: CON-244 Token history filters are labelled chip rows
The Token history page SHALL show its filters as chip rows, one per filter (range, engine, and the app when there is more
than one), each under or beside its own small label. No other text SHALL stand between the filters and the stats.

#### Scenario: Three rows
- **GIVEN** history with two apps
- **WHEN** the owner opens Token history
- **THEN** three labelled chip rows show, and the page text contains no "null" or "undefined"

### Requirement: CON-245 Devices and Language have no extra text
Devices SHALL NOT show a line under its title. Language SHALL NOT end with a paragraph, its dictation row SHALL have no icon,
and its sections SHALL be named "Interface language" and "Dictation" (Persian «زبان رابط کاربری» and «ورودی صوتی»).

#### Scenario: Language page
- **WHEN** the owner opens Language in Persian
- **THEN** the sections are «زبان رابط کاربری» and «ورودی صوتی» and no closing paragraph shows

### Requirement: CON-246 Console hero and maintenance buttons
The Console page hero SHALL be named "Dalan Console v2". Restart and Hard refresh SHALL each have an icon.

#### Scenario: Maintenance
- **WHEN** the owner opens the Console page
- **THEN** the hero says "Dalan Console v2" and the Restart and Hard refresh buttons each hold an icon
