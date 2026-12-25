## MODIFIED Requirements

### Requirement: CON-49 The terminal keys stay above the phone keyboard
While a phone keyboard is open, the console page SHALL fit the part of the screen the keyboard leaves (`visualViewport`), so the terminal's key bar and the chat's message box sit right above the keyboard, and the bottom tabs SHALL be hidden until the keyboard closes. The only bar above the terminal SHALL be its tab bar (CON-71). The key bar SHALL have no Reconnect key: a dropped shell SHALL connect again by itself. On a computer the key bar SHALL be hidden. The key bar SHALL have no empty band under it.

#### Scenario: Typing in the terminal on a phone
- **GIVEN** the Terminal tab on a phone
- **WHEN** the keyboard opens and covers the lower half of the screen
- **THEN** the key bar is fully above the keyboard, the tabs are hidden, and they come back when the keyboard closes

#### Scenario: The browser's bars, no keyboard
- **GIVEN** the console in a phone browser (not the installed app)
- **WHEN** the browser shows its own top and bottom bars and no text field is focused
- **THEN** the bottom tabs stay: only a focused text field counts as an open keyboard

#### Scenario: Reconnect
- **WHEN** the shell's connection drops
- **THEN** it connects again by itself; there is no Reconnect key, and the only bar above the terminal is the tab bar

## ADDED Requirements

### Requirement: CON-71 Terminal tabs
The Terminal tab SHALL have a tab bar above the terminal, like a Linux terminal: one tab per shell open on the PC (so a reload or another device shows the same tabs), the shown one marked, a × on each tab that closes its shell, and a + at the end that opens a new shell in a new tab. A shell that ends SHALL close its tab; when the last tab closes, a new shell SHALL open. Shell names SHALL be checked. Hidden tabs' shells SHALL live on until no page watched any shell for `shell_idle` seconds.

#### Scenario: A new tab
- **GIVEN** the Terminal tab with one shell
- **WHEN** the owner presses +
- **THEN** a second tab opens and is shown, and the first shell still runs

#### Scenario: Closing a tab
- **WHEN** the owner presses × on a tab
- **THEN** its shell ends and the tab goes; the shell next to it is shown

#### Scenario: A bad name
- **WHEN** a page asks for the shell `../x`
- **THEN** it gets an error and no shell opens

#### Scenario: Idle shells
- **GIVEN** two shells and a page that shows only one of them
- **WHEN** `shell_idle` seconds pass
- **THEN** both still run; they close together only after no page watched any shell for `shell_idle` seconds
