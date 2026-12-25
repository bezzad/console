## MODIFIED Requirements

### Requirement: CON-169 The terminal page as the approved prototype
The Terminal tab SHALL be one card: the shell tabs (CON-71), a tool row with the shell's name and the buttons Rename,
Search, Copy and Clear, the real shell screen, the phone key bar, and a status line with the connection and
"Ready · N shells". There SHALL be no command box: the owner types in the screen itself (CON-172). There SHALL be no
command history and no quick command chips. The screen SHALL be light in the light theme and dark in the dark theme.
The shell stays the real one.

#### Scenario: A command from the box
- **WHEN** the owner opens the Terminal tab, types `ls` in the screen and presses Enter
- **THEN** there is no command box or Run button under the screen, and `ls` and Enter go to the shown shell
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
- **THEN** the card mirrors, and the screen stays left to right

### Requirement: CON-172 Typed input is never shown or kept
The owner SHALL type straight into the shell screen: every key SHALL go to the shown shell as it is pressed, so the
shell's own keys work. On a touch screen a tap on the screen SHALL open the phone keyboard, and the key bar's Shift and
Ctrl SHALL change the next key. The screen's hidden field SHALL use text of at least 16 px. Nothing typed SHALL be kept
(browser storage, the console, logs) or shown outside the shell's own screen.

#### Scenario: A sudo password
- **WHEN** a shell runs `sudo` and asks for the password, and the owner types it in the screen and presses Enter
- **THEN** the shell's own echo keeps it off the screen, it goes to the shell once, and it is in no storage, page text or log

#### Scenario: Exactly as typed
- **WHEN** the owner types `echo  a ` in the screen and presses Enter
- **THEN** the shell gets each key as pressed, spaces too, then Enter

#### Scenario: The shell's own prompt
- **WHEN** the shell waits at its prompt and the owner presses ↑ (keyboard or key bar) or Tab
- **THEN** the key goes to the shell, so its own history and completion work

#### Scenario: Typing on a phone
- **WHEN** the owner taps the screen on a phone and types `ls`, Backspace, `s` and Enter
- **THEN** the keyboard opens, and the shell gets `l`, `s`, Backspace, `s` and Enter, each as it is pressed

#### Scenario: Ctrl and Shift from the key bar
- **WHEN** the owner presses Ctrl on the key bar, then `c` on the phone keyboard; then Shift, then `a`
- **THEN** the shell gets Ctrl+C, then `A`

#### Scenario: The cursor above the keyboard
- **GIVEN** a screen full of lines
- **WHEN** the phone keyboard opens and covers the lower half of the screen
- **THEN** the screen and the key bar are above the keyboard and the cursor's line is shown

#### Scenario: The old history
- **WHEN** the page loads in a browser that kept `ac.term.hist` (m215)
- **THEN** it is removed
