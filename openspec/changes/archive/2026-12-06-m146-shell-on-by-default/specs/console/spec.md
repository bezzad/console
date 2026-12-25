## RENAMED Requirements

- FROM: `### Requirement: CON-19 The shell is off by default`
- TO: `### Requirement: CON-19 The shell is on by default`

## MODIFIED Requirements

### Requirement: CON-19 The shell is on by default
The shell SHALL be on after install. ⚙︎ Settings SHALL have a switch that turns it off and on, and `dalan console shell on|off` on the PC SHALL change it too; every change SHALL be audited. The page SHALL get 403 when it tries to change the public address. The shell SHALL never run as root, a new shell SHALL need a fresh login, and it SHALL be a real pseudo terminal with no Claude token in its environment.

#### Scenario: Off from Settings
- **WHEN** the owner turns the Shell switch off in ⚙︎ Settings
- **THEN** a new shell gets "the shell is off" and the switch turns it on again

#### Scenario: The public address from the page
- **WHEN** a console request tries to set the public address
- **THEN** it gets 403
