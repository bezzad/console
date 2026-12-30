## RENAMED Requirements

- FROM: `### Requirement: CON-576 Adding content runs no AI`
- TO: `### Requirement: CON-576 Writing a task runs no AI`
- FROM: `### Requirement: CON-581 The prompt replaces the view, not the text`
- TO: `### Requirement: CON-581 A rewrite can be undone`
- FROM: `### Requirement: CON-586 A task at work or done is locked`
- TO: `### Requirement: CON-586 A task at work is locked`
- FROM: `### Requirement: CON-591 Only the owner archives`
- TO: `### Requirement: CON-591 Only the owner archives and removes`
- FROM: `### Requirement: CON-592 The list says what each task needs`
- TO: `### Requirement: CON-592 The list is a todo list`
- FROM: `### Requirement: CON-593 The task page has the chat's message box`
- TO: `### Requirement: CON-593 The task page has a title, a description and a status`

## ADDED Requirements

### Requirement: CON-596 The owner sets the status
A task SHALL have one status: To do, In progress or Done. The owner SHALL be able to set each of them at any time, also back from Done, in the list and on the task's page, except while a run of it is at work. A status set by hand SHALL never start, stop or make a run. A run SHALL make the status In progress while it is at work and Done at its real end (CON-588); a run that did not finish or was taken out of the line SHALL give back the status from before it.

#### Scenario: Both ways
- **GIVEN** a task that is to do
- **WHEN** the owner sets In progress, then Done, then To do
- **THEN** each is there on every device and after a restart, and no engine was started

#### Scenario: Two devices
- **GIVEN** a phone and a computer that show the same task
- **WHEN** both set a status at the same time
- **THEN** one succeeds, and the other gets 409 `changed` with the status that won

#### Scenario: A run
- **GIVEN** a task In progress
- **WHEN** it runs, and the run is cut off by a restart
- **THEN** it was In progress and locked while it ran, and is In progress and free after it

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
- **THEN** its description is the prompt and that note, and Previous text brings back the notes the prompt was made from

### Requirement: CON-598 An edit saves by itself and is never lost
The page of a task SHALL save a changed title, description, status, project and files by itself, and SHALL say whether they are saved. What is not saved yet SHALL stay on the device, also after a reload, and SHALL be sent when the console answers again. When the description was changed on another device meanwhile, the page SHALL keep both texts and ask which one stays. When a run starts meanwhile, the words SHALL wait until it is over.

#### Scenario: Reload
- **WHEN** the owner changes the description and reloads the page at once
- **THEN** the new words are there and are saved

#### Scenario: No connection
- **WHEN** the console does not answer
- **THEN** the page says the change is not saved yet, keeps it, and saves it when the console answers

#### Scenario: Changed on two devices
- **GIVEN** a description typed on the phone that is not saved yet
- **WHEN** the computer saved another one
- **THEN** the phone shows its own words and asks; no text goes before the owner chose

## MODIFIED Requirements

### Requirement: CON-575 A task is kept on the server
A task SHALL have one title, one description that may be empty, and one status (CON-596), and SHALL be kept in the console's sealed store, the same on every device and after a restart. The store's version SHALL stay the same. The title SHALL be written by the owner, be needed, and never be copied into the description.

#### Scenario: Restart
- **GIVEN** a task with a title, a description, a status and a project
- **WHEN** the console stops at once and starts again
- **THEN** `GET /api/task` gives the same title, description, status, project and `rev`

#### Scenario: An older console
- **GIVEN** a store with tasks
- **WHEN** a console that knows no tasks changes a setting in it
- **THEN** the tasks are still there for the newer one

#### Scenario: Only a title
- **WHEN** the owner adds a task with the title "Fix the login" and no description
- **THEN** its description is empty

### Requirement: CON-576 Writing a task runs no AI
Making a task and changing it SHALL start no engine, open no session and send no message. The same new task sent twice SHALL be one task.

#### Scenario: Only kept
- **WHEN** the owner makes a task, then changes its title, description and status
- **THEN** no engine was started

#### Scenario: Sent again
- **GIVEN** a new task whose answer was lost on the way
- **WHEN** the page sends the same request again
- **THEN** there is one task

### Requirement: CON-577 A task keeps its files
A task SHALL take the files of the console's upload (CON-304, CON-381), at most `task_files_max` (30), each with a number that never changes. A file SHALL belong to one task. It SHALL stay while the task has it, whatever the store's age and size limits say, and go when it is taken out of the task or the task goes, unless a chat has it too.

