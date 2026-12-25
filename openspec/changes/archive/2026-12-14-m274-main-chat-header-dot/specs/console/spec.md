## ADDED Requirements

### Requirement: CON-254 The main chat's header shows its state after the name
A project's main chat SHALL have no grey line under its name. Its state dot (green when ready, orange while thinking, red
at a usage limit; its state in words as its tooltip) SHALL sit on the name's line, right after the name. The name's
vertical centre SHALL be the project tile's centre, within 1 px. RTL SHALL mirror LTR.

#### Scenario: A main chat on a phone
- **WHEN** the owner opens a project's main chat on a 390 px screen in Persian
- **THEN** the header shows the tile, the project's name and the dot after it on one line, with no "Main chat · Persistent"
- **AND** the name's centre is the tile's centre

## MODIFIED Requirements

### Requirement: CON-163 The header and the message box as the approved prototype
Inside a chat the header SHALL be one row: the project's tile, the title and its grey line (a project's main chat has none,
CON-254), the project's gear and a ⋯ menu (a project's main session has no ⋯, CON-216). The message box SHALL be one
rounded box with the text on top and its tools, the context ring (real numbers only), the model and Send under it. A
message's code block SHALL have a head with its language and Copy. On a phone the threads SHALL be a page of their own. The
app header SHALL read left to right.

#### Scenario: A chat on a desktop
- **WHEN** the owner opens a project's main session on a 1440 px screen
- **THEN** the header shows the project's tile, the project's name with its state dot and the gear on one line
- **AND** the message box shows attach and dictation at the start, the context ring, the model and Send at the end

#### Scenario: A code block
- **WHEN** an answer holds a fenced `python` block
- **THEN** its head shows `python` and Copy, which copies only the code

#### Scenario: The context before the first answer
- **WHEN** the owner opens the context ring of a new chat
- **THEN** it says the numbers come after the first answer, and shows the percent once Claude sends them

#### Scenario: Threads on a phone
- **WHEN** the owner presses the threads chip on a 390 px screen
- **THEN** the threads fill the screen between the app header and the tabs, with their footer, and Back returns to the chat

### Requirement: CON-215 The parent chat as the approved prototype
A project's main session SHALL be titled by its project, with its state dot after the name (CON-254). The model menu
SHALL group the models by engine with readable names and a check. A thread's result SHALL show only as its card. Under an
answer only CON-221 applies (no buttons). The context panel SHALL add the chat's cumulative tokens (and cost when known). The
microphone SHALL have no language badge.

#### Scenario: A parent session
- **WHEN** the owner opens a project's main session
- **THEN** the header shows the project's name and its state dot, with no line under it

#### Scenario: A thread's result
- **WHEN** the console reports that a thread is done and the thread is known
- **THEN** only the thread's card shows under the arrow, not the report's text

#### Scenario: Cumulative tokens
- **WHEN** a turn ends with 12k tokens and the owner opens the context ring
- **THEN** the panel shows "Cumulative tokens 12k" under the context numbers
