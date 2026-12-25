## ADDED Requirements

### Requirement: CON-323 The main session's thread rules are built in
The main session's built-in system prompt (Claude and Codex) SHALL hold the thread rules: only a thread still at work
takes a new task, an ended one never; `continue` only for a stopped or failed task; `cancel` clears a failed or stopped
task; `[[console:remember]]` is never for the console's rules. The rules SHALL be general and part of the console.

#### Scenario: A new console with no memory
- **GIVEN** a main session with threads on and an empty console memory
- **WHEN** the console starts it
- **THEN** its system prompt holds: only a thread at work takes a new task; an ended thread never does and the task gets
  a new title; continue only for a stopped or failed task; cancel clears a failed task; stopped threads that never start
  are cancelled and closed; `[[console:remember]]` is not for the console's rules

### Requirement: CON-324 An ended thread takes no new task
A task (`[[console:thread]]`) whose title names a thread of the main session with no running or queued task SHALL go
to a new thread titled with the next free `Title (N)` (N from 2), and the main session SHALL be told the new title. Tasks
of one answer with that title share the new thread. A thread with a running or queued task (also with a question, a
permission or a limit) takes it as before. `continue` on a thread that runs a task SHALL do nothing and say why.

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

## MODIFIED Requirements

### Requirement: CON-305 Threads by topic, not by message
The main session's built-in prompt SHALL tell it to make threads by topic and the code a task changes, never by
message: a message with several tasks SHALL be split by topic; tasks on one topic and code SHALL go to one thread; a
new task on the topic of a thread still at work SHALL go to it by its exact title (never to an ended one, CON-323); a
different topic SHALL get a new thread. The rule SHALL be part of the console, not only of the owner's memory.

#### Scenario: One message, two topics
- **GIVEN** a main session with threads on
- **WHEN** the console starts it
- **THEN** its system prompt holds the rule: threads by topic, not by message; split a message by topic; reuse the
  thread of the same topic by its exact title while it works; a different topic gets a new thread

### Requirement: CON-145 The parent controls its threads
The main session SHALL control a thread with `[[console:control]] {"title", "action"}`: `stop` interrupts its task,
`continue` queues a stopped or failed task again on the same thread, `cancel` ends a task for good, `close` ends the
chat process but keeps the thread and its history (it takes no new task, CON-324), `priority` changes a waiting task's
priority. `POST /api/threads/control` (CSRF) SHALL do the same for the owner; each action is audited and its real result
told. There is no pause.

#### Scenario: Stop and continue
- **GIVEN** `A` works
- **WHEN** the main session writes `[[console:control]] {"title": "A", "action": "stop"}`
- **THEN** the turn is interrupted, `A` is stopped, and the main session is told
- **AND** after `continue` the same thread's session goes on and `A` works again

#### Scenario: Cancel and close
- **WHEN** the main session cancels `A`, then closes the thread `C`
- **THEN** `A` is cancelled and its history stays, `C`'s chat process ends, and a later task titled `C` goes to a new
  thread (CON-324)

#### Scenario: Priority does not preempt
- **WHEN** the owner raises a queued task's priority while another thread works and no place is free
- **THEN** the working thread goes on and the raised task is next

### Requirement: CON-204 A thread always runs on the thread permissions
A thread's session SHALL run with the thread permissions (`thread_mode`, Settings › Chat › Threads) each time it starts:
when it is made, and each time it opens again (a new task, a continue, after a usage limit or a restart, or from the
page). The page's or the main session's permissions SHALL NOT apply to a thread.

#### Scenario: Reopened by a new task
- **GIVEN** thread permissions are Full access and a thread whose chat was closed mid-task, so its task stopped
- **WHEN** the main session continues it (or a task already queued on it starts)
- **THEN** its session resumes with `--permission-mode bypassPermissions`
