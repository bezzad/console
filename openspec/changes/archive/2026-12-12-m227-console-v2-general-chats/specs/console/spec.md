## ADDED Requirements

### Requirement: CON-181 The Chat tab holds general chats
As in the approved design, the Chat tab SHALL list general chats, never a project's main session or a thread. New chat
SHALL sit under the list and start a chat of no project in the console's own chats folder (only this user, outside the
console folder), with no project to pick, "General chat" under its title, no project gear and "Ask Dalan anything…" in
its box. In Persian the tab is «گفت‌وگو».

#### Scenario: New chat
- **WHEN** the owner presses New chat under the Chat tab's list
- **THEN** a chat opens in the chats folder with no project, "General chat" under its title and no project gear
- **AND** a main session's box says "Message the parent session…", a thread's "Message this thread…"

#### Scenario: The main session is not in the Chat tab
- **GIVEN** a project whose main session is A
- **WHEN** the Chat tab lists the chats
- **THEN** A is not listed, and opening the project in the Projects tab opens A

## MODIFIED Requirements

### Requirement: CON-17 AI chat in a project
The console SHALL run Claude by its stream-json protocol only in the folders of a project the owner names with `dalan console projects add`, or in the console's own general chats folder (CON-181); a session outside them SHALL be refused, and a missing folder or `/` SHALL not be a project folder.

#### Scenario: Outside
- **WHEN** the page opens a session whose folder is in no project
- **THEN** it gets an error and no Claude starts

### Requirement: CON-122 The main session hands tasks to threads
With `threads` on, a Claude chat of a project that is not a thread SHALL be told it is the orchestrator (a general chat never is, CON-181): it talks, and hands each
real task to a thread by a line `[[console:thread]] {"title": "...", "task": "..."}`. The console SHALL take the line
out and start a new session in the chat's folder, on its account and the thread defaults, the task its first message.
A task with the title of a thread of the same chat SHALL go to that thread.

#### Scenario: A new thread
- **GIVEN** threads are on and an open chat in project `work`
- **WHEN** its answer has `[[console:thread]] {"title": "Fix login", "task": "fix the login page"}`
- **THEN** the reply is shown without the line, and a new session starts in the same folder with the task
- **AND** the thread is listed under the chat with the title `Fix login`

#### Scenario: The same thread
- **GIVEN** the chat has the thread `Fix login`
- **WHEN** a later answer hands a task titled `Fix login`
- **THEN** the task goes to that thread and no new session starts

#### Scenario: Off
- **GIVEN** `threads` is off
- **THEN** the system prompt has no orchestrator rule and the marker starts nothing

#### Scenario: A general chat
- **GIVEN** threads are on and a general chat of the Chat tab
- **THEN** its system prompt has no orchestrator rule and the marker starts nothing
