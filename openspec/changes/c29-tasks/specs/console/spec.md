## ADDED Requirements

### Requirement: CON-574 Tasks is a place of its own
The console SHALL have a place named "Tasks" («کارها») with two routes: `#tasks`, the list, and `#tasks/<id>`, one task. Its tab SHALL be current on both. Back SHALL go from a task to the list. A route of a task that is gone SHALL show the list.

#### Scenario: Open and back
- **GIVEN** a task in the list on a phone
- **WHEN** the owner opens it and goes back
- **THEN** the address is `#tasks/<id>`, then `#tasks`, and the Tasks tab is current all the time

### Requirement: CON-575 A task is kept on the server
A task SHALL have a title and an ordered list of entries, and SHALL be kept in the console's sealed store, the same on every device and after a restart. The store's version SHALL stay the same. An empty title SHALL be taken from the first words of the text, or the first file's name, until the owner writes one.

#### Scenario: Restart
- **GIVEN** a task with a title, two entries and a project
- **WHEN** the console stops at once and starts again
- **THEN** `GET /api/task` gives the same title, entries, project and `rev`

#### Scenario: An older console
- **GIVEN** a store with tasks
- **WHEN** a console that knows no tasks changes a setting in it
- **THEN** the tasks are still there for the newer one

### Requirement: CON-576 Adding content runs no AI
Making a task and adding, changing or removing an entry SHALL start no engine, open no session and send no message. The same entry sent twice SHALL be one entry.

#### Scenario: Only kept
- **WHEN** the owner makes a task with "Fix the login" and adds "and its test"
- **THEN** it has two entries in that order, and no engine was started

#### Scenario: Sent again
- **GIVEN** a new task whose answer was lost on the way
- **WHEN** the page sends the same request again
- **THEN** there is one task with one entry

### Requirement: CON-577 A task keeps its files
An entry SHALL take the files of the console's upload (CON-304, CON-381), at most `task_files_max` (30) in one task, each with a number that never changes. A file SHALL belong to one task. It SHALL stay while the task exists, whatever the store's age and size limits say, and go with the task unless a chat has it too.

#### Scenario: Not cleaned up
- **GIVEN** a task with `plan.txt` and an old file of no chat
- **WHEN** `files_keep_days` cleans the store
- **THEN** the old file is gone and `plan.txt` still downloads

#### Scenario: Another task
- **WHEN** a second task names a file of the first one, or an id that does not exist
- **THEN** it is refused and nothing changes

### Requirement: CON-578 The project is optional while drafting
A task SHALL be made and edited without a project. The owner SHALL link, change or remove an existing project of the console; an unknown or archived one SHALL be refused. When a linked project is renamed the task SHALL follow it. When it is removed the task SHALL stay and not be runnable.

#### Scenario: Link later
- **GIVEN** a task without a project
- **WHEN** the owner links the project `work`
- **THEN** the task has it, and nothing was started

#### Scenario: Project removed
- **GIVEN** a task linked to `work`
- **WHEN** `work` is removed from the console
- **THEN** the task and its content stay, and `can_run` is `project_gone`

### Requirement: CON-579 No change is lost to another device
Each task SHALL have a revision `rev` that grows with every change. A change that names an older `rev` SHALL be refused with 409 `changed` and the task as it is now. The limits `tasks_max` (500), `task_title_max` (120), `task_text_max` (100000 characters in one task) and `task_files_max` SHALL be settings; more SHALL be refused with 400 and never cut.

#### Scenario: Two devices
- **GIVEN** a phone and a computer that show the same task
- **WHEN** both change its title at the same time
- **THEN** one succeeds, and the other gets 409 with the title that won

### Requirement: CON-580 A rewrite only writes
"Rewrite with AI" SHALL be one text-only run (CON-510) that gets the task's visible text and its files, and makes one prompt. It SHALL never run the task, use a tool, or make a session, a thread or a run. While it runs the task SHALL take no change and no run; the owner SHALL be able to cancel it. When it does not finish the task SHALL stay as it was.

#### Scenario: Everything is read
- **GIVEN** a task with two entries, a photo and `notes.txt`
- **WHEN** the owner presses Rewrite with AI
- **THEN** one engine run without tools gets both texts, the photo and the words of `notes.txt`
- **AND** the project's main session hears nothing, and the list of sessions is the same

#### Scenario: What it reads of a file
- **WHEN** a task has a photo, a text file of at most `task_rewrite_file_kb` (200) and a film
- **THEN** the engine gets the photo as a picture, the words of the text file, and only the name, type and size of the film

#### Scenario: Not finished
- **WHEN** it fails, is cancelled, takes longer than `task_rewrite_timeout` (180 s), or the console restarts
- **THEN** the task has its text and files as before, and no prompt

#### Scenario: Limit
- **WHEN** the engine answers that the account is full
- **THEN** the task has its old text, `rewrite_error` is `limit`, and it can be edited

### Requirement: CON-581 The prompt replaces the view, not the text
The result SHALL be saved as the task's one editable prompt, shown and run in place of the entries it was made from. Those entries and their files SHALL be kept unchanged, and the owner SHALL be able to read and restore them. Every file of the task SHALL still be named in the prompt by its number. Entries added later SHALL be shown and run after the prompt.

