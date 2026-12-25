## MODIFIED Requirements

### Requirement: CON-32 One session, one account
Each chat SHALL run on its own Claude account, shown beside its state as a button that lists the accounts. Picking
another SHALL switch only that session: it resumes on the new account (CON-27), after the current answer when one
runs; the app's default account SHALL NOT change. The app's default account (the header's usage menu and ⚙︎ Settings)
SHALL be used by new sessions and SHALL switch every open session that is idle at that moment the same way; a session
that is answering SHALL keep its account. A session SHALL reopen on the account it last ran on.

#### Scenario: Only this session
- **GIVEN** two open chats on the account `pc`
- **WHEN** the page switches the first one to `work`
- **THEN** the first resumes its session with `work`'s token and the second still runs on `pc`
- **AND** the default account is still `pc`

#### Scenario: Default account
- **GIVEN** an idle open chat on `pc` and another chat on `pc` that is answering
- **WHEN** the owner makes `work` the default account
- **THEN** the idle chat moves to `work`, the answering one stays on `pc`, and a new session starts on `work`

#### Scenario: Reopen
- **GIVEN** a session switched to `work` and closed
- **WHEN** the page reopens it
- **THEN** it runs on `work`

### Requirement: CON-64 The default Codex account and one chat's account
⚙︎ Settings SHALL set the default Codex account, which new Codex chats use and every open chat that is idle at that
moment moves to from its next message; a chat that is answering SHALL keep its account. A chat on Codex SHALL show its
Codex account beside its state, as a button that lists the Codex accounts; a pick SHALL switch only that chat, from its
next message, and SHALL NOT change the default Codex account. A chat SHALL reopen on the Codex account it last ran on.

#### Scenario: Default
- **GIVEN** the Codex accounts `pc` and `work`
- **WHEN** ⚙︎ Settings makes `work` the default Codex account
- **THEN** a new Codex chat runs on `work`, and an idle open Codex chat's next message too

#### Scenario: One chat
- **GIVEN** a Codex chat on `work` and the default Codex account `work`
- **WHEN** the page switches the chat to `pc`
- **THEN** its next message runs on `pc`, and the default Codex account is still `work`
