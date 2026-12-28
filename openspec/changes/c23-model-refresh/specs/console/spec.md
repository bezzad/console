## ADDED Requirements

### Requirement: CON-551 The models of each account come from its own program
The console SHALL read the models of every signed-in, not suspended account from the account's own program: Codex's `model/list` with
every page of it, and the `models` of Claude Code's `initialize` answer. It SHALL use the account's existing sign-in, send no message
to a model and keep no other part of the answer. Hidden models and unsafe names SHALL be left out. Each account's list SHALL be kept
on the PC apart from the others.

#### Scenario: Two pages of Codex
- **GIVEN** `model/list` gives gpt-a and a `nextCursor`, and then gpt-b
- **WHEN** the console reads the account
- **THEN** Codex's models have gpt-a and gpt-b, and Codex was asked for nothing but `initialize` and `model/list`

#### Scenario: A new Claude model
- **GIVEN** Claude Code lists `claude-nova-7` for the account
- **WHEN** the console reads the account
- **THEN** it is in the Claude models and on, and Claude got no user message

### Requirement: CON-552 The model lists are read once a day
The console SHALL read an account again when its last good read is `models_refresh_hours` old (24; 0 turns this off), also when that time
passed while the console was off, and an account never read soon after it is there. A failed read SHALL be tried again after
`models_refresh_retry` seconds. The times SHALL be kept over a restart. One run SHALL go at a time.

#### Scenario: A day was missed
- **GIVEN** the last good read was 30 hours ago
- **WHEN** the console starts
- **THEN** it reads the lists again by itself

#### Scenario: A restart on the same day
- **GIVEN** the lists were read an hour ago
- **WHEN** the console starts again
- **THEN** it reads nothing and still has the lists

### Requirement: CON-553 Refresh from server
⚙︎ Settings › Models SHALL have a "Refresh from server" button that reads every account now, whatever the daily time. While it runs the page SHALL
show how many accounts are done, and a second press SHALL start no second run. The page SHALL show the time of the last good read of
each engine and, for each account that failed, its name, the reason and what to do, in Persian and English.

#### Scenario: The owner presses it
- **GIVEN** the lists were read an hour ago
- **WHEN** the owner presses Refresh from server
- **THEN** the button is busy, the page shows the progress, then the new time and the new models

#### Scenario: One account fails
- **WHEN** one account is signed out
- **THEN** its line says that it is signed out and to sign in again, and the other accounts are up to date

### Requirement: CON-554 Only a complete, fresh answer removes a model
A model that came from a program SHALL leave the lists only after a complete and fresh answer of a signed-in account without it: at once
for Codex, whose own file says when OpenAI confirmed the list, and after `models_missing_reads` such answers in a row for Claude, whose
answer has no time. An answer that is signed out, failed, empty, too slow, old, without its last page, or (Claude) without all the full names
it had SHALL change nothing. Models added by hand, local models, switches, ratings and sessions SHALL stay.

#### Scenario: Retired
- **GIVEN** the kept lists have gpt-old and claude-old-1
- **WHEN** complete answers no longer have them
- **THEN** gpt-old is gone after one answer and claude-old-1 after two, and a model of the same name that was added by hand stays

#### Scenario: Not a good answer
- **WHEN** the next answer is signed out, an error, empty, late, older than `models_refresh_fresh`, or cut after its first page
- **THEN** the lists are as before, and the reason is shown

#### Scenario: An off model
- **GIVEN** the owner turned a model off
- **WHEN** the lists are read again
- **THEN** it is still off

### Requirement: CON-555 Pickers and routing follow the account
Every model picker, the effort gauge and the router SHALL use the lists that were read: the program's own name for a model with no better
one, only the effort levels the model lists, and only the models of the account that will run it. A model added by hand SHALL be offered
on every account of its engine. Before the first good read the console SHALL use the lists it always had.

#### Scenario: An account without the model
- **GIVEN** the account `big` lists `claude-nova-7` and the account `small` does not
- **WHEN** a chat is on `small`
- **THEN** its model menu has no `claude-nova-7`, and the router gives a task on that model only to `big`

#### Scenario: The model's own levels
- **GIVEN** Claude Code lists only low and high for `claude-nova-7`
- **WHEN** a chat is on that model
- **THEN** the gauge has two steps, and the router never gives a task another level on it

## MODIFIED Requirements

### Requirement: CON-290 The GPT models of the Codex accounts
Codex's models SHALL be "default", then the models of each signed-in Codex account, then the custom ones. An account's models
SHALL be the ones last read from it (CON-551) with those its own `models_cache.json` got later, and before the first read those of that
file (visibility `list`, in Codex's order, each once, only safe names). The custom models a new console starts with SHALL count only
until the first good read, unless the owner saved them. The chat's model menu SHALL have a group for every engine that is on (Claude,
then Codex), then the local models.

#### Scenario: Two Codex accounts
- **GIVEN** this PC's Codex lists gpt-6.2-sol and hides gpt-reserve, and the account gm lists gpt-6.2-sol and gpt-6-luna
- **WHEN** the page reads the state
- **THEN** Codex's models are default, gpt-6.2-sol and gpt-6-luna

#### Scenario: The menu of a Claude chat
- **GIVEN** Codex is installed and on
- **WHEN** the owner opens the model menu in a Claude chat
- **THEN** it shows the Claude group and the Codex group with "GPT-6.2-sol"

### Requirement: CON-352 A reasoning gauge beside the model
The composer SHALL show a round gauge beside the model. It SHALL open a labeled, stepped slider for Low, Medium, High,
Extra high and Max: the levels the model lists (CON-555), or for a model with no list all five for Claude and the first four for Codex.
The gauge SHALL show the chosen level, or the model's own level where none is set. A fixed model such as Instant SHALL have no slider.
The control SHALL work with keyboard and touch in either direction.

#### Scenario: Choose a level and reset it
- **WHEN** the owner opens the gauge in a Claude chat, picks Max and then Medium
- **THEN** the gauge moves to Max and back, and Escape returns focus to the gauge

#### Scenario: A GPT model
- **WHEN** the owner switches to Codex on a model with no list of its own
- **THEN** the scale ends at Extra high, and picking Instant hides the gauge
