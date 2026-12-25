## MODIFIED Requirements

### Requirement: CON-122 The main session hands tasks to threads
With `threads` on, a Claude chat of a project that is not a thread SHALL be told it is the orchestrator (a general chat never is, CON-181): it talks, and hands each
real task to a thread by a line `[[console:thread]] {"title": "...", "task": "..."}`. The console SHALL take the line
out and start a new session in the chat's folder, on its account and the thread defaults, the task its first message.
A task with the title of a thread of the same chat SHALL go to that thread. The rule SHALL tell the main session to hand
edits, builds, tests and long research to threads and watch them, and to do a task the owner does with it step by step
in the chat (for example: open Kafka and check that the message arrives) itself.

#### Scenario: A new thread
- **GIVEN** threads are on and an open chat in project `work`
- **WHEN** its answer has `[[console:thread]] {"title": "Fix login", "task": "fix the login page"}`
- **THEN** the reply is shown without the line, and a new session starts in the same folder with the task
- **AND** the thread is listed under the chat with the title `Fix login`

#### Scenario: A chat-like task stays with the main session
- **GIVEN** threads are on and the project's main session
- **THEN** its system prompt hands real work to threads and keeps a step-by-step task with the owner in the chat

#### Scenario: The same thread
- **GIVEN** the chat has the thread `Fix login`
- **WHEN** a later answer hands a task titled `Fix login`
- **THEN** the task goes to that thread and no new session starts

#### Scenario: Off
- **GIVEN** `threads` is off
- **THEN** the system prompt still has the orchestrator rule, the marker starts a thread, and threads run one by one (CON-232)

#### Scenario: A general chat
- **GIVEN** threads are on and a general chat of the Chat tab
- **THEN** its system prompt has no orchestrator rule and the marker starts nothing

### Requirement: CON-152 One main session per project
The console SHALL keep one main session per project. Only it SHALL hand tasks to threads. A project chat that the owner
opens new, or writes a message in, SHALL become the project's main session at once, with no question and no note; a
thread never does. A project with none takes its newest console session that has threads, else its newest one. The
home's first message in a project SHALL go to its main session. Older sessions SHALL stay; nothing is deleted.

#### Scenario: Two chats in one project
- **GIVEN** a project whose main session is A
- **WHEN** the owner opens a second chat B of the project
- **THEN** B shows no note and no button, and A is still the main session

#### Scenario: The owner picks another one
- **WHEN** the owner sends a message in B
- **THEN** B is the project's main session (its card shows the badge) and that answer already hands tasks to threads
