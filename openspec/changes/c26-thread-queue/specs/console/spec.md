## ADDED Requirements

### Requirement: CON-563 The maximum of parallel threads is in Settings
Settings › Models SHALL show `thread_max` as a number field beside the other settings of child threads, with the console's bounds.
The default SHALL stay 3. A value that is no whole number inside the bounds SHALL be refused. A new value SHALL count at once: a
higher one SHALL start waiting threads that fit, a lower one SHALL only hold back new starts and never stop a running thread. It
SHALL never give more places than the accounts' room (CON-405).

#### Scenario: Raise and lower
- **GIVEN** `thread_max` is 1, `A` works and `B` is queued
- **WHEN** the owner sets 2, and later 1 again
- **THEN** `B` starts by itself after the first change, and both go on after the second one

#### Scenario: Out of bounds
- **WHEN** 0, 21 or 2.5 is sent
- **THEN** it is refused and the saved maximum stays

### Requirement: CON-564 The threads list shows the places
The threads list SHALL show on top how many threads work now in all projects, the places now (CON-405), the maximum, why there are
fewer places than the maximum, and the next known reset. The scheduler's own numbers SHALL be the only source: `GET /api/threads`
SHALL return them as `capacity`, and the queue in the reports to the main session (CON-147) SHALL say the same ones.

#### Scenario: Fewer places than the maximum
- **GIVEN** `thread_max` is 4, the accounts give 2 places and `A` works
- **THEN** the list says 1 running, 2 places now, maximum 4, and that the accounts' room is the reason

### Requirement: CON-565 A waiting thread says why
Each queued, ready or blocked thread SHALL say on its card, without opening anything, the reason of the scheduler's last look: places,
room, account, model, files, prerequisites, another try at a set time, or its own chat that answers now. It SHALL name the threads
that hold it back, and each account with its own reason. A reason the owner can change SHALL have its button. The text for the
main session SHALL come from the same record.

#### Scenario: The same files
- **GIVEN** `A` touches `web/` and works
- **WHEN** `B` with `touches: ["web/a.css"]` is queued
- **THEN** the card of `B` says it changes the same files as `A`

#### Scenario: A signed-out account while every place is taken
- **GIVEN** `thread_max` is 1, `A` works, and `B` is pinned to an account that was deleted
- **THEN** `B` says that this account is gone, not that it waits for a place

### Requirement: CON-566 The queue is live
A change of the places, of the maximum or of a thread's reason SHALL reach every open main chat with threads without a reload.

#### Scenario: A new maximum
- **GIVEN** an open main chat with threads
- **WHEN** the maximum is changed on another device
- **THEN** its threads list shows the new numbers

### Requirement: CON-567 The states are told apart
Queued, blocked, waiting for CI, failed and running SHALL each have their own word and icon in the threads list, never only a color.
"Waiting for CI" SHALL be only for a thread that waits for the checks or the runs of its own pull request; one that waits for its own
background task SHALL say so, and any other wait for work outside stays "Waiting" (CON-479).

#### Scenario: Two waits
- **GIVEN** `A` waits for the checks of its pull request and `B` for its background task
- **THEN** `A` says "Waiting for CI" and `B` "Waiting for its background task"

### Requirement: CON-568 Only a thread at work counts as running
A thread that waits for an answer, a reset, work outside or a look holds no place: it SHALL NOT count as running and SHALL be counted
apart. A thread that waits for a permission, and a running request of the AI Gateway, hold a place and SHALL count.

#### Scenario: A question
- **GIVEN** `A` works and `B` waits for the owner's answer
- **THEN** 1 is running, and 1 waiting thread holds no place

### Requirement: CON-569 Only a known reset that helps
A waiting thread SHALL show a reset only when it is known and is one of an account this thread could use, never a guess. With more
than one reason it SHALL show the one that stays when the others are gone: the account or model first, then room, files and place.

#### Scenario: Another account's reset
- **GIVEN** `B` is pinned to `a1`, where `A` works, and `b1` is full until 14:30
- **THEN** `B` says that `A` takes the place on `a1`, and shows no reset

#### Scenario: Pinned to a full account
- **GIVEN** `B` is pinned to `b1`, which is full until 14:30
- **THEN** `B` says that `b1` reached its limit and that its reset is at 14:30
