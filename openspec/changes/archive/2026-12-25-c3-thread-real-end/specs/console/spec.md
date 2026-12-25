## ADDED Requirements

### Requirement: CON-478 A task is done only on its real end
A thread's task SHALL be done only when its last reply holds `[[console:done]]` on a line of its own and nothing known of it is open: no open checklist step, no open pull request the task made, no failed or running check of it or run of its merge commit (CON-481), no background task of its session. A pull request closed on purpose, one of an older task or a link only mentioned SHALL NOT block it. Each thread SHALL be told this in its task, and the line SHALL not show in the chat.

#### Scenario: The real case
- **GIVEN** `A` works and `B` waits for `A`
- **WHEN** `A` ends a turn that says done while its pull request is open and its checks run
- **THEN** `A` is not done and `B` does not start
- **AND** after the merge, a release run that fails and then passes, and `A` says done, `B` starts

#### Scenario: A study
- **WHEN** a thread with no pull request answers and says done
- **THEN** its task is done at once

#### Scenario: Closed on purpose
- **WHEN** a thread closes its pull request without a merge and says done
- **THEN** its task is done

#### Scenario: gh cannot answer
- **WHEN** a thread with a pull request says done and `gh` is missing or fails
- **THEN** the thread waits; it is never done on an unknown state

### Requirement: CON-479 A thread that waits for work outside
A turn that ends with `[[console:waiting]] <for what>`, with running checks or runs of the task's own pull request, or with a live background task SHALL put the thread in the state "Waiting", shown with its reason and never as done. It SHALL NOT satisfy `after`, SHALL hold no place, and SHALL survive a restart. Every control SHALL work on it. After `thread_wait_max` seconds the main session SHALL hear once that it still waits.

#### Scenario: Waiting for CI
- **WHEN** a thread's turn ends with `[[console:waiting]] the CI of PR 7`
- **THEN** its card, the threads panel, its header, the queue and the report to the main session say "Waiting" with those words, its place is free, and a task after it does not start

#### Scenario: A restart
- **GIVEN** a thread that waits for its pull request
- **WHEN** the console restarts and the checks then pass
- **THEN** the thread is still waiting, is told, and goes on in the same session

#### Scenario: Too long
- **WHEN** nothing changed for `thread_wait_max` seconds
- **THEN** the main session hears once that the thread still waits and for what, and its paths are free for other tasks

### Requirement: CON-480 An unclear end is asked once
A turn that ends with neither line, or says done while something is still open that nothing will end by itself, SHALL NOT end the task: the console SHALL ask the thread once, in one short message, for its real state (never with `route_nudges` 0). If it is still unclear the thread SHALL be "Needs a look", and the main session SHALL hear why, once. It SHALL hold no place, satisfy no `after`, and go on by `continue` or a message.

#### Scenario: A worker that never says done
- **WHEN** a thread ends its turn with no line, is asked, and ends again with no line
- **THEN** its state is "Needs a look", it was asked once, and nothing more is sent to it

#### Scenario: Done with an open pull request
- **WHEN** a thread says done while its pull request has only green checks and is not merged
- **THEN** it is asked once, with the number of the pull request

### Requirement: CON-481 A thread's own pull request is followed to the end
The console SHALL keep watching a pull request its thread's running task made after its merge: the GitHub Actions runs of the merge commit, read with `gh` every `pr_watch_interval` seconds, whatever their names, without scheduled ones; the newest run of each workflow counts. The waiting thread SHALL be woken once for each change: checks passed or failed, merged, closed, a run failed, every run passed. A failed run SHALL also be reported to the main session as a problem.

#### Scenario: The release fails after the merge
- **GIVEN** a merged pull request of a waiting thread
- **WHEN** a run of its merge commit fails
- **THEN** the thread is told the run's name and link, the main session hears of the problem, and the thread is not done

#### Scenario: A later attempt passes
- **WHEN** that run is started again and passes
- **THEN** the thread is told that every run passed, and may say done

### Requirement: CON-482 One report per real change
The main session SHALL hear once that a thread waits for the same thing, and once that it is done. A pull request notice that comes after its thread's task was done, cancelled, or stopped by hand SHALL NOT start a turn or a report. A notice that comes while the thread works SHALL wait until its turn is judged.

#### Scenario: An old notice
- **GIVEN** a done thread that mentioned pull request 7 in its task
- **WHEN** the checks of pull request 7 change
- **THEN** the thread stays done, gets no message, and the main session hears nothing

## MODIFIED Requirements

### Requirement: CON-123 Thread cards and the main session told
The main chat SHALL show its threads as reference cards under the messages that name them (CON-148): its state icon,
title and state, updated live. A tap SHALL open the thread as a chat; inside a thread a "Main session" button SHALL go
back to the main chat. When a thread's task ends a turn, the main session SHALL be told in a console message (CON-94) that the
thread is done (CON-478), waits (CON-479) or has a question, with its last reply in short and the queue (CON-147).

