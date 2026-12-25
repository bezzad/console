## ADDED Requirements

### Requirement: CON-49 The terminal keys stay above the phone keyboard
While a phone keyboard is open, the console page SHALL fit the part of the screen the keyboard leaves (`visualViewport`), so the terminal's key bar and the chat's message box sit right above the keyboard, and the bottom tabs SHALL be hidden until the keyboard closes. The Terminal tab SHALL have no bar above the terminal: Reconnect SHALL be a key of the key bar, the only one shown on a computer. The key bar SHALL have no empty band under it.

#### Scenario: Typing in the terminal on a phone
- **GIVEN** the Terminal tab on a phone
- **WHEN** the keyboard opens and covers the lower half of the screen
- **THEN** the key bar is fully above the keyboard, the tabs are hidden, and they come back when the keyboard closes

#### Scenario: Reconnect
- **WHEN** the owner presses the Reconnect key
- **THEN** the shell connects again, and there is no bar above the terminal
