## MODIFIED Requirements

### Requirement: CON-32 One session, one account
Each chat SHALL run on its own Claude account, shown beside its state as a button that lists the accounts. Picking
another SHALL switch only that session: it resumes on the new account (CON-27), after the current answer when one
runs. The account picked there SHALL also become ⚙︎ Settings' default account, which only new sessions use; other
open chats keep their own. A session SHALL reopen on the account it last ran on. Codex has no console account.

#### Scenario: Only this session
- **GIVEN** two open chats on the account `pc`
- **WHEN** the page switches the first one to `work`
- **THEN** the first resumes its session with `work`'s token and the second still runs on `pc`

#### Scenario: The default follows the pick
- **GIVEN** an open chat on `pc` and `pc` as the default account
- **WHEN** the page switches the chat to `work`
- **THEN** the default account is `work`, a new session starts on `work`, and another open chat stays on `pc`

#### Scenario: Default account
- **GIVEN** an open chat on `pc`
- **WHEN** ⚙︎ Settings makes `work` the default account
- **THEN** the open chat stays on `pc`, and a new session starts on `work`

#### Scenario: Reopen
- **GIVEN** a session switched to `work` and closed
- **WHEN** the page reopens it
- **THEN** it runs on `work`

## ADDED Requirements

### Requirement: CON-45 Add and edit an account's name and note
Adding an account SHALL take its name (the id), a display name, a note and the token. Every account but "This PC" SHALL have an edit button for its display name and note (never the id or the token); `dalan console accounts edit NAME [--label TEXT] [--note TEXT]` does the same, and every change is in the audit log. The add and edit forms SHALL stay open, with what was typed, when the usage refresh redraws the card or the focus leaves a field.

#### Scenario: Add with a display name
- **GIVEN** the owner adds `work` with the display name "Work Max" and a note
- **WHEN** the account is saved
- **THEN** the list and the chat bar show "Work Max", and the note is under it

#### Scenario: Edit
- **GIVEN** the account `work`
- **WHEN** the owner edits its display name and note
- **THEN** the new texts are shown and the token is unchanged

#### Scenario: The form stays
- **GIVEN** the Add account form is open with text typed in it
- **WHEN** the usage refresh redraws the card, or the focus leaves a field
- **THEN** the form is still open and keeps its text
