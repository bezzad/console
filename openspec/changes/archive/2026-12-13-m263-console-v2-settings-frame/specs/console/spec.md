## ADDED Requirements

### Requirement: CON-236 The settings menu folds away on a computer
On a computer (50em and wider) the Settings menu's head SHALL hold its title and a fold button at the end. Folded, the menu
SHALL be hidden, the page SHALL use the whole width and a button at the start of the page SHALL show the menu again. The state
SHALL be kept in this browser. Sign out SHALL stay in the menu.

#### Scenario: Fold and show
- **WHEN** the owner presses the fold button and reloads the page
- **THEN** the menu is still folded, and the button at the page's start brings it back

### Requirement: CON-237 The phone settings list is flat rows
Under 50em the Settings list SHALL be rows of at least 58 px, each over a 1 px line, with no box around the list and no value at
the end of a row (the › stays). A page's back row (‹ and the title) SHALL span the full screen width with its line.

#### Scenario: A phone
- **WHEN** the owner opens Settings on a 390 px screen and then a page
- **THEN** the rows have lines and no values, and the back row's line runs from edge to edge

### Requirement: CON-238 Rows in a box have lines
Rows inside a settings box (`.set-box`) SHALL be split by 1 px `--line` lines. The Manage project button in General SHALL be a
small (32 px) filled button.

#### Scenario: General
- **WHEN** the owner opens Settings → General
- **THEN** every row of the box after the first has a 1 px top line, and Manage project is 32 px high and filled
