## ADDED Requirements

### Requirement: CON-133 A session and a thread keep their own model
A session or thread SHALL reopen on the model it last ran on or was set to (its own pick, a thread's thread default),
never on the model the page shows as the app's default, until the owner changes it in its bar (CON-120). The chat's
model chip SHALL show the model Claude reports it runs when the pick is the default ("default" is Claude's own default:
the console passes no `--model`).

#### Scenario: Sonnet stays
- **GIVEN** a session set to `claude-sonnet-5-5`
- **WHEN** it is closed and the owner opens it again while the app's default is "default"
- **THEN** it runs with `--model claude-sonnet-5-5` and its chip shows `Sonnet 5.5`

#### Scenario: A thread of one turn
- **GIVEN** a thread that started on the thread model `claude-opus-5-5` and answered once
- **WHEN** the owner opens it from its card
- **THEN** it runs on `claude-opus-5-5`

#### Scenario: The real model
- **GIVEN** a chat on the default model
- **WHEN** Claude starts and says it runs `claude-opus-5-5`
- **THEN** the chip shows `Opus 5.5`, and its tooltip says it is the default

### Requirement: CON-134 A working thread keeps the console busy
The console SHALL NOT be idle (CON-67) while a thread starts, works or waits for a permission, whatever its engine and
whether or not it has a session id yet, even when its main session only waits for it. GET /api/state SHALL say in
`working` what works now ("" when nothing).

#### Scenario: The main session waits
- **GIVEN** a main session that handed a task to a thread and ended its turn
- **WHEN** a downloaded update waits for an idle console
- **THEN** the console does not restart until the thread is done and its main session has heard it

### Requirement: CON-135 Compact and carry keep the threads
An open chat nobody watches SHALL close `IdleClose` (30 minutes) after the later of its last turn and its last look, so a
thread's big context gets its idle compact (CON-100). A `/compact` the console or the owner sends to a main session with
threads SHALL tell Claude to keep every thread in its summary (title, state, the start of its result). A main session
carried to a new session (CON-101) SHALL list its threads in the carried text and keep them: they become the new session's.

#### Scenario: A thread is compacted
- **GIVEN** a thread of 60k tokens that finished its task 25 minutes ago, unwatched
- **THEN** the console compacts it, and it is still open

#### Scenario: The summary keeps the threads
- **GIVEN** a main session with the thread `Fix login`, done
- **WHEN** it is compacted
- **THEN** the `/compact` it gets names `"Fix login" (done)` and says to keep the threads

#### Scenario: Carried with its threads
- **GIVEN** that main session
- **WHEN** it is carried to another account as text
- **THEN** the text lists its threads, and the new session's threads are `Fix login`
