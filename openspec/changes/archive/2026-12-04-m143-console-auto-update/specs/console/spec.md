## ADDED Requirements

### Requirement: CON-67 Automatic update only when the console is idle
Under the agent's launcher, ⚙︎ Settings → Console SHALL have an **Automatic update** switch (`auto_update`, on by default, audited). When on, the console SHALL check for an update (CON-53) every `auto_update_check` seconds, and the agent SHALL switch to a new version (CON-53 or AGT-26) only when the console is idle. When off, nothing SHALL be checked or switched by itself.

#### Scenario: Idle
- **WHEN** no chat works or waits for an answer, no Claude session on the PC is busy, and for `auto_update_quiet` seconds nobody used the page or a terminal and no Claude or Codex terminal printed anything
- **THEN** the console is idle, and a downloaded update is switched to

#### Scenario: Claude is working
- **GIVEN** automatic update is on and a newer release is out
- **WHEN** a chat's Claude is answering, or a Claude session on the PC is busy
- **THEN** the console does not restart; it switches only after all of it has been idle for `auto_update_quiet` seconds

#### Scenario: The owner types
- **GIVEN** a downloaded update waits
- **WHEN** the owner typed in a terminal a minute ago
- **THEN** the agent keeps running the old version, and the button says the update installs when idle

#### Scenario: Switch off
- **WHEN** the owner turns Automatic update off
- **THEN** the console checks nothing by itself, and an update the server offers is not switched to until the owner presses Check for update

#### Scenario: Install now
- **GIVEN** a downloaded update waits for an idle console
- **WHEN** the owner presses the button
- **THEN** the agent switches at once, as in CON-53
