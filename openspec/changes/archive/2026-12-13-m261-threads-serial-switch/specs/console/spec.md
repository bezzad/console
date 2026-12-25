## ADDED Requirements

### Requirement: CON-232 Threads run at the same time or one by one
Threads SHALL always be possible: the main session is always told the thread rule, and its `[[console:thread]]` and
`[[console:control]]` lines always work. The switch `threads` only sets how many threads work at once: on, up to
`thread_max`; off, exactly one, the others queued in the order of CON-143. The resume (CON-228) uses the same places.
A saved `threads: false` keeps its value and means one by one.

#### Scenario: Off still makes threads
- **GIVEN** `threads` is off
- **THEN** the main session's system prompt has the thread rule and a handed task starts a thread

#### Scenario: One by one
- **GIVEN** `threads` is off and `thread_max` is 3
- **WHEN** the main session hands `A` and `B`
- **THEN** `A` works and `B` stays queued until `A` ends, then `B` starts

#### Scenario: Together
- **GIVEN** `threads` is on and `thread_max` is 3
- **WHEN** the main session hands `A` and `B`
- **THEN** both work at once

## MODIFIED Requirements

### Requirement: CON-122 The main session hands tasks to threads
A Claude chat of a project that is not a thread SHALL be told it is the orchestrator (a general chat never is, CON-181): it talks, and hands each
real task to a thread by a line `[[console:thread]] {"title": "...", "task": "..."}`. The console SHALL take the line
out and start a new session in the chat's folder, on its account and the thread defaults, the task its first message.
A task with the title of a thread of the same chat SHALL go to that thread.

#### Scenario: A new thread
- **GIVEN** an open chat in project `work`
- **WHEN** its answer has `[[console:thread]] {"title": "Fix login", "task": "fix the login page"}`
- **THEN** the reply is shown without the line, and a new session starts in the same folder with the task
- **AND** the thread is listed under the chat with the title `Fix login`

#### Scenario: The same thread
- **GIVEN** the chat has the thread `Fix login`
- **WHEN** a later answer hands a task titled `Fix login`
- **THEN** the task goes to that thread and no new session starts

#### Scenario: Off
- **GIVEN** `threads` is off
- **THEN** the system prompt still has the orchestrator rule, the marker starts a thread, and threads run one by one (CON-232)

#### Scenario: A general chat
- **GIVEN** a general chat of the Chat tab
- **THEN** its system prompt has no orchestrator rule and the marker starts nothing
