## MODIFIED Requirements

### Requirement: CON-150 The parent's threads grouped by state in the threads panel
The threads panel of a main session SHALL show its threads as the approved prototype: a group per state (Running,
Waiting on you, Queued, Blocked, Stopped, Resolved, Cancelled) with its count and a fold, and one card per thread: its
state's icon, title, model, done steps in percent, time and a meter. Each card SHALL offer the controls that fit its
current task (CON-145); a tap on the card opens the thread.

#### Scenario: Controls
- **WHEN** the owner taps Stop on a running thread, or the priority step or Cancel on a waiting one
- **THEN** the console gets that control for the thread (`POST /api/threads/control`) and the card moves to its new group

#### Scenario: Groups
- **GIVEN** a main session with a done thread, a running thread, a queued one and one blocked by the running one
- **WHEN** the owner opens the threads panel
- **THEN** the groups are Running, Queued, Blocked, Resolved in that order, and the blocked card names its prerequisite

## ADDED Requirements

### Requirement: CON-161 Each thread's own checklist
The console SHALL keep each thread's steps from its own to-do list (Claude's TodoWrite, Codex's todo_list), cleared
for a new task, and show them under its card and on top of its own chat with "N of M steps" and the percent: done
struck through, running turning, pending dotted, then Show more. A turn that ends with open steps SHALL NOT end the
task: the thread is told to go on, at most twice per task, then it waits like a question.

#### Scenario: Live steps
- **GIVEN** a thread's chat with 1 of 3 steps done
- **WHEN** its Claude writes a new to-do list with 2 of 4 done
- **THEN** the card on top of the chat shows "2 of 4 steps · 50%" and the running step

#### Scenario: Not done while steps are open
- **GIVEN** a running thread whose checklist has 2 open steps
- **WHEN** its turn ends without a question
- **THEN** its task stays running and the thread is told to go on with the open steps
