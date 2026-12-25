## ADDED Requirements

### Requirement: CON-169 The terminal page as the approved prototype
The Terminal tab SHALL be one card: the shell tabs (CON-71), a tool row with the shell's name and the buttons Rename,
Command history, Search, Copy and Clear, the real shell screen, quick command chips, a command box that starts with `$`,
the phone key bar, and a status line with the connection and "Ready · N shells". The screen SHALL be light in the light
theme and dark in the dark theme. The shell stays the real one.

#### Scenario: A command from the box
- **WHEN** the owner types `ls` in the command box and presses Enter
- **THEN** `ls` and Enter go to the shown shell, the box is empty, and `ls` is in the command history and the chips

#### Scenario: A chip
- **WHEN** the owner presses the chip `git status`
- **THEN** that command goes to the shown shell

#### Scenario: Rename, search, copy, clear
- **WHEN** the owner renames a shell
- **THEN** its tab and the tool row show the new name, kept in this browser
- **AND** Search finds lines of the screen and its history and scrolls to them; Copy puts the selection (or all lines) on the clipboard; Clear empties the screen

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the card mirrors, and the command box, chips and screen stay left to right
