## ADDED Requirements

### Requirement: CON-446 A limit after the task was done pauses the thread
When a usage limit stops a later turn of a thread whose last task is done, whoever started the turn, the console SHALL keep
it as a new paused task of the thread with the messages the limit swallowed; the done task SHALL stay done. Resume, `continue`,
`setup` and new tasks SHALL treat it like any paused task. A thread that was closed, or whose last task was stopped, cancelled
or failed, SHALL NOT be paused this way.

#### Scenario: The PR watch wakes a done thread
- **GIVEN** the thread "Wall" is done and waits for its pull request, and its account is full until 06:50
- **WHEN** the PR watch tells it twice before 06:50
- **THEN** its card shows the usage limit with 06:50, and the main session hears it once
- **AND** after the reset it goes on once in the same session, with both messages in its prompt

#### Scenario: A restart while it is paused
- **WHEN** the console restarts before the reset
- **THEN** the thread is still paused and goes on once after the reset

#### Scenario: Tasks that wait for it
- **GIVEN** a queued task after "Wall" and "Slow"
- **WHEN** "Wall" was done, then paused, and "Slow" is done
- **THEN** the queued task starts once, without waiting for the pause

#### Scenario: The owner's own message
- **WHEN** the owner writes in a done thread and that turn hits the limit
- **THEN** the thread is paused and answers after the reset

#### Scenario: A background task wakes the engine
- **WHEN** a background task of a done thread ends and the turn it starts hits the limit
- **THEN** the thread is paused, the main session hears it, and it goes on after the reset

#### Scenario: Not paused again
- **GIVEN** a thread the owner or the main session stopped, cancelled or closed
- **WHEN** a later turn in it hits the limit
- **THEN** nothing of it goes on by itself, and the main session is told so

## MODIFIED Requirements

### Requirement: CON-323 The main session's thread rules are built in
The main session's built-in system prompt (Claude and Codex) SHALL hold the thread rules: only a thread still at work
takes a new task, an ended one never; `continue` only for a stopped or failed task or one a limit paused; `cancel` clears a
failed or stopped task; never wait for a limit or a thread with a session timer; `[[console:remember]]` is never for the
console's rules. The rules SHALL be general and part of the console.

#### Scenario: A new console with no memory
- **GIVEN** a main session with threads on and an empty console memory
- **WHEN** the console starts it
- **THEN** its system prompt holds: only a thread at work takes a new task; an ended thread never does and the task gets
  a new title; continue only for a stopped or failed task or one a limit paused; cancel clears a failed task; stopped threads that never start
  are cancelled and closed; `[[console:remember]]` is not for the console's rules

#### Scenario: No session timers
- **WHEN** the console starts a main session with Claude or Codex
- **THEN** its rules say never to wait with a timer or reminder of its session (CronCreate, ScheduleWakeup): a chat nobody
  watches closes after 30 minutes and they are lost, and the console goes on by itself

### Requirement: CON-324 An ended thread takes no new task
A task (`[[console:thread]]`) whose title names a thread of the main session with no running or queued task SHALL go
to a new thread titled with the next free `Title (N)` (N from 2), and the main session SHALL be told the new title. Tasks
of one answer with that title share the new thread. A thread with a running or queued task (also with a question, a
permission or a limit) takes it as before. `continue` SHALL queue a paused task; on any other running task it
SHALL do nothing and say why.

#### Scenario: A task for a closed thread
- **GIVEN** the thread `C` was closed
- **WHEN** the main session hands a task titled `C`
- **THEN** a new thread `C (2)` with its own session gets it, `C` keeps its history untouched, and the main session is told
  the task went to `C (2)`

#### Scenario: A task for a thread at work
- **GIVEN** the thread `C (2)` runs a task
- **WHEN** the main session hands another task titled `C (2)`
- **THEN** it is queued on `C (2)` and no new thread is made

#### Scenario: Continue on a working thread
- **WHEN** the main session sends `continue` for a thread that runs a task
- **THEN** nothing changes and it is told continue is only for a stopped or failed task

#### Scenario: Continue on a paused thread
- **GIVEN** a thread a limit paused in a project with automatic resume off
- **WHEN** the main session sends `continue` after the reset
- **THEN** it goes on once in the same session

### Requirement: CON-327 The main session hears of a thread's limit, and the card switches it
When a thread's turn ends on a usage limit, the console SHALL at once tell its main session one line with the thread,
the account, the reset time and what really happens next, never the limit text, once per pause. The card of a limited,
stopped or failed thread SHALL have "Switch account and continue": a dialog of its engine's accounts; the pick SHALL move
only this thread, kept as its own pick, and queue its task to continue.

#### Scenario: The main session is told
- **GIVEN** a working thread "Wall" on the account `rs1`
- **WHEN** `rs1` hits its limit, resetting at 14:30
- **THEN** the main session gets one line that "Wall" hit the limit of `rs1`, with 14:30, and no limit text
- **AND** a resumed turn that hits the limit again sends no second line

#### Scenario: Switch account and continue
- **GIVEN** the thread "Wall" limited on `rs1`
- **WHEN** the owner presses "Switch account and continue" on its card and picks `rs2`
- **THEN** the thread goes on on `rs2`, the main chat stays on `rs1`, the default account does not change, and a toast says it

#### Scenario: What happens next
- **WHEN** the project's automatic resume is off and a thread hits its limit
- **THEN** the line says automatic resume is off and asks for `continue` after the reset or another account
- **AND** with it on and a known reset, the line says the thread goes on by itself after the reset
- **AND** with it on and no known reset, the line says it goes on when the account shows room
- **AND** when nothing is paused (CON-446), the line says nothing of it goes on by itself
