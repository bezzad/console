## MODIFIED Requirements

### Requirement: CON-124 The threads list
While a main chat that has threads is open, the chip above the message box SHALL show while it has any thread, with
the number of its threads at work (CON-247); inside a thread it SHALL NOT show (CON-149). It SHALL open a list of all
the main chat's threads with their state; a tap opens one. `GET /api/threads?sid=` SHALL return them: id, title, task,
state, last reply in short.

#### Scenario: Two threads
- **GIVEN** a chat with a working thread and a done thread
- **WHEN** the owner taps the threads chip
- **THEN** both are listed with their states, and the chip shows 1

### Requirement: CON-216 A project's main session is always there
A project's main session SHALL NOT be ended, closed or archived from its header: its header SHALL show no ⋯ menu and
no threads button, only the project's gear. The chip above the message box SHALL be the one way to its threads and
SHALL show while the parent has any thread, with the number of its threads at work (CON-247); it opens the threads
panel, or on a wide screen shows the threads column again. Other chats keep their ⋯ menu.

#### Scenario: The main session's header
- **GIVEN** a project's main session with four threads: one working, one queued and two done
- **WHEN** the owner opens it
- **THEN** the header has the gear and no ⋯ or threads button, and the chip shows "2 active threads"

#### Scenario: Every thread done
- **WHEN** all its threads are done
- **THEN** the chip still shows, says "Threads" with no number, and opens them

#### Scenario: Another chat
- **WHEN** the owner opens a chat that is not a project's main session
- **THEN** its header keeps the ⋯ menu

## ADDED Requirements

### Requirement: CON-247 The threads chip counts only the threads at work
The number on the threads chip above the main chat's message box SHALL be only its threads at work or waiting their
turn: starting, working, waiting for a permission, with a question, paused by a usage limit, queued, or blocked by
another thread. Done, cancelled, stopped and failed threads SHALL NOT count. The chip SHALL say "N active threads"
("1 active thread" for one), and just "Threads" when none is at work. The threads panel and column SHALL still list
and count every thread.

#### Scenario: One thread at work of nineteen
- **GIVEN** a main chat with nineteen threads: one working, the rest done, cancelled, stopped or failed
- **WHEN** the owner opens it
- **THEN** the chip says "1 active thread", and its panel lists all nineteen

#### Scenario: Queued and asking threads
- **WHEN** one more thread is queued, one asks a question and one is blocked by another
- **THEN** the chip says "4 active threads"