#### Scenario: Not cleaned up
- **GIVEN** a task with `plan.txt` and an old file of no chat
- **WHEN** `files_keep_days` cleans the store
- **THEN** the old file is gone and `plan.txt` still downloads

#### Scenario: Another task
- **WHEN** a second task names a file of the first one, or an id that does not exist
- **THEN** it is refused and nothing changes

### Requirement: CON-579 No change is lost to another device
Each task SHALL have a revision `rev` that grows with every change. A change that names an older `rev` SHALL be refused with 409 `changed` and the task as it is now. The limits `tasks_max` (500), `task_title_max` (120), `task_text_max` (100000 characters of a description) and `task_files_max` SHALL be settings; more SHALL be refused with 400 and never cut.

#### Scenario: Two devices
- **GIVEN** a phone and a computer that show the same task
- **WHEN** both change its title at the same time
- **THEN** one succeeds, and the other gets 409 with the title that won

### Requirement: CON-580 A rewrite only writes
"Rewrite with AI" SHALL be one text-only run (CON-510) that gets the task's title, its description and its files, and writes a new description. It SHALL never run the task, use a tool, or make a session, a thread or a run. It SHALL need a description or a file. While it runs the task SHALL take no change and no run; the owner SHALL be able to cancel it. When it does not finish the task SHALL stay as it was.

#### Scenario: Everything is read
- **GIVEN** a task with a description, a photo and `notes.txt`
- **WHEN** the owner presses Rewrite with AI
- **THEN** one engine run without tools gets the title, the description, the photo and the words of `notes.txt`
- **AND** the project's main session hears nothing, and the list of sessions is the same

#### Scenario: What it reads of a file
- **WHEN** a task has a photo, a text file of at most `task_rewrite_file_kb` (200) and a film
- **THEN** the engine gets the photo as a picture, the words of the text file, and only the name, type and size of the film

#### Scenario: Not finished
- **WHEN** it fails, is cancelled, takes longer than `task_rewrite_timeout` (180 s), or the console restarts
- **THEN** the task has its description and files as before

#### Scenario: Limit
- **WHEN** the engine answers that the account is full
- **THEN** the task has its old description, `rewrite_error` is `limit`, and it can be edited

### Requirement: CON-581 A rewrite can be undone
A finished rewrite SHALL change the description itself, never the title or the files. The description from before it SHALL be kept, and one press SHALL bring it back word for word; the text it replaces SHALL be kept in the same way. A second rewrite of a text that the owner did not change SHALL still keep the owner's own text.

#### Scenario: Restore
- **GIVEN** a task whose description was rewritten twice
- **WHEN** the owner presses Previous text
- **THEN** the owner's own description is back, word for word, and the files are the same

#### Scenario: A file the AI forgot
- **GIVEN** a task with two files
- **WHEN** the AI's text names none of them
- **THEN** the task still has both, and a run sends both

#### Scenario: Edited after the rewrite
- **GIVEN** a rewritten description that the owner then changed
- **WHEN** the owner presses Previous text twice
- **THEN** the own text shows after the first press, and the changed one after the second

### Requirement: CON-582 Run needs a project and a yes
Run SHALL be off until the task is linked to an existing project that has a main session, and on a done task. A request to run SHALL name that same project and carry the owner's confirmation; without them it SHALL be refused and change nothing. A run SHALL never choose or link a project, or make a main session. The page SHALL ask first, naming the task and the project.

#### Scenario: No project
- **GIVEN** a task without a project
- **WHEN** a run is asked for, also when the request itself names a project
- **THEN** it is refused with `no_project`, and the task still has no project

#### Scenario: Not confirmed
- **WHEN** a run is asked for without `confirm`
- **THEN** it is refused with 400 and nothing is sent

#### Scenario: Done
- **WHEN** a run of a done task is asked for
- **THEN** it is refused with `done`, and runs after the owner set it back to To do

### Requirement: CON-585 The main session does it, through threads
A run SHALL send the task once to the existing main session of its project: its title, its description and its files, each once, in that chat, marked as a task of the list. The main session SHALL hand the work to real threads of the project (CON-122). The console SHALL link to the run the threads that name it or are made in the turn that starts it, and no other thread.

#### Scenario: Handed over
- **GIVEN** a task with a file, linked to `work`
- **WHEN** it runs
- **THEN** the main session of `work` gets the title, the description and a path it can read the file from
- **AND** the thread it makes is a thread of that session and is listed in the run