#### Scenario: Restore
- **GIVEN** a task with a prompt
- **WHEN** the owner presses Restore
- **THEN** the entries show and run again, word for word, with their files

#### Scenario: A file the AI forgot
- **GIVEN** a task with files 1 and 2
- **WHEN** the AI's text names file 1 and a file 9
- **THEN** the saved prompt names files 1 and 2, and no file 9

### Requirement: CON-582 Run needs a project and a yes
Run SHALL be off until the task is linked to an existing project that has a main session, and has content. A request to run SHALL name that same project and carry the owner's confirmation; without them it SHALL be refused and change nothing. A run SHALL never choose or link a project, or make a main session. The page SHALL ask first, naming the task and the project.

#### Scenario: No project
- **GIVEN** a task without a project
- **WHEN** a run is asked for, also when the request itself names a project
- **THEN** it is refused with `no_project`, and the task still has no project

#### Scenario: Not confirmed
- **WHEN** a run is asked for without `confirm`
- **THEN** it is refused with 400 and nothing is sent

### Requirement: CON-583 One press is one run
A press SHALL start at most one run, also when its request is sent again, comes from two devices at once, or the console restarts. A task SHALL have at most one run that is not over. A message whose delivery is not known SHALL never be sent again by itself.

#### Scenario: Eight at once
- **WHEN** eight devices press Run on one task at the same time
- **THEN** one run is made, seven get 409, and the main session gets the task once

#### Scenario: The same press again
- **WHEN** the same press is sent twice
- **THEN** both answers name the same run

### Requirement: CON-584 Runs of a project wait in line
A project SHALL do one task at a time, in the order of the presses. A run SHALL be `queued` until the project's main session is free and no earlier run of the project is open, and SHALL say why it waits. It SHALL start by itself, also after a restart. The owner SHALL be able to take a queued run out of the line: the task is then a draft again.

#### Scenario: Second task
- **GIVEN** a task of `work` that runs
- **WHEN** the owner runs a second one of `work`
- **THEN** it is `queued` with one task ahead, and starts when the first is over

#### Scenario: Take it out
- **GIVEN** a queued task
- **WHEN** the owner takes it out
- **THEN** it can be edited, and is never sent

### Requirement: CON-585 The main session does it, through threads
A run SHALL send the task once to the existing main session of its project: its visible text and its files, in that chat, marked as a task of the list. The main session SHALL hand the work to real threads of the project (CON-122). The console SHALL link to the run the threads that name it or are made in the turn that starts it, and no other thread.

#### Scenario: Handed over
- **GIVEN** a task with a file, linked to `work`
- **WHEN** it runs
- **THEN** the main session of `work` gets the text and a path it can read the file from
- **AND** the thread it makes is a thread of that session and is listed in the run

### Requirement: CON-586 A task at work or done is locked
While a task is queued, running or has a question, and for ever after it is done, the server SHALL refuse every change of its title, entries, files, prompt and project, a rewrite and another run, with 409 `locked`. The page SHALL show them read-only.

#### Scenario: Every door
- **GIVEN** a task that is queued, running, has a question or is done
- **WHEN** each changing endpoint is called with the right `rev`
- **THEN** each answers 409 `locked`, and the task is the same as before

### Requirement: CON-587 Running and questions are shown as they are
A task SHALL be `running` from the moment its message is sent until the run is over, also while a linked thread waits for a place, an account's reset or CI. When the main session or a linked thread asks the owner something or waits for a permission, the task SHALL be `question`, with the words and the chat to answer in. It SHALL be `running` again after the answer.

#### Scenario: A question
- **GIVEN** a running task
- **WHEN** its main session asks "Which colour?"
- **THEN** the task is `question` with those words and that session
- **AND** after the owner's answer in that chat it goes on

### Requirement: CON-588 Done means done
A task SHALL be `done` only when its main session says this run is done, at least one thread is linked, and the last task of every linked thread is done (CON-478). Words without the marker, the marker of another run or session, a done thread alone, or a done said while a linked thread works SHALL not count. When done is said too early, or nothing works and there is no word about the run, the console SHALL ask once, then end the run as `failed` with `unclear`.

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

### Requirement: CON-589 What did not finish says so
A run that failed, was stopped or cancelled, or was cut off by a restart SHALL make the task `failed` with a reason and never `done`. A failed task SHALL keep everything, be editable, and run again as a new run after a new confirmation. Nothing SHALL run it again by itself. News of an older run SHALL not change the task. A new run SHALL be refused while a thread of an older run still works.

#### Scenario: Killed in the middle
- **GIVEN** a running task
- **WHEN** the console is killed and starts again
- **THEN** the task is `failed` with `interrupted`, and its message was sent once

#### Scenario: Stopped by the owner
- **WHEN** the owner stops the main session's turn with no thread at work
- **THEN** the task is `failed` with `stopped`, and can be edited and run again

