## ADDED Requirements

### Requirement: CON-496 Install and update take the route
Every step of an install or update job (a program of CON-282 and CON-284, a plugin, a project's tool), and every child
process of a step, SHALL get the same proxy variables as Claude and Codex (CON-372) when a connection is on. With none
on, the console SHALL add none. The `network_direct` hosts SHALL stay direct.

#### Scenario: Update with a connection on
- **GIVEN** a connection is on and the download site refuses this computer
- **WHEN** the owner presses Update on Claude Code or Codex
- **THEN** the version check and the download go through the connection

#### Scenario: Update with no connection
- **GIVEN** no connection is on
- **WHEN** the owner presses Update
- **THEN** it goes out as before

## MODIFIED Requirements

### Requirement: CON-118 A failed plugin says why in one line; its output stays in the log
A failed plugin or program job SHALL give the page only why (`denied`, `network`, `refused`, `http`, `disk`,
`timeout`, `missing` or `failed`) and one short word about it (a folder, a program, the HTTP status or the exit code),
shown as one short sentence under the chips or the program and in the toast, never the commands or their output. The
sentence SHALL NOT send the owner to a log to know what happened. Every line a job prints SHALL go to the agent's log. A
tool already on the PC SHALL be used when getting its latest version fails. Off Windows, `npm install -g` SHALL use
`~/.local` when npm's global folder is not the user's. A job that runs longer than `install_timeout` SHALL be stopped
and say so.

#### Scenario: npm's global folder is root's
- **GIVEN** npm's global folder is `/usr/local` (root's) and OpenSpec is not on the PC
- **WHEN** the owner turns OpenSpec on in project x
- **THEN** it installs into `~/.local/bin` and OpenSpec shows on

#### Scenario: No permission
- **GIVEN** a tool whose installer cannot write in `/opt/x`
- **WHEN** the owner turns it on
- **THEN** the card and the toast say "No permission to write in /opt/x.", and the installer's lines are only in the log

#### Scenario: No network for an update
- **GIVEN** OpenSpec is on the PC and the network is down
- **WHEN** the owner turns OpenSpec on in project x
- **THEN** the installed OpenSpec is used and OpenSpec shows on

#### Scenario: The download site refuses
- **GIVEN** `claude update` gets HTTP 403
- **WHEN** the job ends
- **THEN** the toast says Claude Code was not updated, the site refused this computer (HTTP 403), and to turn on or
  change the connection
