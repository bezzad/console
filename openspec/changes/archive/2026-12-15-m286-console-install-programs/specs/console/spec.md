## ADDED Requirements

### Requirement: CON-281 Claude Code and Codex on this PC
The console SHALL say whether Claude Code and Codex are on this PC, where and in which version (`GET /api/programs`,
`dalan console programs`), with the same lookup that runs them. The Accounts page SHALL list each one found with its
version.

#### Scenario: Claude Code found
- **GIVEN** Claude Code 2.1.400 in `~/.local/bin`
- **WHEN** the owner opens Settings › Accounts
- **THEN** a row shows "Claude Code", "2.1.400" and its path

### Requirement: CON-282 Install a missing program with its official installer
When Claude Code or Codex is missing, the console SHALL show a box with the exact line its official installer runs, an
Install button and the official download page: on the home page for Claude Code, on the Accounts page and in its add
form for the picked one. The installer SHALL run only on Install, as the user, in the user's folder, never with sudo; its
address SHALL be a setting changed only on the PC (`dalan console installer`, https or file).

#### Scenario: Install Claude Code
- **GIVEN** a PC without Claude Code
- **WHEN** the owner presses Install on the home page
- **THEN** `curl -fsSL https://claude.ai/install.sh | bash` runs, and once it ends Claude Code is found with its version

#### Scenario: Nothing runs by itself
- **GIVEN** a PC without Claude Code
- **WHEN** the owner only opens the page
- **THEN** no installer runs

### Requirement: CON-283 When it cannot install, say why; then go on
When the installer cannot run here (Windows, no curl) or fails (offline, no permission), the box SHALL say why in one
plain sentence and keep the download page button. An add form that waited for the program SHALL go on by itself once the
install found it.

#### Scenario: Offline
- **GIVEN** a PC with no internet and no Codex
- **WHEN** the owner presses Install
- **THEN** the box says it could not reach the internet, and the download page stays

#### Scenario: The account goes on
- **GIVEN** an add form for a Codex account on a PC without Codex
- **WHEN** the owner presses Install in the form and it ends well
- **THEN** the form sends the account without another press

### Requirement: CON-284 Update a program
A found program SHALL have Update: `claude update` for Claude Code, and its official installer again for Codex.

#### Scenario: Update Claude Code
- **GIVEN** Claude Code on this PC
- **WHEN** the owner presses Update
- **THEN** `claude update` runs and a toast says the version
