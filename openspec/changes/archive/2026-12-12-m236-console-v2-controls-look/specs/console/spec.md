## ADDED Requirements

### Requirement: CON-189 Buttons, fields and the desktop menu as the approved design
Console buttons SHALL be filled `--surface-2` with a soft line, 38px high, 14px words of weight 550 in the middle top
to bottom; small buttons 32px. Base text SHALL be 16px. On a computer the menu SHALL show each item's icon and words,
and mark the open section with a 3px brand bar on the wall side. The brand mark SHALL turn over to Dalan's gate on hover
or focus. A project's main session and its threads SHALL light Projects.

#### Scenario: Words in the middle
- **WHEN** any page of the console is open, in English or Persian, on a phone or a computer
- **THEN** the words of every one-line button sit within 1.5px of its middle, top to bottom

#### Scenario: The desktop menu
- **WHEN** the console opens at 1280 by 800 with icons-only tabs set for the phone
- **THEN** the menu shows the words of each item and the open one has a 3px bar on the wall side
