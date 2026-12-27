## ADDED Requirements

### Requirement: One subdomain per PC (CON-02)
`dalan console` SHALL claim one site for this PC (a free random name, or `--name <name>`), save its name in the agent's config and use it from then on; running it again SHALL keep the same site. The PC's bots SHALL be linked (REL-65) to this site; no other site is made for them.

#### Scenario: Second run
- **GIVEN** `dalan console` made the site `k3x9q2pc`
- **WHEN** the user runs `dalan console` again, and links a second bot
- **THEN** the site is still `k3x9q2pc` and both bots link to it

### Requirement: Atomic write and migration (CON-05)
A write SHALL go to `<file>.tmp` (0600), be flushed to disk, then replace the file in one step. A `*.tmp` found at start SHALL be deleted. The JSON SHALL have `schema`; a store of an older schema SHALL be moved up one step at a time on load and saved; a newer schema SHALL stop the console with a message to update.

#### Scenario: Power cut
- **GIVEN** a write stopped after the temporary file was made
- **WHEN** the console starts
- **THEN** it opens the last whole store and deletes the temporary file

#### Scenario: Old schema
- **GIVEN** a store with `schema` 1 and a console of schema 2
- **WHEN** the console starts
- **THEN** the store is moved to schema 2 and saved

### Requirement: Remove everything (CON-06)
`dalan console uninstall` SHALL end every console session, close the shell, unlink the PC's bots, delete the console folder and the Keychain item, and leave no file of the console on the PC.

#### Scenario: Uninstall
- **WHEN** the user runs `dalan console uninstall` and confirms
- **THEN** the console folder and the key are gone, and the PC site answers as offline for the console

### Requirement: Only a private bot with a passkey (CON-13)
A bot's console icon and the console SHALL work only when the bot is private (REL-64), linked to the PC site, and the console has a passkey. When the bot becomes public or is unlinked, the server SHALL send `console_off` and the agent SHALL end that bot's console sessions and close its shell at once.

#### Scenario: Made public
- **GIVEN** an open console of a private bot
- **WHEN** the owner makes the bot public
- **THEN** the console session ends at once and the icon is gone

### Requirement: Security alerts (CON-14)
The first `dalan console` on a new PC of the account, SHALL send the owner a notice (NTF-15): push, else email, with a link to `/.console/revoke#<token>` on the PC site that ends every console session. The token SHALL be kept as a hash and work once.

#### Scenario: New passkey
- **WHEN** a second console passkey is registered
- **THEN** the owner gets a push with a revoke link, and opening it ends every console session

### Requirement: SSE out, POST in (CON-16)
Output SHALL reach the page as SSE with an event id; a reconnect with `Last-Event-ID` SHALL get the missed events from a buffer of `sse_replay_kb`. Input SHALL be `POST` with the session cookie and a header `X-Console: 1`; another origin SHALL be refused.

#### Scenario: Phone slept
- **GIVEN** the page missed events 41 to 45
- **WHEN** it reconnects with `Last-Event-ID: 40`
- **THEN** it gets events 41 to 45 first

### Requirement: Never root (CON-20)
The console SHALL refuse to start as root on Linux and macOS, and in an elevated process on Windows, with a message to run it as the normal user.

#### Scenario: Root
- **WHEN** `dalan console` runs with user id 0
- **THEN** it stops with that message and starts nothing

### Requirement: Shell closes when idle (CON-21)
A shell with no input and no output for `shell_idle_minutes` SHALL be closed, with an audit line.

#### Scenario: Idle
- **GIVEN** an open shell
- **WHEN** `shell_idle_minutes` pass with no input or output
- **THEN** the shell process ends

### Requirement: Terminal by the system's own pseudo console (CON-22)
The shell SHALL run in ConPTY on Windows and `forkpty` on Linux and macOS, by P/Invoke, and SHALL follow the page's window size.

#### Scenario: Resize
- **WHEN** the page sends a new size of 100 by 30
- **THEN** the shell's terminal is 100 columns by 30 rows

### Requirement: Notices in the bot's chat (CON-23)
When Claude finishes a task or waits for a permission, the agent SHALL send the owner a short text in the linked bot's chat, with no output and no path in it.

#### Scenario: Waiting
- **WHEN** Claude asks for a permission
- **THEN** the owner gets "Claude is waiting for you" in the bot's chat

### Requirement: Security review before beta (CON-24)
Before the first beta, a review SHALL check and test: path traversal, XSS in the chat output, auth bypass (each gate alone), the CSP, cookie flags, replay of a code or token, and that no secret is outside the sealed store.

#### Scenario: Review done
- **WHEN** the review ends
- **THEN** each item has a test that fails without its fix
