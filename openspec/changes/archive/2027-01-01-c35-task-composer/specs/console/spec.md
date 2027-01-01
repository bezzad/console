## MODIFIED Requirements

### Requirement: CON-581 A rewrite can be undone
A successful rewrite SHALL replace only the single description. The page SHALL offer one action in the same place. It starts as Rewrite, asks first with the file count and account usage, and becomes Undo after success. Undo SHALL restore the original words, including an empty description. After Undo or a saved change to the description, the action SHALL be Rewrite again. The console SHALL keep earlier text for older clients and preserve the original across repeated rewrites without an intervening edit.

#### Scenario: Confirm or cancel
- **WHEN** the owner opens Rewrite for a task with files
- **THEN** the dialog explains replacement, Undo, the files and usage, and Cancel sends nothing

#### Scenario: Restore
- **GIVEN** a rewritten task
- **WHEN** the owner opens it again and presses Undo
- **THEN** the original description and files are there and the only rewrite action is Rewrite

#### Scenario: Edited after the rewrite
- **WHEN** the owner changes and saves the rewritten description
- **THEN** the page offers Rewrite again and no Previous or Undo action

#### Scenario: A file the AI forgot
- **GIVEN** a task with two files
- **WHEN** the AI's text names none of them
- **THEN** the task still has both, and a run sends both

### Requirement: CON-582 Run needs a project and a yes
Run SHALL be off until the task is linked to an existing project that has a main session, and while archived. A request to run SHALL name that same project and carry the owner's confirmation; without them it SHALL be refused and change nothing. A run SHALL never choose or link a project, or make a main session. The page SHALL ask first, naming the task and the project.

#### Scenario: No project
- **GIVEN** a task without a project
- **WHEN** a run is asked for, also when the request itself names a project
- **THEN** it is refused with `no_project`, and the task still has no project

#### Scenario: Not confirmed
- **WHEN** a run is asked for without `confirm`
- **THEN** it is refused with 400 and nothing is sent

#### Scenario: Done
- **GIVEN** a linked task with a main session and no work in progress
- **WHEN** the owner marks it Done and confirms Run
- **THEN** the run starts with the task still marked Done, while an archived task cannot run

### Requirement: CON-586 A task at work is locked
While a run of a task is queued, running or has a question, the server SHALL refuse every change of its title, description, status, files and project, a rewrite, another run and its removal, with 409 `locked`. The page SHALL show them read-only, turn the microphone off, say why, and have the way to the chat. Before and after it the owner SHALL change all of them, also on a done task.

#### Scenario: Every door
- **GIVEN** a task that is queued, running or has a question
- **WHEN** each changing endpoint is called with the right `rev`
- **THEN** each answers 409 `locked`, and the task is the same as before

#### Scenario: A run starts while the owner speaks
- **GIVEN** a task whose description the owner dictates
- **WHEN** a run of it starts
- **THEN** the microphone stops and is off, the words so far stay, and no later word comes into the description

#### Scenario: Done
- **GIVEN** a task whose run finished
- **WHEN** the owner changes its title, its description and its status
- **THEN** each change is kept, and the result of the run stays

