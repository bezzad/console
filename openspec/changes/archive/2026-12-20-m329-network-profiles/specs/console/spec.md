## ADDED Requirements

### Requirement: CON-345 Several network connections
Settings › Network SHALL keep a list of connections (name, type V2Ray, SSH or System proxy, state) with New, Edit, Delete and Use. At most one SHALL be the active route of Claude Code, Codex and usage reads, none means Off. The `network_profiles` setting (default 10) SHALL limit the list. Hosts in `network_direct` (default `dalanet.ir,dalans.ir`) SHALL never use the route.

#### Scenario: Add and switch
- **WHEN** the owner adds a second connection and it passes its check
- **THEN** it becomes the active route and the first one stays in the list, ready to Use again

#### Scenario: Delete the active connection
- **WHEN** the owner deletes the active connection and confirms
- **THEN** the route turns Off and no other connection is changed

#### Scenario: Limit
- **WHEN** the list already holds `network_profiles` connections
- **THEN** a new one is refused with a clear reason and nothing changes

#### Scenario: Earlier connection
- **WHEN** the console starts with the single connection of m327
- **THEN** it shows as one connection in the list, active when it was in use

### Requirement: CON-346 SSH keys before a password
SSH setup SHALL first try the keys this computer already has for the server (ssh-agent, `~/.ssh`, `~/.ssh/config`) without any prompt, against the pinned host key. It SHALL ask for the password only when no key is accepted, and then use it once in memory.

#### Scenario: A key is accepted
- **WHEN** the owner's key opens the server
- **THEN** the plan of changes shows with no password asked

#### Scenario: No key is accepted
- **WHEN** no key opens the server
- **THEN** the page asks for the password and says the key was not accepted

### Requirement: CON-347 Checked login before any change
Before it changes the server or the active route, the console SHALL log in once to check the server and fail with one clear reason: wrong password, key not accepted, server unreachable, host key changed, or what the server lacks (Debian or Ubuntu, systemd, python3, root or passwordless sudo, an earlier install). OpenSSH's own output SHALL never be shown, logged or saved. A wrong password or key SHALL allow another try without a new scan.

#### Scenario: Wrong password
- **WHEN** the password is wrong
- **THEN** the page says the password is wrong, may try again, and the server and the active route are unchanged

#### Scenario: Server cannot run it
- **WHEN** the server lacks passwordless sudo or another requirement
- **THEN** the page names it before the plan, and nothing is installed
