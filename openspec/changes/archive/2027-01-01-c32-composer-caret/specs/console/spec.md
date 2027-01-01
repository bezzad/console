## ADDED Requirements

### Requirement: CON-606 The caret lands where the message box is tapped
A tap, a click or a selecting drag in the chat's message box SHALL end at the nearest place of the line under it, whatever the language of the page, of that line and of the lines before it; past a line's end that is the line's end. The console SHALL never set the caret or the selection after a tap, and a tap SHALL not move the words on the screen.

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
