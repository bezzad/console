## ADDED Requirements

### Requirement: CON-375 The main session picks a thread's account, model and effort
A hand MAY name `account`, `model` and `effort`; the model decides the engine (CON-291). With no model the thread SHALL run the main chat's model on the main chat's
engine (else that engine's default); with no effort, the main chat's; with no account, CON-224 and CON-325's. A named
account SHALL count as picked by hand. An account not added for that engine, a model that is off or an unknown effort
SHALL be refused with the reason.

#### Scenario: Photo work on its own model
- **GIVEN** the main chat runs `claude-opus-5-5` on High
- **WHEN** it hands `{"title": "Photos", "task": "...", "model": "claude-sonnet-5-5", "effort": "low", "account": "astra"}`
- **THEN** the thread starts with `--model claude-sonnet-5-5`, effort low, on the account `astra`
- **AND** a hand with none of them starts with `--model claude-opus-5-5` and effort high on the main chat's account

#### Scenario: Refused
- **WHEN** a hand names the account `nope` or a model that is off
- **THEN** no task is queued and the main session is told the reason

### Requirement: CON-376 The main session changes a thread's setup
`[[console:control]] {"title", "action": "setup", "account", "model", "effort"}` (at least one) SHALL change a
thread's setup, checked as CON-375. A new account SHALL move the thread, and its task a limit paused, or that stopped by
itself or failed, SHALL go on once where it stopped (CON-327); a stop by the owner or the main session waits for
`continue`. A model or effort SHALL apply from the next turn. `account` SHALL be an action of the main session too.

#### Scenario: Switch and continue
- **GIVEN** the thread `Wall` is limited on `rs1`
- **WHEN** the main session writes `[[console:control]] {"title": "Wall", "action": "setup", "account": "rs2"}`
- **THEN** `Wall` goes on once on `rs2` in the same session and the main session is told

#### Scenario: A new model for the next turn
- **WHEN** the main session sets `{"model": "claude-sonnet-5-5", "effort": "low"}` on a thread
- **THEN** the thread's next turn runs on them

### Requirement: CON-377 The main session reads accounts, usage and models
A line `[[console:usage]]` in a project main session's answer SHALL be taken out, and the console's next message SHALL
list each Claude and Codex account (name, label, default or not, 5-hour and 7-day use with reset, or why unknown), the
models that are on, the efforts of each engine and Codex model, and `thread_limit_warn`, from the numbers the console
keeps (CON-319). It SHALL never hold a token, key or path.

#### Scenario: Ask
- **WHEN** the main session answers `Checking.` and `[[console:usage]]`
- **THEN** the chat shows `Checking.` and the next console message lists the accounts with their usage, the models and
  the efforts

### Requirement: CON-378 A thread's account near its limit
When a working thread's account passes `thread_limit_warn` percent (default 90; 0 turns it off) of its 5-hour or 7-day
window, read from the numbers the console already keeps, its main session SHALL be told once per account, window and
reset, with the percent, the reset and the `setup` line to move it. A usage limit SHALL stay the one report of CON-327,
never a second line.

#### Scenario: 92 percent
- **GIVEN** `thread_limit_warn` is 90 and the thread `Big` works on `rs1`
- **WHEN** `rs1`'s 5-hour window reads 92%
- **THEN** the main session is told once that `Big`'s account `rs1` is at 92% with its reset, and it may move it

### Requirement: CON-379 The orchestrator knows the setup lines
The main session's rule SHALL name the hand's `account`, `model` and `effort`, the `setup` control, the
`[[console:usage]]` line and the near-limit report, with an example (photo work handed to a thread on another model with
high effort).

#### Scenario: The rule
- **WHEN** a main session starts, on Claude or Codex
- **THEN** its rule holds `"account"`, `"model"`, `"effort"`, `setup` and `[[console:usage]]`

## MODIFIED Requirements

### Requirement: CON-121 Defaults for the main session and for threads
⚙︎ Settings → Models SHALL have two parts, Parent defaults (the permissions of new sessions) and Child threads (the
`threads` switch, engine and permissions: `thread_engine`, `thread_mode`). There SHALL be no default model or effort for
sessions or threads: the owner picks a session's model in its chat, and a thread's model and effort come from its main
session (CON-375). Both parts SHALL be kept on the PC (CON-142). A chat or thread changes its own model from its bar
(CON-120).

#### Scenario: Sonnet talks, Opus works
- **GIVEN** the owner picks `claude-sonnet-5-5` in the main chat
- **WHEN** it hands a task with `"model": "claude-opus-5-5"`
- **THEN** the session runs with `--model claude-sonnet-5-5` and the thread with `--model claude-opus-5-5`

#### Scenario: The thread takes the main chat's model
- **GIVEN** the owner picks `claude-sonnet-5-5` in a project's main chat
- **WHEN** it hands a task to a thread without a model
- **THEN** the thread runs with `--model claude-sonnet-5-5`

### Requirement: CON-142 Every default model is kept on the PC
The main session's defaults (engine and permissions) SHALL be console settings on the PC (`main_engine`, `main_mode`),
returned by GET /api/state as `main_defaults`; a local model chosen as the default in the account menu SHALL be kept
there too (`main_model_claude`, `main_model_cloud`). A model or effort picked for a new chat SHALL be that chat's own, never
a default. The old `main_model_codex`, `main_effort_*`, `thread_model`, `thread_effort` and a project's `main_model` and
`thread_model` SHALL be ignored and dropped from the store. A save of other settings SHALL NOT change the defaults.

#### Scenario: Reload and restart
- **GIVEN** the owner sets the main permissions to plan
- **WHEN** the page reloads on another device, or the console restarts
- **THEN** the permissions are still plan, and `main_defaults` holds no effort and no cloud model but `default`

#### Scenario: Other settings
- **GIVEN** the main permissions plan
- **WHEN** the owner turns a model off in ⚙︎ Models or changes a thread setting
- **THEN** the main permissions are still plan

#### Scenario: Old values
- **GIVEN** a store with `thread_model` `opus` and `main_effort_claude` `high`
- **WHEN** the console starts
- **THEN** a new thread and a new session do not use them, and they are gone from the store after the next save

### Requirement: CON-168 A project's own settings as the approved prototype
A project's gear (its row in Projects and the chat header) SHALL open "Project settings": one dialog with the tabs
General, Memory, Folders and Usage, and "Save changes" at the bottom, where every setting of the project lives. The
project's goal and instructions SHALL go to every session and thread of the project with its memory (CON-33).

#### Scenario: The tabs
- **WHEN** the owner opens a project's settings
- **THEN** General holds the name, icon and colour, the folders' count, the instructions (at most 16,000 characters),
  "Automatically resume work after usage limits reset" (on by default, CON-225), Archive or Restore, and Delete (asks
  first); there is no model of the project (CON-121)
- **AND** Memory holds the initial goal (at most 8,000 characters), the rules of this project and of all projects, and a
  field to add a rule; Folders lists the folders with Add and Remove; Usage shows the tokens of the project's sessions
  and threads in the last 90 days, read from their own transcripts, with no sample or price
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

### Requirement: CON-173 Models list like the approved prototype
The Settings page `#settings/models` SHALL list the available engines and models as a card per engine with switches.
It SHALL have no default model list (CON-121).

#### Scenario: Pick the default model
- **WHEN** the owner wants another model for a session
- **THEN** they pick it in that chat's bar; this page has no default model list and saves no default model

#### Scenario: Engines and models
- **WHEN** the page shows the available models
- **THEN** each engine is a card with its count, Turn all on or off, a switch for the engine and one switch per model

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the lists mirror and the numbers are in page digits

### Requirement: CON-183 General and Models as the approved design
Settings → General's Workspace SHALL hold "Project details" with a small Manage project button, which opens that project
in Projects (the new project form when there is none), then "Terminal access". There SHALL be no Chat page: its parts
SHALL be in Models as "Parent defaults" (permissions) and "Child threads", and `#settings/chat` SHALL open Models. The
menu SHALL use the design's icons.

#### Scenario: Manage project
- **WHEN** the owner presses Manage project in General
- **THEN** Settings → Projects opens at the selected project

### Requirement: CON-354 Threads inherit effort once
A new thread SHALL take the main chat's effort at creation unless its hand names one (CON-375). A thread SHALL keep
later changes independently of the main chat.

#### Scenario: A thread chooses its own effort
- **WHEN** a main chat on High creates a thread and the owner changes the thread to Low
- **THEN** the thread starts on High, reopens on Low and the main chat stays on High

## REMOVED Requirements

### Requirement: CON-243 Model rows
**Reason**: Settings → Models has no default model list any more (CON-121, CON-142); its rows are gone.
**Migration**: A session's model is picked in its chat's model menu, a thread's by its main session (CON-375).
