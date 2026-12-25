## MODIFIED Requirements

### Requirement: CON-32 One session, one account
Each chat SHALL run on its own Claude account, shown beside its state as a button that lists the accounts. Picking
another SHALL switch only that session: it resumes on the new account (CON-27), after the current answer when one
runs; the app's default account SHALL NOT change. The app's default account (the header's usage menu and ⚙︎ Settings)
SHALL be used only by sessions made after it changes; no open session SHALL move. A session SHALL reopen on the account it last ran on.

#### Scenario: Only this session
- **GIVEN** two open chats on the account `pc`
- **WHEN** the page switches the first one to `work`
- **THEN** the first resumes its session with `work`'s token and the second still runs on `pc`
- **AND** the default account is still `pc`

#### Scenario: Default account
- **GIVEN** an open chat on `pc`
- **WHEN** the owner makes `work` the default account
- **THEN** the open chat stays on `pc`, and a new session starts on `work`

#### Scenario: Reopen
- **GIVEN** a session switched to `work` and closed
- **WHEN** the page reopens it
- **THEN** it runs on `work`

### Requirement: CON-64 The default Codex account and one chat's account
⚙︎ Settings SHALL set the default Codex account, which only Codex chats made after it changes use; no open chat
SHALL move. A chat on Codex SHALL show its
Codex account beside its state, as a button that lists the Codex accounts; a pick SHALL switch only that chat, from its
next message, and SHALL NOT change the default Codex account. A chat SHALL reopen on the Codex account it last ran on.

#### Scenario: Default
- **GIVEN** the Codex accounts `pc` and `work`
- **WHEN** ⚙︎ Settings makes `work` the default Codex account
- **THEN** a new Codex chat runs on `work`, and an open Codex chat stays on its account

#### Scenario: One chat
- **GIVEN** a Codex chat on `work` and the default Codex account `work`
- **WHEN** the page switches the chat to `pc`
- **THEN** its next message runs on `pc`, and the default Codex account is still `work`

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu. The header's usage button SHALL open it for the app's default (new sessions
only), and SHALL show that default; the session's chip SHALL open it for that chat only. Neither pick SHALL change the
other. Its rows SHALL be the Claude accounts with their usage, then the local models that are on. "This PC" SHALL be
listed only while it is in use. The menu SHALL fit the screen.

#### Scenario: A chat goes on with a local model
- **GIVEN** a Claude session and a local model that is on
- **WHEN** the owner opens the session's account menu and taps the local model
- **THEN** the chat goes on with that model, and its chip shows the model's name
- **AND** a later tap on a Claude account brings the chat back to Claude on that account
- **AND** the header still shows the app's default, and new sessions still start on it

#### Scenario: The app's default from the header
- **GIVEN** a session is open
- **WHEN** the owner opens the header's usage menu and picks a local model
- **THEN** the same rows are shown as in the session's menu, with Token history under them
- **AND** new sessions start with that model, and the open session keeps its own model

#### Scenario: This PC is not listed
- **GIVEN** the accounts This PC and Work, and Work is in use
- **WHEN** the owner opens either menu
- **THEN** Work is listed and This PC is not

#### Scenario: A local model as the choice
- **WHEN** a local model is the choice of the app or of a chat
- **THEN** its button shows the model's name in place of the usage ring

#### Scenario: A Codex chat
- **WHEN** the owner opens the menu of a Codex chat
- **THEN** it lists the Codex accounts (CON-64)
