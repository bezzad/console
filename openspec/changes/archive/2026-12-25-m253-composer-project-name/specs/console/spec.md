## ADDED Requirements

### Requirement: CON-220 The message box names the project
In a project's main chat (and a new chat of a project) the message box SHALL say "Message to <name> project…", in
Persian «پیام به پروژه‌ی <name>…», with the project's real name isolated in its own direction. A thread SHALL keep
"Message this thread…" and a general chat "Ask Dalan anything…". No text the owner sees (placeholders, notes, toasts,
tooltips, labels) SHALL say "parent session": it is the project's main chat («گفت‌وگوی اصلی پروژه»).

#### Scenario: The Dalan project
- **WHEN** the owner opens the main chat of the project Dalan
- **THEN** the box says "Message to Dalan project…", in Persian «پیام به پروژه‌ی Dalan…»

#### Scenario: Models
- **WHEN** the owner opens Settings → Models
- **THEN** its first part is "Main chat defaults" and no line says "parent session"

### Requirement: CON-221 Copy only on code
As in the approved prototype, Copy SHALL be only on a code block, inside the code area (CON-30). An answer SHALL have no
Copy button under it. The compact line (CON-99) SHALL be plain muted text with the prototype's line database icon,
never a button and never a glyph that looks like one.

#### Scenario: An answer, a code block and a compact
- **GIVEN** a chat with a plain answer, an answer with a code block and a "Chat compacted" line
- **WHEN** the owner opens it on a phone
- **THEN** the only Copy is in the code block's head, and the compact line has its database icon and no button

## MODIFIED Requirements

### Requirement: CON-121 Defaults for the main session and for threads
⚙︎ Settings → Models SHALL have two parts, Main chat defaults (the permissions of new sessions) and Child threads (the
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

### Requirement: CON-181 The Chat tab holds general chats
As in the approved design, the Chat tab SHALL list general chats, never a project's main session or a thread. New chat
SHALL sit at the bottom of the column and start a chat of no project in the console's own chats folder (only this user,
outside the console folder), with no project to pick, "General chat" under its title, no project gear and "Ask Dalan
anything…" in its box. In Persian the tab is «گفت‌وگو».

#### Scenario: New chat
- **WHEN** the owner presses New chat at the bottom of the Chat tab's column
- **THEN** a chat opens in the chats folder with no project, "General chat" under its title and no project gear
- **AND** a project's main chat's box says "Message to ArcaneBot project…" (CON-220), a thread's "Message this thread…"

#### Scenario: The main session is not in the Chat tab
- **GIVEN** a project whose main session is A
- **WHEN** the Chat tab lists the chats
- **THEN** A is not listed, and opening the project in the Projects tab opens A

### Requirement: CON-183 General and Models as the approved design
Settings → General's Workspace SHALL hold "Project details" with a small Manage project button, which opens that project
in Projects (the new project form when there is none), then "Terminal access". There SHALL be no Chat page: its parts
SHALL be in Models as "Main chat defaults" (permissions) and "Child threads", and `#settings/chat` SHALL open Models. The
menu SHALL use the design's icons.

#### Scenario: Manage project
- **WHEN** the owner presses Manage project in General
- **THEN** Settings → Projects opens at the selected project

### Requirement: CON-186 Chat messages as the approved design
The first message of each turn SHALL have a heading: a round user mark or a "D" tile, "You" or "Dalan", and its hour. The
user's words SHALL sit in a framed box and answers SHALL be indented under the heading (not on a phone), in one centred
column. Copy SHALL be only on code blocks (CON-221), never under an answer.

#### Scenario: A turn
- **WHEN** the owner sends a message and the answer comes
- **THEN** "You" with the hour heads the framed message, "Dalan" with the hour heads the answer, and no Copy sits under it