#### Scenario: Only a title
- **WHEN** a task without a description runs
- **THEN** the main session gets the title once, and is told that there is no description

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
- **GIVEN** a task that a run made done
- **WHEN** the owner changes its title, its description and its status
- **THEN** each change is kept, and the result of the run stays

### Requirement: CON-588 Done means done
A run SHALL make its task `done` only when its main session says this run is done, at least one thread is linked, and the last task of every linked thread is done (CON-478). Words without the marker, the marker of another run or session, a done thread alone, or a done said while a linked thread works SHALL not count. When done is said too early, or nothing works and there is no word about the run, the console SHALL ask once, then end the run as `failed` with `unclear`. This rule is about runs; the owner's own tick is CON-596.

#### Scenario: All of it
- **GIVEN** a run with one done thread
- **WHEN** the main session says the run is done
- **THEN** the task is `done` with a check

#### Scenario: Said while a thread works
- **GIVEN** a main session that hands out a first part and says done in the same answer
- **WHEN** the first thread is done and the main session hands out a second part
- **THEN** the task is still `running`, and is `done` only when the main session says so after the second thread

#### Scenario: Too early
- **GIVEN** a run whose thread failed, or that has no thread
- **WHEN** the main session says done, and says it again when asked
- **THEN** the task is `failed` and not `done`

### Requirement: CON-591 Only the owner archives and removes
A done task SHALL stay in the list until the owner archives it. Nothing SHALL archive, remove or reopen it by itself. Only a done task SHALL be archived; it shows under the filter Archive, and comes back when its status is set to To do or In progress. Every task that is not at work SHALL be deletable, after a question. Deleting SHALL leave the chats and threads of its runs alone.

#### Scenario: Done and kept
- **WHEN** a task is done and the console restarts
- **THEN** it is in the list, not archived

#### Scenario: Not done
- **WHEN** archiving a task that is to do, in progress or at work, or deleting one at work, is asked for
- **THEN** it is refused with 409

#### Scenario: Back from the archive
- **GIVEN** an archived task
- **WHEN** the owner sets it to To do
- **THEN** it is in the list again

### Requirement: CON-592 The list is a todo list
The list SHALL have one row per task: a check box with the task's name, then its title. Pressing the check box SHALL set Done, or To do again, at once, keep the list and the row where they are, and never open the task; pressing the rest of the row SHALL open it. The tasks that are not done SHALL come first, newest first, then the done ones, ticked and muted. A row SHALL have small details only when there are any: In progress, the state of a run as a word with an icon, the project, the number of files. The check box of a task at work SHALL be off and say why. The list SHALL have a search in titles and descriptions and the filters All, To do, In progress and Done, and Archive when something is archived. An empty list SHALL say what it is for and have a "New task" button.

#### Scenario: One of each
- **GIVEN** a task to do, a queued, a running, an asking, a failed and a done task
- **WHEN** the owner opens Tasks
- **THEN** each has its own word and icon, the one to do has none, and only the done one is ticked and is last

#### Scenario: Tick
- **GIVEN** two tasks in the list
- **WHEN** the owner presses the circle of the first
- **THEN** it is ticked and muted in its place, the list still shows, and nothing opened
- **AND** pressing it again makes it to do

#### Scenario: Refused
- **WHEN** the console does not take the tick
- **THEN** the circle goes back and the page says so

### Requirement: CON-593 The task page has a title, a description and a status
The page of a task SHALL have one field for the title, a visible choice of the status with its three values, and one field for the description that grows with its text, takes dictation on this device with words that appear live (CON-547), and may be empty. Files, project, Rewrite with AI and Run SHALL come after them, and SHALL be quieter. There SHALL be no list of notes and no message box. "New task" SHALL open the same page empty, with the focus on the title and one main button Add; without a title it SHALL say that a title is needed. After Add the task SHALL be in the list once. What is typed for a new task SHALL stay on the device until it is added.

#### Scenario: Title only
- **WHEN** the owner presses New task, writes a title and presses Add
- **THEN** the list has the task once, and its page shows the title once and an empty description

#### Scenario: Dictate
- **WHEN** the owner presses the microphone on a task and speaks
- **THEN** the words appear in the description while speaking

#### Scenario: No connection
- **WHEN** Add fails
- **THEN** the title, the description and the files stay on the page, and pressing Add again makes one task