### Requirement: CON-588 Done means done
A run SHALL become `done` only when its main session says this run is done, at least one thread is linked, and the last task of every linked thread is done (CON-478). Words without the marker, the marker of another run or session, a done thread alone, or a done said while a linked thread works SHALL not count. (The owner's own tick: CON-596.)

#### Scenario: All of it
- **GIVEN** a run with one done thread
- **WHEN** the main session says the run is done
- **THEN** the run is `done` and the owner's status is unchanged

#### Scenario: Said while a thread works
- **GIVEN** a main session that hands out a first part and says done in the same answer
- **WHEN** the first thread is done and the main session hands out a second part
- **THEN** the task is still `running`, and is `done` only when the main session says so after the second thread

#### Scenario: Too early
- **GIVEN** a run whose thread failed, or that has no thread
- **WHEN** the main session says done, and says it again when asked
- **THEN** the task is `failed` and not `done`

#### Scenario: No clear end
- **WHEN** done is said too early, or nothing works and there is no word about the run
- **THEN** the console SHALL ask once, then end the run as `failed` with `unclear`

### Requirement: CON-591 Only the owner archives and removes
A done task SHALL stay in the list until the owner archives it. Nothing SHALL archive, remove or reopen it by itself. Archive SHALL be available for any unlocked task. The task shows under Archive and returns to the list when the owner chooses a manual status. Every task that is not at work SHALL be deletable, after a question. Deleting SHALL leave the chats and threads of its runs alone.

#### Scenario: Done and kept
- **WHEN** a task is done and the console restarts
- **THEN** it is in the list, not archived

#### Scenario: Not done
- **WHEN** the owner selects Archive on an idle task in progress
- **THEN** it appears under Archive with its history intact

#### Scenario: Locked
- **WHEN** archiving or deleting a task at work or being rewritten is asked for
- **THEN** it is refused with 409

#### Scenario: Back from the archive
- **GIVEN** an archived task
- **WHEN** the owner sets it to To do
- **THEN** it is in the list again

### Requirement: CON-592 The list is a todo list
The list SHALL have one row per task: a check box with the task's name, then its title and a native status picker without an arrow. Pressing the check box SHALL set Done, or To do again, at once, keep the list and the row where they are, and never open the task; pressing the title SHALL open it. The tasks that are not done SHALL come first, newest first, then the done ones, ticked and muted. The check box of a task at work SHALL be off and say why.

#### Scenario: One of each
- **GIVEN** a task to do, a queued, a running, an asking, a failed and a done task
- **WHEN** the owner opens Tasks
- **THEN** each has its status and any active run or failure has a separate word and icon, with only the manually done one ticked and last

#### Scenario: Tick
- **GIVEN** two tasks in the list
- **WHEN** the owner presses the circle of the first
- **THEN** it is ticked and muted in its place, the list still shows, and nothing opened
- **AND** pressing it again makes it to do

#### Scenario: Refused
- **WHEN** the console does not take the tick
- **THEN** the circle goes back and the page says so

#### Scenario: Small details
- **WHEN** a task has any of the state of a run, a project or files
- **THEN** its row SHALL show only those, the state as a word with an icon and the files as their number

#### Scenario: Search and filters
- **WHEN** the owner looks for a task
- **THEN** the list SHALL have a search in titles and descriptions and the filters All, To do, In progress and Done, and Archive when something is archived

#### Scenario: Empty
- **WHEN** there is no task
- **THEN** the list SHALL say what it is for and keep the bottom composer available

### Requirement: CON-593 The task page has a title, a description and a status
The task list and details SHALL use one console composer at the bottom above navigation, with attachment and dictation controls and no model or chat tools. The list SHALL use + to add a title and optional files in place. Details SHALL show a title and a single description as text. Pressing the title, the whole description or its top corner pencil SHALL load the corresponding words into the bottom composer. It SHALL show the field being edited, a cross to cancel and a check to save. The page SHALL show a project picker, one Rewrite or Undo icon and a menu with Run and Delete. Both menu actions SHALL ask first.

#### Scenario: Successive titles
- **WHEN** the owner adds twenty titles in sequence
- **THEN** twenty separate tasks appear exactly once, with focus in the composer on the list after each add

#### Scenario: Title only
- **WHEN** the owner types a title in the list and presses +
- **THEN** one task appears with that title and an empty description

#### Scenario: New task
- **WHEN** the owner attaches photos and files and adds a title
- **THEN** the files belong only to that task and the list stays open for the next title

#### Scenario: No title
- **WHEN** the owner enters only spaces
- **THEN** the add button is disabled and no task is sent

#### Scenario: Not added yet
- **WHEN** the owner leaves the list with a title and uploaded files and comes back
- **THEN** the title and files are still in the composer

#### Scenario: Dictate
- **WHEN** the owner presses the microphone and speaks a title
- **THEN** the words appear live in the list composer

#### Scenario: No connection
- **WHEN** an add loses its reply and the owner retries
- **THEN** the title and attachments survive until acknowledged and the same request makes only one task

#### Scenario: Edit and cancel
- **WHEN** the owner taps the title, types a change and cancels
- **THEN** the displayed title stays unchanged and no edit was sent

#### Scenario: Empty description
- **WHEN** the owner taps the empty description and dictates words
- **THEN** the words appear live in the bottom composer and the check saves the single description

#### Scenario: First project
- **WHEN** the owner chooses the first project on a task without one
- **THEN** that task alone is linked to it

#### Scenario: Photos and long file names
- **WHEN** a task has several photos and files
- **THEN** a grid of photos and a list of files fit the page, long names are shortened visually and each item opens with download, share where supported and confirmed removal

### Requirement: CON-595 Tasks work for everyone
The list, the page of a task and the run sheet SHALL work at 320px, on a phone in portrait and landscape and on a computer, in Persian (right to left) and English, in both themes, with a keyboard and a screen reader: names on every control, a visible focus, a dialog that keeps the focus and gives it back, Escape to cancel, and a change of state that is said once.

#### Scenario: Keyboard only
- **WHEN** the owner opens a task, presses Run, then Escape
- **THEN** nothing runs, and the focus is on the Run button again

#### Scenario: Phone keyboard
- **WHEN** the keyboard shortens the screen while editing or adding
- **THEN** the writing line and action stay in view above navigation and the content scrolls separately

### Requirement: CON-596 The owner sets the status
The owner SHALL be able to choose To do, In progress, Done, Cancelled or Archive on both screens using a native picker. Archive SHALL keep the manual status underneath (CON-591). A status change SHALL never start or stop work. The server SHALL keep the owner's status independent of a run's state, including after success, failure and withdrawal. Real work and rewrites SHALL still lock changes. Existing tasks SHALL retain their displayed status on upgrade.

#### Scenario: Both ways
- **GIVEN** a task that is to do
- **WHEN** the owner chooses In progress, Done, Cancelled and then To do
- **THEN** each is there on every device and after a restart, and no engine was started

#### Scenario: Two devices
- **GIVEN** a phone and a computer that show the same task
- **WHEN** both set a status at the same time
- **THEN** one succeeds, and the other gets 409 `changed` with the status that won

#### Scenario: A run
- **WHEN** a task marked To do runs and finishes
- **THEN** the task stays To do, locked during the run, with its result and thread links available afterwards

### Requirement: CON-597 An older task opens with all its words
A task that an older console kept as several notes SHALL show them as one description, in their order, with all its files. When its title was made from its first line, that line SHALL be left out of the description only when the title holds the whole line. Opening a task SHALL change nothing in the store, and an older console SHALL still start on the store and find the words of each task.

#### Scenario: Several notes
- **GIVEN** a task of the older console with the notes "Fix the login" and "and its test", a file in each, and the title of its first line
- **WHEN** the owner opens it
- **THEN** its title is "Fix the login", its description is "and its test", and it has both files

#### Scenario: A long first line
- **GIVEN** an older task whose title is only the start of its first line
- **WHEN** the owner opens it
- **THEN** the description has the whole line

#### Scenario: A ready prompt
- **GIVEN** an older task whose ready prompt was in use, with one note added after it
- **WHEN** the owner opens it
- **THEN** its description is the prompt and that note, and Undo brings back the notes the prompt was made from

### Requirement: CON-598 An edit saves by itself and is never lost
The page SHALL save an edit locally as the owner types. The check SHALL commit the title or description to the console and the cross SHALL cancel the edit. The page SHALL save project, status and attachment changes without sending unconfirmed words. It SHALL keep separate drafts across navigation and reloads, retain unacknowledged changes, and never overwrite a conflicting description without asking.

#### Scenario: Reload
- **WHEN** the owner edits a description and reloads before pressing the check
- **THEN** the draft is still there and no new words were sent

#### Scenario: No connection
- **WHEN** a save fails
- **THEN** the page says so and keeps the words to retry when connected

#### Scenario: Changed on two devices
- **GIVEN** a description typed on the phone that is not saved yet
- **WHEN** the computer saved another one
- **THEN** the phone shows its own words and asks before replacing either text

#### Scenario: Work starts while editing
- **WHEN** a real run starts before the edit is saved
- **THEN** the draft waits on the device until the lock clears
