## ADDED Requirements

### Requirement: CON-32 One session, one account
Each chat SHALL run on its own Claude account, shown beside its state as a button that lists the accounts. Picking
another SHALL switch only that session: it resumes on the new account (CON-27), after the current answer when one
runs. ⚙︎ Settings' default account SHALL be used only by new sessions. A session SHALL reopen on the account it last
ran on.

#### Scenario: Only this session
- **GIVEN** two open chats on the account `pc`
- **WHEN** the page switches the first one to `work`
- **THEN** the first resumes its session with `work`'s token and the second still runs on `pc`

#### Scenario: Default account
- **GIVEN** an open chat on `pc`
- **WHEN** ⚙︎ Settings makes `work` the default account
- **THEN** the open chat stays on `pc`, and a new session starts on `work`

#### Scenario: Reopen
- **GIVEN** a session switched to `work` and closed
- **WHEN** the page reopens it
- **THEN** it runs on `work`

### Requirement: CON-33 One memory for every account and engine
The console SHALL keep a memory of rules, each for all projects or one project, in the sealed store (CON-04), at
most `memory_chars` characters together. Every Claude SHALL get its project's memory in its system prompt, and every
Codex chat before its first turn and after a change, on any account, model or engine; a change SHALL reach an open
chat at its next message. ⚙︎ Settings → Memory and `dalan console memory` SHALL show and change it, audited (CON-07).

#### Scenario: Claude gets it
- **GIVEN** the memory "never push to main" for all projects
- **WHEN** a chat starts its Claude on any account
- **THEN** its system prompt has "never push to main"

#### Scenario: After an account switch
- **GIVEN** a chat with the memory in its prompt
- **WHEN** the page switches it to another account
- **THEN** the new Claude's system prompt has the same memory

#### Scenario: Codex gets it
- **WHEN** a chat sends its first message to Codex
- **THEN** the prompt Codex gets starts with the memory

#### Scenario: One project
- **GIVEN** a rule for the project `work`
- **WHEN** a chat of another project starts
- **THEN** its prompt does not have that rule

#### Scenario: Too long
- **WHEN** a rule would make the memory longer than `memory_chars`
- **THEN** it is refused and the memory stays as it was

### Requirement: CON-34 Remember only with the owner's yes
The console SHALL tell every engine to end a reply with `[[console:remember]] <text>` when the owner asks it to
remember something. The console SHALL NOT save it by itself: the page SHALL show it as a card (save for this project,
save for all, no), and only the owner's answer SHALL save it, so text an engine read in a file or a web page cannot
plant a rule. The marker SHALL NOT be shown in the reply.

#### Scenario: Owner says yes
- **WHEN** Claude's reply ends with `[[console:remember]] Always answer in Persian`
- **THEN** the page gets a remember card, the memory is unchanged, and after the owner saves it the memory has the rule

#### Scenario: Owner says no
- **WHEN** the owner answers no
- **THEN** the memory is unchanged

### Requirement: CON-35 Restart from the page
⚙︎ Settings SHALL show the console's version and data folder, and a Restart button. Restart SHALL read everything
again from the store (settings, accounts) and SHALL tell the page; when the agent's launcher runs the console (the
service, `dalan start`), the process SHALL also exit so the launcher starts it again. `dalan console accounts add`
and `list` SHALL print the data folder, so a store of another user or folder is easy to see.

#### Scenario: An account added from the command line
- **GIVEN** a running console
- **WHEN** `dalan console accounts add work` runs on the same folder
- **THEN** the next `/api/state` lists `work`

#### Scenario: Restart by hand
- **GIVEN** a console run with `dalan console serve`
- **WHEN** the page posts Restart
- **THEN** it answers with `restarting: false` and the state read again, and the console keeps running
