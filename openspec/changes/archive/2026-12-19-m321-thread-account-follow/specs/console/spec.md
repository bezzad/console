## ADDED Requirements

### Requirement: CON-325 A thread follows its main chat's account only on the same engine
A new thread SHALL open on its main chat's account of the thread's engine only when the main chat runs the same
engine (Claude under Claude, Codex under Codex). Under a main chat of the other engine it SHALL open on its own engine's
default account and SHALL keep it when the main chat switches. A thread picked by hand SHALL keep its account. One account
MAY serve many threads.

#### Scenario: Same engine
- **GIVEN** a main chat on Claude with the account `work`, and `thread_engine` `claude`
- **WHEN** it hands a new task
- **THEN** the thread opens on `work`

#### Scenario: Other engine
- **GIVEN** a main chat on Codex with the Codex account `gm`, the default Claude account `pc`, and `thread_engine` `claude`
- **WHEN** it hands a new task
- **THEN** the thread opens on the Claude account `pc`, not on any account taken from `gm`

#### Scenario: Codex under Codex
- **GIVEN** a main chat on Codex with the Codex account `gm2`, and `thread_engine` `codex`
- **WHEN** it hands a new task
- **THEN** the thread runs Codex on `gm2`

### Requirement: CON-326 A switch of the main chat moves its stopped threads
When the main chat's account of its own engine changes, each same-engine thread not picked by hand SHALL move to the
new account and be queued once to continue, when a usage limit paused its task or a limit, a closed chat or a restart
stopped it. A task the owner or the main session stopped or cancelled, and a thread of the other engine, SHALL NOT change.
A Claude account whose usage reads full SHALL keep them as they are. Each moved thread SHALL write one audit event.

#### Scenario: A paused Claude thread
- **GIVEN** a Claude main chat on `rs1` and its Claude thread paused because `rs1` is full
- **WHEN** the owner switches the main chat to `rs2`
- **THEN** the thread goes on once, on `rs2`, with no wait for the resume scheduler

#### Scenario: A stopped thread
- **GIVEN** a thread whose task stopped when the console restarted
- **WHEN** the owner switches the main chat to `rs2`
- **THEN** the thread goes on once, on `rs2`

#### Scenario: Stopped by the owner
- **GIVEN** a thread the owner stopped from the threads list
- **WHEN** the owner switches the main chat to `rs2`
- **THEN** the thread is not sent anything and keeps its account

#### Scenario: A thread of the other engine
- **GIVEN** a Codex main chat and a Claude thread paused by its limit
- **WHEN** the owner switches the main chat's Codex account
- **THEN** the Claude thread does not change

### Requirement: CON-327 The main session hears of a thread's limit, and the card switches it
When a thread's turn ends on a usage limit, the console SHALL at once tell its main session one line with the thread,
the account and the reset time, never the limit text, once per pause. The card of a limited, stopped or failed thread
SHALL have "Switch account and continue": a dialog of its engine's accounts; the pick SHALL move only this thread, kept as
its own pick, leave the main chat's account and the default as they are, and queue its task to continue.

#### Scenario: The main session is told
- **GIVEN** a working thread "Wall" on the account `rs1`
- **WHEN** `rs1` hits its limit, resetting at 14:30
- **THEN** the main session gets one line that "Wall" hit the limit of `rs1`, with 14:30, and no limit text
- **AND** a resumed turn that hits the limit again sends no second line

#### Scenario: Switch account and continue
- **GIVEN** the thread "Wall" limited on `rs1`
- **WHEN** the owner presses "Switch account and continue" on its card and picks `rs2`
- **THEN** the thread goes on on `rs2`, the main chat stays on `rs1`, the default account does not change, and a toast says it

## MODIFIED Requirements

### Requirement: CON-139 A thread stopped by the limit says so
A thread whose turn ends on the usage limit SHALL be in the state `limited` with its reset time: its card says
"Usage limit · resets 14:30". Its main session SHALL NOT be sent the limit text as the thread's reply; it SHALL get only the
one line of CON-327. The thread list in a compact or a carry SHALL say it only stopped. A thread that ends on another error
SHALL tell its main session only a real reply it gave in that turn.

#### Scenario: Thread limit
- **GIVEN** a thread working on an account
- **WHEN** the account hits its limit
- **THEN** its card says "Usage limit · resets 14:30"
- **AND** the main session gets no message with the limit text, only the line of CON-327

### Requirement: CON-224 A thread takes its main chat's account when it starts
A switch of a main chat's account SHALL change no thread at once, wake or send nothing to a finished, cancelled, closed
or stopped thread, and show no toast for a thread; CON-326 is the one exception. Just before a thread starts or goes on, it
SHALL take its main chat's current account of the same engine (CON-325), with no compact or carried text. A thread picked
by hand SHALL keep its account. Each move SHALL write one audit event.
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
