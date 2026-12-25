## ADDED Requirements

### Requirement: CON-322 The terminal's last row is always seen
The console SHALL size the Terminal from its screen's content box (its size minus its own padding): the rows and columns
it gives the shell SHALL all fit fully inside it, so no row or column is cut. Under the last row an empty band of about
one row (at least 12 px) SHALL stay above the key bar, or above the status line where there is no key bar. The size SHALL
be measured again when the screen changes size and when the font has loaded.

#### Scenario: A phone
- **GIVEN** the Terminal on an iPhone, with the key bar under it
- **WHEN** the shell fills every row
- **THEN** the last row ends at least 12 px above the key bar's top, and every row and column is inside the screen

#### Scenario: A computer
- **GIVEN** the Terminal on a computer (no key bar)
- **WHEN** the window is made shorter
- **THEN** the terminal has fewer rows, and the last one still ends at least 12 px above the status line
