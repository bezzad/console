## ADDED Requirements

### Requirement: CON-215 The parent chat as the approved prototype
A project's main session SHALL be titled by its project, with "Main chat · Persistent" under it. The model menu
SHALL group the models by engine with readable names and a check. A thread's result SHALL show only as its card. Under an
answer only CON-221 applies (no buttons). The context panel SHALL add the chat's cumulative tokens (and cost when known). The
microphone SHALL have no language badge.

#### Scenario: A parent session
- **WHEN** the owner opens a project's main session
- **THEN** the header shows the project's name and "Main chat · Persistent"

#### Scenario: A thread's result
- **WHEN** the console reports that a thread is done and the thread is known
- **THEN** only the thread's card shows under the arrow, not the report's text

#### Scenario: Cumulative tokens
- **WHEN** a turn ends with 12k tokens and the owner opens the context ring
- **THEN** the panel shows "Cumulative tokens 12k" under the context numbers

### Requirement: CON-216 A project's main session is always there
A project's main session SHALL NOT be ended, closed or archived from its header: its header SHALL show no ⋯ menu and
no threads button, only the project's gear. The chip above the message box SHALL be the one count of its threads (all
of them, whatever their state) and SHALL show while the parent has any thread; it opens the threads panel, or on a
wide screen shows the threads column again. Other chats keep their ⋯ menu.

#### Scenario: The main session's header
- **GIVEN** a project's main session with four threads, one of them working
- **WHEN** the owner opens it
- **THEN** the header has the gear and no ⋯ or threads button, and the chip shows "4 threads"

#### Scenario: Every thread done
- **WHEN** all its threads are done
- **THEN** the chip still shows and opens them

#### Scenario: Another chat
- **WHEN** the owner opens a chat that is not a project's main session
- **THEN** its header keeps the ⋯ menu

## MODIFIED Requirements

### Requirement: CON-124 The threads list
While a main chat that has threads is open, the chip above the message box SHALL show the number of all its threads
(CON-216); inside a thread it SHALL NOT show (CON-149). It SHALL open a list of the main chat's threads with their
state; a tap opens one. `GET /api/threads?sid=` SHALL return them: id, title, task, state, last reply in short.

#### Scenario: Two threads
- **GIVEN** a chat with a working thread and a done thread
- **WHEN** the owner taps the threads chip
- **THEN** both are listed with their states, and the chip shows 2

### Requirement: CON-149 A thread's header
Inside a thread the chat bar SHALL show a back button to the main session at the start, the thread's title and one
state badge (its icon and word, the same states as its card) on one centre line. The threads chip
(CON-124) SHALL NOT show inside a thread.

#### Scenario: Open a thread
- **WHEN** the owner taps a thread's card
- **THEN** the bar shows the back button, the thread's title and its state, and no threads chip

### Requirement: CON-162 The desktop workspace
Over 900 px the console SHALL show the prototype's workspace: the list (Projects or Chat, picked by the dock) as a
column beside the conversation, and from 1100 px the main session's threads as a column at the end side. Each column
SHALL scroll on its own, hide and take a width at its inner edge; the browser keeps both. A narrower screen SHALL keep
one view at a time with Back.

#### Scenario: A project on a desktop
- **WHEN** the owner opens a project from the list on a 1440 px screen
- **THEN** its main session opens beside the list, the project is marked in the list, and its threads show at the end side

#### Scenario: Hide and resize
- **WHEN** the owner hides the threads column or drags the list's edge
- **THEN** the column hides (the threads chip above the message box shows it again, CON-216) or the list takes the new width, also after a reload

#### Scenario: A phone
- **WHEN** the console opens at 390 px
- **THEN** the list and the chat are separate views and the chat has Back to the list

### Requirement: CON-163 The header and the message box as the approved prototype
Inside a chat the header SHALL be one row: the project's tile, the title and its grey line, the
project's gear and a ⋯ menu (a project's main session has no ⋯, CON-216). The message box SHALL be one rounded box with the text on top and its tools, the context
ring (real numbers only), the model and Send under it. A message's code block SHALL have a head with its language and
Copy. On a phone the threads SHALL be a page of their own. The app header SHALL read left to right.

#### Scenario: A chat on a desktop
- **WHEN** the owner opens a project's main session on a 1440 px screen
- **THEN** the header shows the project's tile, the project's name, "Main chat · Persistent" and the gear on one line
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
