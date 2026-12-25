## ADDED Requirements

### Requirement: CON-150 The parent's task checklist in the threads panel
The threads panel of a main session SHALL show its tasks as one checklist card: done (struck through, a tick),
running (a turning ring), queued (a dotted circle), blocked (a lock, what it waits for), then the ended ones; by
priority, then age. Over five rows it SHALL fold. Each thread's current task SHALL offer the controls that fit
(CON-145); a tap on a row opens the thread.

#### Scenario: Controls
- **WHEN** the owner taps Stop on a running task, or the priority step or Cancel on a waiting one
- **THEN** the console gets that control for the thread (`POST /api/threads/control`) and the row shows the new state

#### Scenario: Three tasks
- **GIVEN** a main session with a done task, a running task and a task blocked by the running one
- **WHEN** the owner opens the threads panel
- **THEN** the checklist shows the three rows in that order with their marks, and the blocked one names its prerequisite

### Requirement: CON-151 The folded checklist above the message box
While a main session has tasks that are not done, the chat SHALL show above its message box one folded line of the
checklist (the running task, and "N more") and an "N threads" chip; a tap on either SHALL open the threads panel.

#### Scenario: Work in progress
- **GIVEN** a main session with two running tasks and one queued
- **THEN** above the message box the folded checklist and a "3 threads" chip show, and a tap opens the panel
