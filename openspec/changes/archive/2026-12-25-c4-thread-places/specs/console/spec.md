## ADDED Requirements

### Requirement: CON-485 A wait the console cannot see
A thread that waits for something no pull request, run or background task of its own shows SHALL be woken every
`thread_wait_check` seconds (0: never) with one short message that asks it to look once. Such a look SHALL need a place
like any wake-up (CON-479) and SHALL NOT start the wait again: after `thread_wait_max` the main session hears it once and
the looks end.

#### Scenario: A site build
- **GIVEN** a thread whose turn ended with `[[console:waiting]] the site build` and whose runs all passed
- **WHEN** `thread_wait_check` seconds passed
- **THEN** it is asked once to look, and when it still waits, again after the same time, with no new report to the main session

#### Scenario: Never for ever
- **WHEN** it still waits after `thread_wait_max` seconds
- **THEN** the main session hears it once and the thread is not woken for a look any more

### Requirement: CON-486 A woken thread that waits for a place is ready
A thread that was woken and waits for a place SHALL show as ready, on its card and in the queue the main session gets,
apart from the running ones, those that wait for work outside (with for what) and the queued ones.

#### Scenario: Four states
- **GIVEN** B runs on the only place, A was woken by its CI and C is new
- **THEN** the queue says running B, ready A and queued C

#### Scenario: Its files
- **GIVEN** a ready thread that changes `web/` and a more urgent new task on `web/a.css`
- **THEN** the new task waits for it, for at most `thread_wait_max` seconds (CON-408)

## MODIFIED Requirements

### Requirement: CON-404 One resource manager for every project
The console SHALL read each account's room from the numbers it keeps, never with a network call under its lock: the
lower of the 5-hour and 7-day room. Old (`quota_fresh`), stale or failed numbers SHALL be unknown, never room. Each
account SHALL be in a band (full, low, mid, high, unknown) with `quota_hysteresis`. The account SHALL be chosen when
the task starts, under the queue's lock, for all projects; only work occupying a place SHALL count against its account (CON-479).

#### Scenario: Two tasks, one place
- **GIVEN** one account in the mid band and two queued tasks from two projects
- **WHEN** the queue moves
- **THEN** exactly one task starts on it and the other waits

#### Scenario: Old numbers
- **GIVEN** an account with no known exhaustion whose numbers are older than `quota_fresh`
- **THEN** it is unknown: at most `quota_unknown_slots` tasks run on it and it never counts as having room

### Requirement: CON-479 A thread that waits for work outside
A turn that ends with `[[console:waiting]] <for what>`, with running checks or runs of the task's own pull request, or with a live background task SHALL put the thread in the state "Waiting", shown with its reason and never as done. It SHALL NOT satisfy `after`, SHALL free both global and account places at once, and SHALL survive a restart. Every control SHALL work on it. After `thread_wait_max` seconds the main session SHALL hear once that it still waits.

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

#### Scenario: Another task uses the same account
- **GIVEN** A runs on the only mid-band account and B is queued
- **WHEN** only CI, a merge, a server build or a release remains
- **THEN** the worker instructions tell A to end its turn with the waiting line without a long watch, sleep or polling loop
- **AND** B starts on that account as soon as A waits

#### Scenario: A notice needs a place
- **WHEN** a PR notice wakes A while B holds the last global or account place
- **THEN** A queues as a resume (CON-406) with its notices saved across restarts
- **AND** when room returns A continues once in its session before new work of equal effective priority
- **AND** a full account follows the usual quota and pin rules
