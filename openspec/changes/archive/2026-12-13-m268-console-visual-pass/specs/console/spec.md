## ADDED Requirements

### Requirement: CON-248 Words sit on the middle of a control
On every console screen the words of a button, chip, tab and badge SHALL sit on the middle of the control's content box, within 10% of the font size (at least 1.5 px): Latin words by the ink of their letters, Persian words by their line, in both languages.

#### Scenario: Every settings page in Persian at 320 px
- **WHEN** each console screen is open in Persian or English, at 320, 768 or 1280 px
- **THEN** no button, chip, tab or badge has its words off its middle

### Requirement: CON-249 Nothing overlaps
No text, icon, badge or button on a console screen SHALL overlap another that is not part of it. A long title wraps or ends in an ellipsis; badges and actions move to their own row only when needed, and never cover or move the title.

#### Scenario: A long mixed title with six PR badges
- **GIVEN** a chat whose title mixes Persian and English and that has six PR badges
- **WHEN** the chat list is open at 320 px
- **THEN** the title, the badges and the actions do not overlap

### Requirement: CON-250 Nothing is cut or off the screen
No words on a console screen SHALL be cut without an ellipsis, no piece SHALL lie outside the screen unless it is in a box that scrolls sideways, and no page SHALL scroll sideways.

#### Scenario: A title with no space
- **GIVEN** a chat title of 80 letters with no space
- **WHEN** the chat list is open at 320 px
- **THEN** it ends in an ellipsis inside its card and the page does not scroll sideways
