## ADDED Requirements

### Requirement: CON-606 The caret lands where the message box is tapped
A tap or a click in the chat's message box SHALL put the caret at the nearest place of the line under it, whatever the language of the page, of that line and of the lines before it: past a line's end at that line's end, also of a line the box wrapped by itself, and inside a line at that place. The console SHALL leave the caret and the selection to the browser and never set them after a tap. A drag that selects SHALL end the same way. The place of the words on the screen SHALL not change with a tap.

#### Scenario: A Persian line after an English one
- **GIVEN** a message of an English line and a Persian line, on a phone
- **WHEN** the owner taps past the end of the Persian line and types a letter
- **THEN** the letter is at the end of the Persian line

#### Scenario: An English line after a Persian one
- **GIVEN** a message of a Persian line and an English line
- **WHEN** the owner taps past the end of the English line and types a letter
- **THEN** the letter is at the end of the English line

#### Scenario: A long line
- **GIVEN** a long Persian line after an English one, that the box wrapped into several
- **WHEN** the owner taps past the end of one of them
- **THEN** the caret is at the end of that one, not at its start

#### Scenario: The middle of a line
- **WHEN** the owner taps inside a line
- **THEN** the caret is at that place, not at an end of the line or of the text
