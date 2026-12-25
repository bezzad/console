## ADDED Requirements

### Requirement: CON-225 The setting for automatic resume
Project settings, General, SHALL have one switch per project, "Automatically resume work after usage limits reset", kept in the
project's `auto_resume`, on by default. There SHALL be no second switch in the global Settings, and a saved `auto_resume` is kept.

#### Scenario: The words
- **WHEN** the owner reads the switch
- **THEN** its description says: "When enabled, the project's Parent Session automatically resumes interrupted work after AI account
  usage limits reset. It checks available usage capacity, including short-term and weekly limits, then coordinates the continuation
  of paused Threads according to their priorities and dependencies. Work remains paused when usage is unavailable or manual
  intervention is required." (also in Persian)

#### Scenario: Default and saved choice
- **WHEN** a project is created, or an older project has no `auto_resume`
- **THEN** its switch is on
- **WHEN** a project saved `auto_resume: false`
- **THEN** it stays off after a restart and nothing of it resumes by itself

### Requirement: CON-226 Usage capacity before a restart
The console SHALL resume interrupted work only when the account's usage is confirmed available. It SHALL read the account's
windows and treat a window with 100 percent used and a reset time in the future
as exhausted until that time. Work is eligible `resume_delay` seconds (60) after the last exhausted window resets. A read that
fails, has no window or shows 100 percent with a passed reset is unknown, never available.

#### Scenario: The 5-hour window resets, the weekly one has room
- **GIVEN** an interrupted thread whose account has its 5-hour window full until 12:00 and the weekly window at 10 percent
- **WHEN** 12:00 and the safety delay have passed and the usage shows room
- **THEN** the thread goes on

#### Scenario: The weekly window is still full
- **GIVEN** the same thread with the weekly window full until a later time
- **WHEN** the 5-hour window has reset
- **THEN** the thread stays paused, with the weekly reset as the time it waits for
- **WHEN** the weekly window has reset and its delay has passed
- **THEN** the thread goes on

#### Scenario: Unknown capacity
- **WHEN** the usage cannot be read or shows no window
- **THEN** the console asks again after a backoff (`resume_backoff` 60 s, doubled, at most 15 minutes), at most `resume_tries` times (5), and then leaves the work paused with the reason in the audit log

### Requirement: CON-227 The main session resumes its own work and its threads
When a usage limit stops the main session of a project in a turn, the console SHALL keep a record of it (session, project,
account, window, reset time). When the account has room, it SHALL tell the main session to go on, with the queue, and put the
limited threads back in the queue with task, session and messages kept; priorities, prerequisites and `thread_max` rule which
starts. Work on a still limited account waits for its own account.

#### Scenario: The main session goes on
- **GIVEN** a main session stopped by its account's limit
- **WHEN** the limit has reset and the usage has room
- **THEN** it is told once to go on, with the queue
- **AND** the scheduler does this itself: no model decides, and the audit log says `scheduler`

#### Scenario: Many threads
- **GIVEN** threads of one project stopped by a limit, with priorities, and `thread_max` 1
- **WHEN** the account has room
- **THEN** they restart one at a time by priority, none twice

### Requirement: CON-228 A pending resume is kept and never doubled
A pending resume SHALL live in the store, so a restart keeps it, and SHALL run once. Work the owner stopped, cancelled or closed,
a question or permission waiting for the owner, and an ended session SHALL NOT be resumed. A turn that hits the limit again counts
one try, a finished turn clears the tries. With the project's switch off nothing resumes and the pause stays.

#### Scenario: A restart while a resume is pending
- **GIVEN** a limited thread
- **WHEN** the console restarts before the reset
- **THEN** its task is still kept and it goes on after the reset

#### Scenario: Not resumed
- **WHEN** the owner (or the main session) cancels a limited thread's task, or the switch is off
- **THEN** it is not resumed

#### Scenario: The limit comes back
- **WHEN** a resumed turn hits the limit again and again
- **THEN** each try waits longer, and after `resume_tries` tries the work stays paused

## MODIFIED Requirements

### Requirement: CON-168 A project's own settings as the approved prototype
A project's gear (its row in Projects and the chat header) SHALL open "Project settings": one dialog with the tabs
General, Memory, Folders and Usage, and "Save changes" at the bottom, where every setting of the project lives. The
project's goal and instructions SHALL go to every session and thread of the project with its memory (CON-33).

#### Scenario: The tabs
- **WHEN** the owner opens a project's settings
- **THEN** General holds the name, icon and colour, the folders' count, the instructions (at most 16,000 characters),
  the models of its main sessions and of its threads ("Use default" = the app's), "Automatically resume work after usage
  limits reset" (on by default, CON-225), Archive or Restore, and Delete (asks first)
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