#### Scenario: Done
- **GIVEN** a thread started by the chat
- **WHEN** the thread's turn ends and says it is done
- **THEN** its cards say done, and the chat gets a console message with the thread's title and its last reply

#### Scenario: Back
- **WHEN** the owner taps the card and then "Main session"
- **THEN** the thread opens as a chat, then the main chat opens again

### Requirement: CON-143 The parent's task queue
Each task the main session hands (`[[console:thread]]` with `priority` and `after`) SHALL be kept in the sealed
store as a task of its thread with a priority (`high`, `normal`, `low`). A thread SHALL run one task at a time. The
console SHALL start eligible tasks in the order of CON-406 while fewer threads work than the places of CON-405 (one
waiting for the owner's answer, a usage limit or work outside (CON-479) holds no place), at every change, never only when a page is open.

#### Scenario: Urgent first, one place
- **GIVEN** `thread_max` is 1
- **WHEN** the main session hands `A` (normal) and then `C` (high) in one answer
- **THEN** `C` starts and `A` stays queued until `C` ends

#### Scenario: Two in parallel
- **GIVEN** `thread_max` is 2 and the accounts have room for two
- **WHEN** the main session hands `A` and `C`
- **THEN** both threads work at once

### Requirement: CON-146 The queue survives a restart
At start the console SHALL keep every task; a task that was running and has no live chat SHALL become stopped and
SHALL NOT run again by itself, but one that waits for work outside (CON-479) SHALL keep waiting; queued tasks SHALL be scheduled again. A task SHALL start only through one locked
change from queued to running, so a reconnect or a repeated marker never starts it twice.

#### Scenario: Restart while running
- **GIVEN** `A` works and `B` is queued
- **WHEN** the console restarts
- **THEN** `A` is stopped, not run again, and `B` starts when a place is free

### Requirement: CON-161 Each thread's own checklist
The console SHALL keep each thread's steps from its own to-do list (Claude's TodoWrite, Codex's todo_list), cleared
for a new task, and show them under its card and on top of its own chat with "N of M steps" and the percent: done
struck through, running turning, pending an empty circle (CON-287), then Show more. A turn that ends with open steps
SHALL NOT end the task: the thread is told to go on, at most twice per task, then it waits like a question. A turn that waits for work outside (CON-479) keeps its open steps.

#### Scenario: Live steps
- **GIVEN** a thread's chat with 1 of 3 steps done
- **WHEN** its Claude writes a new to-do list with 2 of 4 done
- **THEN** the card on top of the chat shows "2 of 4 steps · 50%" and the running step

#### Scenario: Not done while steps are open
- **GIVEN** a running thread whose checklist has 2 open steps
- **WHEN** its turn ends without a question
- **THEN** its task stays running and the thread is told to go on with the open steps

### Requirement: CON-323 The main session's thread rules are built in
The main session's built-in system prompt (Claude and Codex) SHALL hold the thread rules: only a thread still at work
takes a new task, an ended one never; `continue` only for a stopped or failed task or one a limit paused; `cancel` clears a
failed or stopped task; never wait for a limit or a thread with a session timer; a waiting thread is not done and goes on by itself; `[[console:remember]]` is never for the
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

### Requirement: CON-408 No parallel edits of the same files
Two tasks in the same folder whose `touches` overlap (one path is a prefix of the other, `.` is all) SHALL never run at
the same time; a task with no `touches` SHALL not wait for this; the later one SHALL wait with the reason. A thread that waits for work outside (CON-479) SHALL keep its paths for at most `thread_wait_max` seconds. Each thread SHALL be told to work in its own git worktree and branch
from the fresh main branch, never to switch branches in the shared folder, and to rebase before it merges.

#### Scenario: Same file
- **GIVEN** `A` touches `src/app.cs` and works
- **WHEN** `B` with `touches: ["src/"]` is ready in the same folder
- **THEN** `B` waits until `A` ends

### Requirement: CON-446 A limit after the task was done pauses the thread
When a usage limit stops a later turn of a thread whose last task is done, whoever started the turn, the console SHALL keep
it as a new paused task of the thread with the messages the limit swallowed; the done task SHALL stay done. Resume, `continue`,
`setup` and new tasks SHALL treat it like any paused task. A thread that was closed, or whose last task was stopped, cancelled
or failed, SHALL NOT be paused this way.

#### Scenario: The PR watch wakes a done thread
- **GIVEN** the thread "Wall" is done, the owner then asked it for a pull request in its chat, and its account is full until 06:50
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
