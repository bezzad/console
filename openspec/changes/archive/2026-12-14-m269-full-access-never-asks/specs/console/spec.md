## ADDED Requirements

### Requirement: CON-251 Full access never asks
A chat the console opens by itself SHALL run on the PC's default permissions (`main_mode`), never on `default`; a
thread keeps its own (CON-204). On Full access (`bypassPermissions`) the console SHALL allow every tool request at once
and SHALL NOT show a permission card. The deny rules and the folder policy SHALL still apply; questions (CON-132) stay.

#### Scenario: Opened by the console
- **GIVEN** the PC's permissions are Full access and a session with no open chat
- **WHEN** the console tells that session something
- **THEN** its Claude starts with `--permission-mode bypassPermissions`

#### Scenario: A Bash command on Full access
- **GIVEN** a chat on Full access
- **WHEN** Claude asks to run Bash
- **THEN** it is allowed at once and no Allow / Deny card shows

#### Scenario: A denied read stays denied
- **GIVEN** a chat on Full access
- **WHEN** Claude asks to read a file outside the project
- **THEN** it is denied by the policy
