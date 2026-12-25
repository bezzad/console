## ADDED Requirements

### Requirement: CON-163 The header and the message box as the approved prototype
Inside a chat the header SHALL be one row: the project's tile, the title and its grey line, the threads toggle, the
project's gear and a ⋯ menu. The message box SHALL be one rounded box with the text on top and its tools, the context
ring (real numbers only), the model and Send under it. A message's code block SHALL have a head with its language and
Copy. On a phone the threads SHALL be a page of their own. The app header SHALL read left to right.

#### Scenario: A chat on a desktop
- **WHEN** the owner opens a project's main session on a 1440 px screen
- **THEN** the header shows the project's tile, the title and "Main session", Threads, the gear and ⋯ on one line
- **AND** the message box shows attach and dictation at the start, the context ring, the model and Send at the end

#### Scenario: A code block
- **WHEN** an answer holds a fenced `python` block
- **THEN** its head shows `python` and Copy, which copies only the code

#### Scenario: The context before the first answer
- **WHEN** the owner opens the context ring of a new chat
- **THEN** it says the numbers come after the first answer, and shows the percent once Claude sends them

#### Scenario: Threads on a phone
- **WHEN** the owner presses the threads toggle on a 390 px screen
- **THEN** the threads fill the screen between the app header and the tabs, with their footer, and Back returns to the chat

## MODIFIED Requirements

### Requirement: CON-68 Session header and composer alignment
The console SHALL show the same app header, with its version, on every view; Settings SHALL be a navigation tab
(CON-154). The session header (CON-163) SHALL show a state dot without words (its state in the tooltip), and the gear
and ⋯ as icon buttons with tooltips; ⋯ holds New session, Archive and End. There SHALL be no Session details panel. The
model panel SHALL open above the message box, inside the screen.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** its title and model can shorten to fit, and the message box's tools sit on one line under its text
- **AND** opening the model panel leaves the bar, chat and composer available without horizontal scrolling

#### Scenario: Session details and settings
- **WHEN** the owner points at the gear or ⋯
- **THEN** each shows its name as a tooltip and has it as its accessible label, with no visible text
- **AND** Settings stays in the navigation

### Requirement: CON-120 A model picker in the chat bar
The message box SHALL show the model of the chat (or thread, or the new one being drafted) as a button with a short
name (`claude-opus-5-5` as `Opus 5.5`) and a chevron (CON-163). It SHALL open a menu of the models that are on for the
chat's engine. A pick SHALL change only that chat and SHALL apply from its next message, after the answer running now;
the app's defaults SHALL NOT change.

#### Scenario: A stronger model for one chat
- **GIVEN** an open Claude chat on the default model
- **WHEN** the owner picks `claude-opus-5-5` in the message box
- **THEN** the button shows `Opus 5.5` and the chat's next message runs with `--model claude-opus-5-5`
- **AND** a new session still starts on the default model

### Requirement: CON-31 The project on the title
The chat header SHALL show the project of the session on the title's grey line and as the tile before the title
(CON-163), for a new session ("New session" and the project name) and for an open one, so the owner sees which project
is picked.

#### Scenario: New session
- **WHEN** the owner starts a new session in the project `ArcaneBot`
- **THEN** the chat header shows the title and `ArcaneBot` under or beside it
