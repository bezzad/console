## ADDED Requirements

### Requirement: CON-143 The parent's task queue
Each task the main session hands (`[[console:thread]]` with `priority` and `after`) SHALL be kept in the sealed
store as a task of its thread with a priority (`high`, `normal`, `low`). A thread SHALL run one task at a time. The
console SHALL start eligible tasks by priority, then age, while fewer than `thread_max` threads work (one waiting for
the owner's answer or a usage limit holds no place), at every change, never only when a page is open.

#### Scenario: Urgent first, one place
- **GIVEN** `thread_max` is 1
- **WHEN** the main session hands `A` (normal) and then `C` (high) in one answer
- **THEN** `C` starts and `A` stays queued until `C` ends

#### Scenario: Two in parallel
- **GIVEN** `thread_max` is 2
- **WHEN** the main session hands `A` and `C`
- **THEN** both threads work at once

### Requirement: CON-144 A task waits for its prerequisites
A task with `after` SHALL stay blocked until the latest task of each named thread is done, whatever its priority. A
failed, stopped or cancelled prerequisite SHALL keep it blocked. A hand that makes a cycle, or names an unknown
thread, SHALL be refused and the main session told why.

#### Scenario: B after A
- **GIVEN** `B` was handed with `after: ["A"]` and a high priority
- **WHEN** `A` still works
- **THEN** `B` is blocked, and it starts only after `A` is done

#### Scenario: A cycle
- **WHEN** a hand would make `A` wait for `B` and `B` wait for `A`
- **THEN** nothing new is queued and the main session gets a console message about the cycle

### Requirement: CON-145 The parent controls its threads
The main session SHALL control a thread with `[[console:control]] {"title", "action"}`: `stop` interrupts its task,
`continue` queues a stopped or failed task again on the same thread, `cancel` ends a task for good, `close` ends the
chat process but keeps the thread, `priority` changes a waiting task's priority. `POST /api/threads/control` (CSRF)
SHALL do the same for the owner; each action is audited and its real result told. There is no pause.

#### Scenario: Stop and continue
- **GIVEN** `A` works
- **WHEN** the main session writes `[[console:control]] {"title": "A", "action": "stop"}`
- **THEN** the turn is interrupted, `A` is stopped, and the main session is told
- **AND** after `continue` the same thread's session goes on and `A` works again

#### Scenario: Cancel and close
- **WHEN** the main session cancels `A`, then closes the thread `C`
- **THEN** `A` is cancelled and its history stays, `C`'s chat process ends, and a later task for `C` reopens it

#### Scenario: Priority does not preempt
- **WHEN** the owner raises a queued task's priority while another thread works and no place is free
- **THEN** the working thread goes on and the raised task is next

### Requirement: CON-146 The queue survives a restart
At start the console SHALL keep every task; a task that was running and has no live chat SHALL become stopped and
SHALL NOT run again by itself; queued tasks SHALL be scheduled again. A task SHALL start only through one locked
change from queued to running, so a reconnect or a repeated marker never starts it twice.

#### Scenario: Restart while running
- **GIVEN** `A` works and `B` is queued
- **WHEN** the console restarts
- **THEN** `A` is stopped, not run again, and `B` starts when a place is free

### Requirement: CON-147 The parent sees its queue
Every console message to the main session about its threads SHALL end with its queue: the running tasks, the next
ones, and the blocked ones with their reason. `GET /api/threads` SHALL return each thread's tasks (id, task, priority,
after, state) and `thread_max`. The orchestrator's rule SHALL list the hand and control markers.

#### Scenario: A result with the queue
- **WHEN** `A` is done while `B` waits for it
- **THEN** the main session's message says `A` is done, then lists `B` as next
