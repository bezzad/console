## ADDED Requirements

### Requirement: CON-168 A project's own settings as the approved prototype
A project's gear (its row in Projects and the chat header) SHALL open "Project settings": one dialog with the tabs
General, Memory, Folders and Usage, and "Save changes" at the bottom, where every setting of the project lives. The
project's goal and instructions SHALL go to every session and thread of the project with its memory (CON-33).

#### Scenario: The tabs
- **WHEN** the owner opens a project's settings
- **THEN** General holds the name, icon and colour, the folders' count, the instructions (at most 16,000 characters),
  the models of its main sessions and of its threads ("Use default" = the app's), "Continue threads automatically when
  usage limits reset" (on by default), Archive or Restore, and Delete (asks first)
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
- **GIVEN** a thread of a project with "Continue threads automatically" on, stopped by its account's usage limit
- **WHEN** the limit's reset time has passed
- **THEN** the thread's task is queued again and goes on where it stopped; with the switch off it waits for the owner

#### Scenario: Unsaved changes
- **WHEN** the owner changes the instructions and presses Close
- **THEN** the dialog asks to keep editing, discard or save and close, and closes only after the answer

## MODIFIED Requirements

### Requirement: CON-119 The header account follows the page
The app header's account button SHALL always show the app's default (new sessions only). Inside a chat or a thread, that
chat's own account SHALL be a small button on the chat header's grey line (CON-163, CON-168): its icon, the account (or
its Codex account or local model) and a chevron, its usage in the tooltip; its menu hangs from the chat header. A pick
SHALL change only what its button shows.

#### Scenario: In a chat
- **GIVEN** the default account is `work` and an open chat runs on `pc`
- **WHEN** the owner looks at the chat header's grey line
- **THEN** it shows `pc`, and a pick of `work` there switches only that chat
- **AND** the app header shows `work`, in the chat and on the sessions list
