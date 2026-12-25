## ADDED Requirements

### Requirement: CON-229 English words sit on the middle of a control
In the English page the words of a button, tab, chip and badge SHALL sit on the middle of their box: the capitals of the page font SHALL be centred on the line box within 2% of the font size. The Persian page SHALL keep its own metrics.

#### Scenario: English capitals
- **WHEN** the console is open in English
- **THEN** the middle of a capital letter is within 2% of the font size from the middle of its line box

### Requirement: CON-230 A long name never widens a list
The chat list and the project list SHALL keep one column of the screen's width. A long name SHALL end in an ellipsis, a Latin name in a Persian row SHALL keep its first letters, and no row or button SHALL leave the list or make it scroll sideways.

#### Scenario: A long project name at 320 px
- **GIVEN** a project whose name is 42 letters
- **WHEN** the Projects tab is open at 320 px, in either language
- **THEN** the list does not scroll sideways and every row and its buttons lie inside the list

### Requirement: CON-231 Search and its filters fit
Search SHALL keep room for its icon on both sides; an empty Search box SHALL take the page's direction so a long placeholder ends in an ellipsis; the app filter SHALL show its selected words whole at 320 px; the model chip's label SHALL take the direction of its own words.

#### Scenario: The chat list at 320 px in Persian
- **WHEN** the Chat tab is open at 320 px in Persian
- **THEN** the placeholder never lies under the icon and the app filter shows «همه‌ی برنامه‌ها» whole
