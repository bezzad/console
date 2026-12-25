## ADDED Requirements

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu component. The header's usage button SHALL open it for the app's default (new
sessions); the session's account chip SHALL open it for that chat only. Its rows SHALL be the Claude accounts with their
usage, then the local models that are on. "This PC" SHALL be listed only while it is in use. The menu SHALL fit the screen.

#### Scenario: A chat goes on with a local model
- **GIVEN** a Claude session and a local model that is on
- **WHEN** the owner opens the session's account menu and taps the local model
- **THEN** the chat goes on with that model, and its chip shows the model's name
- **AND** a later tap on a Claude account brings the chat back to Claude on that account

#### Scenario: The app's default from the header
- **GIVEN** a session is open
- **WHEN** the owner opens the header's usage menu and picks a local model
- **THEN** the same rows are shown as in the session's menu, with Token history under them
- **AND** new sessions start with that model, and the open session keeps its own model

#### Scenario: This PC is not listed
- **GIVEN** the accounts This PC and Work, and Work is in use
- **WHEN** the owner opens either menu
- **THEN** Work is listed and This PC is not

#### Scenario: A local model as the choice
- **WHEN** a local model is the choice of the app or of a chat
- **THEN** its button shows the model's name in place of the usage ring

#### Scenario: A Codex chat
- **WHEN** the owner opens the menu of a Codex chat
- **THEN** it lists the Codex accounts (CON-64)

## MODIFIED Requirements

### Requirement: CON-49 The terminal keys stay above the phone keyboard
While a phone keyboard is open, the console page SHALL fit the part of the screen the keyboard leaves (`visualViewport`), so the terminal's key bar and the chat's message box sit right above the keyboard, and the bottom tabs SHALL be hidden until it closes. The message box SHALL grow with its text only up to 25% of the visible height while the keyboard is open (40% otherwise), so a long message with photos never pushes it under the keyboard. The only bar above the terminal SHALL be its tab bar (CON-71). The key bar SHALL have no Reconnect key (a dropped shell connects again by itself), SHALL be hidden on a computer and SHALL have no empty band under it.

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

#### Scenario: A long message with a photo on a phone
- **GIVEN** a chat on a phone with a photo attached and a long message in the box
- **WHEN** the keyboard opens and covers the lower half of the screen
- **THEN** the whole message box and its send button are above the keyboard
