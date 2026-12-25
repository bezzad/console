## MODIFIED Requirements

### Requirement: CON-169 The terminal page as the approved prototype
The Terminal tab SHALL be one card: the shell tabs (CON-71), a tool row with the shell's name and the buttons Rename,
Search, Copy and Clear, the real shell screen, a command box that starts with `$` (CON-172), the phone key bar, and a
status line with the connection and "Ready · N shells". There SHALL be no command history and no quick command chips.
The screen SHALL be light in the light theme and dark in the dark theme. The shell stays the real one.

#### Scenario: A command from the box
- **WHEN** the owner types `ls` in the command box and presses Enter
- **THEN** `ls` and Enter go to the shown shell and the box is empty
- **AND** `ls` is not kept or shown anywhere else

#### Scenario: A chip
- **WHEN** the owner opens the Terminal tab
- **THEN** there is no row of command chips and no Command history button (CON-172)

#### Scenario: Rename, search, copy, clear
- **WHEN** the owner renames a shell
- **THEN** its tab and the tool row show the new name, kept in this browser
- **AND** Search finds lines of the screen and its history and scrolls to them; Copy puts the selection (or all lines) on the clipboard; Clear empties the screen

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the card mirrors, and the command box and screen stay left to right

## ADDED Requirements

### Requirement: CON-172 Typed input is never shown or kept
The terminal's command box SHALL only type into the shown shell: Enter sends the box's text exactly as written and
Enter after it, also when the box is empty. Nothing typed SHALL be kept (browser storage, the console, logs) or shown
outside the box and the shell's own screen. When a shell waits for a password (canonical input with echo off), the
console SHALL tell the page, and the box SHALL show dots only until the prompt ends.

#### Scenario: A sudo password
- **WHEN** a shell runs `sudo` and asks for the password, and the owner types it in the box and presses Enter
- **THEN** the box showed dots only, the password goes to the shell once, and it is in no storage, page text or log

#### Scenario: Exactly as typed
- **WHEN** the owner presses Enter on `echo  a ` and then on an empty box
- **THEN** the shell gets `echo  a ` with Enter, then Enter alone

#### Scenario: The old history
- **WHEN** the page loads in a browser that kept `ac.term.hist` (m215)
- **THEN** it is removed

#### Scenario: The shell's own prompt
- **WHEN** the shell waits at its prompt (readline reads raw keys with echo off)
- **THEN** the box shows the text as typed
