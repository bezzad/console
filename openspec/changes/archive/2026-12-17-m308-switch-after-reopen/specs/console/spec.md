## ADDED Requirements

### Requirement: CON-314 A limited chat opened again still goes on after an account switch
When a chat opens on a main session whose usage-limit pause is still kept (CON-227), the console SHALL open it as
limited, with that reset time. A switch to another account SHALL then go
on as for a chat that stayed open (CON-101): the session is told to continue.

#### Scenario: The main session was closed as idle while limited
- **GIVEN** the project's main session hit its account's limit and its chat was closed
- **WHEN** the owner opens it again and picks another account
- **THEN** the state says it is limited before the pick
- **AND** after the pick the session gets "Continue where you stopped" on the new account, once

#### Scenario: No limit kept
- **GIVEN** a session with no kept limit
- **WHEN** it opens again and the owner picks another account
- **THEN** it only switches; nothing is sent to it
