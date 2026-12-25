## ADDED Requirements

### Requirement: CON-348 A usage limit holds only its own model
A usage limit SHALL belong to the model (and so its engine) and the account that hit it. Only a chat on that model SHALL
show it as limited and hold the owner's messages (CON-277). On another model the chat SHALL send at once and keep the
limit; back on the limited model before its reset, messages SHALL wait again. Moving the chat to another account SHALL
clear the limit, as before.

#### Scenario: Back on the limited model
- **GIVEN** a chat on Opus whose account hit its limit until 14:30
- **WHEN** the owner moves it to Sonnet, sends a message, then moves it back to Opus and sends another before 14:30
- **THEN** the first message goes at once and the second waits for 14:30

### Requirement: CON-349 Another model sends the held messages at once
When the owner picks a model that is not limited while messages are held for a limit, the held messages SHALL go at once,
in order, on the new model.

#### Scenario: Switch to another model
- **GIVEN** a chat whose model hit its limit until 14:30 and one held message
- **WHEN** the owner picks another model
- **THEN** the held message goes now, on that model, and the chat is no longer shown as limited

### Requirement: CON-350 A Codex thread goes on after its reset
The automatic resume (CON-225 to CON-228) SHALL read a Codex account's quota for a thread or main session paused on a
Codex account, as it reads a Claude account's usage, so a paused Codex thread or main session goes on by itself once its
account has room.

#### Scenario: Codex quota resets
- **GIVEN** a Codex thread paused by its account's quota until 14:30
- **WHEN** 14:30 comes and the account's quota has room
- **THEN** the thread goes on in its own session, once

### Requirement: CON-351 Free models never wait for a limit
Setting `free_models` SHALL list the models that never wait for a usage limit: an exact name, or a pattern where `*`
matches any text. Its default SHALL be `["*instant*"]` (the GPT Instant family). A chat on a free model SHALL never be
shown as limited and SHALL send every message at once. The models list SHALL show the setting.

#### Scenario: A free model at the limit
- **GIVEN** `free_models` lists a model and a chat on it hit a limit
- **WHEN** the owner sends a message
- **THEN** it goes at once, never held
