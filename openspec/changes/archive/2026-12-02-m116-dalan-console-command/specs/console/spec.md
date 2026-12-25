## ADDED Requirements

### Requirement: CON-01 One file, zero packages
The console SHALL be part of the agent `dalan` (AGT-01) as `dalan console`: one code and one native file per system and CPU. It SHALL use no package: only the .NET base library and P/Invoke to the system, with no Native AOT or trim warning. Its page SHALL be inside the file; nothing loads from another host.

#### Scenario: Built once
- **WHEN** the release builds the agent
- **THEN** it is one file with no warning, and `dalan console info` works from it

### Requirement: CON-03 The console folder
All console data SHALL live in one folder: Linux `~/.config/dalan/console`, macOS `~/Library/Application Support/dalan/console`, Windows `%APPDATA%\dalan\console` (`DALAN_CONSOLE_HOME` moves it). The folder SHALL be mode 0700 and every file in it 0600, with no temporary file left.

#### Scenario: Modes
- **WHEN** `dalan console init` runs the first time on Linux
- **THEN** the folder has mode 0700 and `store`, `key` and `audit.sealed` 0600

### Requirement: CON-04 The sealed store
Settings, secrets and accounts SHALL be one JSON document sealed with AES-GCM-256 (`DLC1`, nonce, tag, ciphertext), written to a temporary file, flushed and renamed. The key SHALL be 32 random bytes made once per PC in the file `key` (0600), never in the executable. No token or secret SHALL be in the folder in the clear.

#### Scenario: Wrong key
- **GIVEN** a store sealed with one key
- **WHEN** the key file is another
- **THEN** the console does not open the store

### Requirement: CON-07 Audit log
Each setting change, account change, session change, shell start and stop and refused login SHALL be one sealed line appended to `audit.sealed`, with tokens scrubbed. `dalan console audit [N]` SHALL print the last lines.

#### Scenario: Read by the CLI
- **WHEN** an account is added
- **THEN** `dalan console audit` prints that event and no token

### Requirement: CON-17 Claude Code chat in a project
The console SHALL run Claude Code by its stream-json protocol only in the folders of a project the owner names with `dalan console projects add`; a session outside them SHALL be refused, and a missing folder or `/` SHALL not be a project folder.

#### Scenario: Outside
- **WHEN** the page opens a session whose folder is in no project
- **THEN** it gets an error and no Claude starts

### Requirement: CON-19 The shell is off by default
The shell SHALL be off after install. Only `dalan console shell on|off` on the PC SHALL change it; the page SHALL get 403 when it tries to change it or the public address. With the shell on it SHALL be a real pseudo terminal with no Claude token in its environment.

#### Scenario: From the page
- **WHEN** a console request tries to turn the shell on
- **THEN** it gets 403

### Requirement: CON-25 The gateway gate
With `auth proxy` (the default) every request SHALL carry the gateway secret made by `dalan console init`; then the console SHALL set an HttpOnly, SameSite=Strict cookie, and every POST SHALL need its CSRF token and no foreign `Origin`. Every answer SHALL carry a CSP, `nosniff` and `no-referrer`. A static file SHALL be served only by its exact embedded name.

#### Scenario: No secret
- **WHEN** a request comes without the gateway secret
- **THEN** it gets 401

### Requirement: CON-26 Behind Dalan's passkey
With `auth dalan` the console SHALL answer only a request from the local agent forwarded for its `url`, while that site still sends a visitor to Dalan's passkey page (SITE-29); otherwise 401.

#### Scenario: Wrong host
- **WHEN** a request is forwarded for another host
- **THEN** it gets 401

### Requirement: CON-27 One token per Claude
Every Claude the console starts SHALL get `CLAUDE_CODE_OAUTH_TOKEN` in its environment and in its own 0600 settings file: the chosen account's token, or empty for the PC's own login, so no other token leaks in. The settings file SHALL be gone when that Claude ends, and `~/.claude/settings.json` SHALL never be written.

#### Scenario: Account switch
- **WHEN** the page switches an open chat to another account
- **THEN** the same session resumes with the new account's token only
