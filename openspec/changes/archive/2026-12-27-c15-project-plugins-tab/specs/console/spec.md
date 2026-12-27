## ADDED Requirements

### Requirement: CON-520 A project's Plugins tab
Project settings SHALL have a Plugins tab with one row for each plugin of the project, built-in and custom (CON-185),
that says its state for this project in words and installs, turns on and turns off that plugin at once, without "Save
changes". The request SHALL name only a known project and a known plugin.

#### Scenario: The states
- **WHEN** the owner opens the Plugins tab
- **THEN** each row says: not installed on this computer, installed but off in this project, or on in this project
- **AND** a plugin that is not installed has "Install and turn on", which installs it for the whole computer and turns it on
  in this project only, and the page says so; the others have a switch, and turning off asks first (CON-267)

#### Scenario: A job
- **WHEN** an install or a switch runs
- **THEN** its row is busy, also after the dialog is closed and opened again, and says why it failed (CON-118)

#### Scenario: A missing plugin
- **GIVEN** RTK is not on the computer
- **WHEN** the owner opens the Plugins tab of project x and presses "Install and turn on" on RTK
- **THEN** RTK is installed, turned on in x, the row is busy until it ends, and then says "On in this project"

#### Scenario: Unsaved instructions
- **GIVEN** the owner typed instructions and did not save
- **WHEN** they turn a plugin on in the Plugins tab
- **THEN** the typed instructions are still there, not saved

### Requirement: CON-521 Reindex a project from its settings
While codebase-memory is on in a project, its row in the Plugins tab SHALL have Reindex (CON-268): it indexes every folder
of the project, shows that it runs, takes no second run at the same time, and then says that the index was built, or why
not. When the console built the project's index since it started, the row SHALL say when; otherwise it SHALL say no time.

#### Scenario: By hand
- **WHEN** the owner presses Reindex on a project with two folders
- **THEN** both folders are indexed, the button is busy meanwhile, and the row then says when the index was built

## MODIFIED Requirements

### Requirement: CON-168 A project's own settings as the approved prototype
A project's gear (its row in Projects and the chat header) SHALL open "Project settings": one dialog with the tabs
General, Memory, Folders, Plugins (CON-520) and Usage, and "Save changes" at the bottom, where every setting of the project lives. The
project's goal and instructions SHALL go to every session and thread of the project with its memory (CON-33).

#### Scenario: The tabs
- **WHEN** the owner opens a project's settings
- **THEN** General holds the name, icon and colour, the folders' count, the instructions (at most 16,000 characters),
  "Automatically resume work after usage limits reset" (on by default, CON-225), Archive or Restore, and Delete (asks
  first); there is no model of the project (CON-121)
- **AND** Memory holds the initial goal (at most 8,000 characters), the rules of this project and of all projects, and a
  field to add a rule; Folders lists the folders with Add and Remove; Usage shows the tokens of the project's sessions
  and threads in the last 90 days, read from their own transcripts, with no sample or price
- **AND** Plugins holds the project's plugins (CON-520, CON-521)
- **AND** on a phone the tabs are a row on top; on a computer they sit at the start side, the page beside them

#### Scenario: Settings page headings
- **WHEN** the owner opens any Settings page
- **THEN** it starts with the page's icon in a tile, its title and one line on what it holds, and on a computer the
  Settings menu is a sidebar beside the page

#### Scenario: Instructions reach every session
- **GIVEN** the project `shop` with the instructions "Write tests first." and the goal "Ship the shop"
- **WHEN** a new session or thread of `shop` starts, on any account or engine
- **THEN** it is told both, with the project's memory rules

#### Scenario: A new name
- **WHEN** the owner renames `work` to `shop` in its settings and saves
- **THEN** the project, its rules, its sessions and its main session are under `shop`, and a taken name is refused

#### Scenario: A limit resets
- **GIVEN** a thread of a project with "Automatically resume work after usage limits reset" on, stopped by its account's usage limit
- **WHEN** the limit's reset time has passed and the account's usage has room (CON-226)
- **THEN** the thread's task is queued again and goes on where it stopped; with the switch off it waits for the owner

#### Scenario: Unsaved changes
- **WHEN** the owner changes the instructions and presses Close
- **THEN** the dialog asks to keep editing, discard or save and close, and closes only after the answer