### Requirement: CON-590 The result stays, read-only
A run SHALL keep its result: the main session's last words about it (`task_result_max`, 20000 characters), its times, its threads with their state, and their pull requests. It SHALL be readable after the task is archived or its sessions are gone, and have buttons to the main session and to each thread that still exist. No endpoint SHALL change it.

#### Scenario: Look later
- **GIVEN** a done task
- **WHEN** the console restarts and the owner opens the task
- **THEN** the result, the time and the threads are there, and a thread opens in its project

### Requirement: CON-591 Only the owner archives
A done task SHALL stay in the list until the owner archives it. Nothing SHALL archive, remove or reopen it by itself. Only a done task SHALL be archived; an archived one SHALL stay readable and locked under the filter Archived, and only then be deletable. A draft or a failed task SHALL be deletable, after a question. Deleting SHALL leave the chats and threads of its runs alone.

#### Scenario: Done and kept
- **WHEN** a task is done and the console restarts
- **THEN** it is in the list, not archived

#### Scenario: Not done
- **WHEN** archiving a draft, a running or a failed task, or deleting a done one that is not archived, is asked for
- **THEN** it is refused with 409

### Requirement: CON-592 The list says what each task needs
The list SHALL show the tasks in groups: Needs you, Running, To do, Done, newest first in each, with a search in titles and text and the filters All, To do, Running, Done and Archived. Each row SHALL have its title, its project and its state as a word with an icon, never a colour alone; a done one a check. A row that can run SHALL have the lightning button; without a project the button SHALL be off and say why. An empty list SHALL say what a task is and have a "New task" button.

#### Scenario: One of each
- **GIVEN** a draft, a queued, a running, an asking, a failed and a done task
- **WHEN** the owner opens Tasks
- **THEN** each is in its group with its own word and icon, and only the done one has the check

### Requirement: CON-593 The task page has the chat's message box
The page of a task SHALL write with the chat's own message box: a text that grows, files, photos, paste, drop, the upload's percent and retry, and dictation on this device with words that appear live (CON-547). It SHALL not have a model, an effort, a context or a summarize control. Sending SHALL add an entry and clear the box only after the console took it. A new task SHALL exist only from its first entry. A box that is not sent SHALL be kept on the device per task.

#### Scenario: Dictate
- **WHEN** the owner presses the microphone on a task and speaks
- **THEN** the words appear in the task's box while speaking, and Send adds them as an entry

#### Scenario: No connection
- **WHEN** Send fails
- **THEN** the text and the files stay in the box, and sending again makes one entry

### Requirement: CON-594 Tasks are the owner's
Every endpoint of the tasks SHALL be behind the console's lock, and every change SHALL need the page's own origin and CSRF token. The AI Gateway's port SHALL not have them. The audit log SHALL have the action and the task's id, never its words or file names.

#### Scenario: No way in
- **WHEN** each endpoint is called without the cookie, with a foreign origin, without the CSRF token, or on the gateway's port
- **THEN** each is refused and nothing changes

### Requirement: CON-595 Tasks work for everyone
The list, the page of a task and the run sheet SHALL work at 320px, on a phone and on a computer, in Persian (right to left) and English, in both themes, with a keyboard and a screen reader: names on every control, a visible focus, a dialog that keeps the focus and gives it back, Escape to cancel, and a change of state that is said once.

#### Scenario: Keyboard only
- **WHEN** the owner opens a task, presses Run, then Escape
- **THEN** nothing runs, and the focus is on the Run button again

## MODIFIED Requirements

### Requirement: CON-154 Projects-first navigation with a back stack
The console's navigation SHALL be Projects, Chat, Tasks, Terminal and Settings: a bottom bar on a phone, a dock at the start side
on a computer. Projects SHALL list each project with its active threads and open its main session. Chat SHALL show the
chat list, or the open chat when the list shows. Back (the chat's Back, the browser's back or a swipe from the back edge)
SHALL go thread → main session → the list it was opened from, and settings page → settings list, never to the Terminal.

#### Scenario: Back from a thread
- **GIVEN** a thread opened from its project's main session on a phone
- **WHEN** the owner swipes from the back edge twice
- **THEN** the main session shows, then the projects, and the Terminal never opens

#### Scenario: Settings
- **WHEN** the owner opens a settings page from the Settings tab and swipes back
- **THEN** the settings list shows

#### Scenario: Five places
- **WHEN** the owner opens the console on a 320px phone
- **THEN** the five places are in one row with their names, and Tasks is in the middle

### Requirement: CON-381 The console keeps its own copy of every file of a chat
The console SHALL keep a protected copy of every file in the chat, with its metadata, for download and history. An upload SHALL also have an editable working copy for the agent. Files SHALL survive restarts, engine changes and deletion of their source. The console SHALL remove the oldest files beyond `files_total_mb` (5000) and remove files older than `files_keep_days` (0 = forever), but never a file of a task (CON-577).

#### Scenario: Original deleted
- **GIVEN** an agent attached `report.pdf` from a worktree
- **WHEN** the worktree and the original are deleted and the console restarts
- **THEN** the chat still lists `report.pdf` and it still downloads

#### Scenario: Cap
- **WHEN** the store passes `files_total_mb`
- **THEN** the oldest files go first and the newest stays
