## MODIFIED Requirements

### Requirement: CON-102 Settings suggest and install token-saving plugins
Settings SHALL have a Plugins page listing codebase-memory, RTK and caveman (from the `plugins` setting), each as
installed or not, with an Install button that runs the plugin's own installer from its GitHub, shows its progress and
why it failed (CON-118). The Plugins row SHALL show how many are missing. Nothing installs without a click.

#### Scenario: Missing plugin
- **GIVEN** RTK is not on the PC
- **WHEN** the owner opens Settings
- **THEN** the Plugins row shows 1 missing, and its page shows RTK with Install

### Requirement: CON-103 A project turns on OpenSpec and RTK with one button
Each tool of a project (the `project_tools` setting) SHALL be a toggle in its first folder. Turning it on SHALL first
get the tool's latest version, then turn it on there. Turning it off SHALL change only that project and SHALL NOT remove
what the project wrote (`openspec/`). A tool SHALL show on when the folder has it, and why (CON-118) when a command
fails.

#### Scenario: Spec-driven project
- **GIVEN** project x whose folder has no OpenSpec skills
- **WHEN** the owner taps OpenSpec on x
- **THEN** `openspec init --tools claude --scope project` runs in its first folder and OpenSpec shows on

#### Scenario: RTK off
- **GIVEN** project x whose CLAUDE.md has the RTK block
- **WHEN** the owner taps RTK on x
- **THEN** the block and the `@RTK.md` line are cut from CLAUDE.md, `RTK.md` is removed, the rest stays, and RTK shows off

#### Scenario: OpenSpec off
- **GIVEN** project x with OpenSpec on and an `openspec/` folder
- **WHEN** the owner taps OpenSpec on x
- **THEN** only its Claude skills and commands are removed, `openspec/` stays, and OpenSpec shows off

### Requirement: CON-117 Many plugins fit on a phone's project card
The project card SHALL show one folded row "Plugins · N of M on". Opened, it SHALL show the tools as small toggle
chips in two columns, grouped as Design and Code, each green with ✓ when on and grey when off, busy while its job
runs, with why it failed (CON-118) under the grid. The page SHALL NOT scroll sideways at 390 px.

#### Scenario: Ten plugins on a phone
- **GIVEN** a project with eleven tools, three on
- **WHEN** the owner opens Settings → Projects on a phone
- **THEN** the card shows "Plugins · 3 of 11 on", and a tap shows the chips in two columns without a sideways scroll

## ADDED Requirements

### Requirement: CON-118 A failed plugin says why in one line; its output stays in the log
A failed plugin job SHALL give the page only why (`denied`, `network`, `timeout`, `missing` or `failed`) and the
folder or program it is about, shown as one short sentence under the chips and in the toast, never the commands or
their output. Every line a job prints SHALL go to the agent's log. A tool already on the PC SHALL be used when getting
its latest version fails. Off Windows, `npm install -g` SHALL use `~/.local` when npm's global folder is not the user's.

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
