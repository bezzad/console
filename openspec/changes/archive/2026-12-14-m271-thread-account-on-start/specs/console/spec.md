## MODIFIED Requirements

### Requirement: CON-224 The threads follow their main chat's account switch
A switch of a main chat's account SHALL change no thread at once and SHALL show no toast for a thread. Just before a thread
starts or goes on with a task, it SHALL take its main chat's current account, with no compact and no carried text first; when
they already match, nothing SHALL happen. A running thread SHALL NOT be cut: it takes the account at its next start. A finished,
stopped, cancelled or closed thread SHALL never be woken or sent anything by the switch. A thread picked by hand SHALL keep its
account. A thread a usage limit paused (CON-226) SHALL be looked at again on the main chat's new account, and SHALL take it when
it goes on. Each move SHALL write one audit event.

#### Scenario: Idle and working threads
- **GIVEN** a main chat on `pc` with a finished thread and a working thread
- **WHEN** the owner switches the main chat to `tok`
- **THEN** no thread is restarted or sent anything, the working thread ends its turn on `pc`, and no thread toast shows

#### Scenario: The next task
- **GIVEN** that switch
- **WHEN** the main session gives the finished thread a new task
- **THEN** the thread goes on on `tok`

#### Scenario: A thread picked by hand
- **GIVEN** a thread the owner switched to `tok2` by hand
- **WHEN** the main chat is switched to `tok` and the thread gets a new task
- **THEN** the thread stays on `tok2`

#### Scenario: A thread paused by the limit
- **GIVEN** a thread paused because `rs1` is full
- **WHEN** the main chat is switched to `rs2`, which has room
- **THEN** the thread goes on once, on `rs2`

#### Scenario: The new account is full
- **GIVEN** a thread paused because `rs1` is full
- **WHEN** the main chat is switched to `rs3`, which is full too
- **THEN** the thread stays paused and nothing is sent to it
