## ADDED Requirements

### Requirement: CON-224 The threads follow their main chat's account switch
After a confirmed switch (CON-95) of a session's account, each of its threads SHALL follow, one at a time,
`thread_follow_gap` seconds apart: an idle thread at once, a working or asking thread after its turn. A thread SHALL keep
its permission mode (CON-204) and model, and one picked by hand SHALL keep its account. Each move SHALL update the
badge, show one info toast and write one audit event. The moves SHALL stop at a full new account.

#### Scenario: Idle and working threads
- **GIVEN** a main chat on `pc` with an idle thread and a working thread
- **WHEN** the owner switches the main chat to `tok`
- **THEN** the idle thread moves to `tok` at once and the working thread after its turn, each with one toast

#### Scenario: A thread picked by hand
- **GIVEN** a thread the owner switched to `tok2` by hand
- **WHEN** the main chat is switched to `tok`
- **THEN** the thread stays on `tok2`

#### Scenario: The new account is full
- **WHEN** the new account is at its usage limit
- **THEN** no thread moves
