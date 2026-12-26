## MODIFIED Requirements

### Requirement: CON-186 Chat messages as the approved design
The first message of each turn SHALL have a heading: a round user mark or a "C" tile, "You" or "Console" (in Persian «کنسول», the same "C" tile), and its hour. The
user's words SHALL sit in a framed box and answers SHALL be indented under the heading (not on a phone), in one centred
column. Copy SHALL be only on code blocks (CON-221), never under an answer.

#### Scenario: A turn
- **WHEN** the owner sends a message and the answer comes
- **THEN** "You" with the hour heads the framed message, "Console" with the hour heads the answer, and no Copy sits under it

### Requirement: CON-220 The message box names the project
In a project's main chat (and a new chat of a project) the message box SHALL say "Message to <name> project…", in
Persian «پیام به پروژه‌ی <name>…», with the project's real name isolated in its own direction. A thread SHALL keep
"Message this thread…" and a general chat "Ask Console anything…". No text the owner sees (placeholders, notes, toasts,
tooltips, labels) SHALL say "parent session": it is the project's main chat («گفت‌وگوی اصلی پروژه»).

#### Scenario: The Dalan project
- **WHEN** the owner opens the main chat of the project Dalan
- **THEN** the box says "Message to Dalan project…", in Persian «پیام به پروژه‌ی Dalan…»

#### Scenario: Models
- **WHEN** the owner opens Settings → Models
- **THEN** its first part is "Main chat defaults" and no line says "parent session"

### Requirement: CON-181 The Chat tab holds general chats
As in the approved design, the Chat tab SHALL list general chats, never a project's main session or a thread. New chat
SHALL sit at the bottom of the column and start a chat of no project in the console's own chats folder (only this user,
outside the console folder), with no project to pick, "General chat" under its title, no project gear and "Ask Console
anything…" in its box. In Persian the tab is «گفت‌وگو».

#### Scenario: New chat
- **WHEN** the owner presses New chat at the bottom of the Chat tab's column
- **THEN** a chat opens in the chats folder with no project, "General chat" under its title and no project gear
- **AND** a project's main chat's box says "Message to ArcaneBot project…" (CON-220), a thread's "Message this thread…"

#### Scenario: The main session is not in the Chat tab
- **GIVEN** a project whose main session is A
- **WHEN** the Chat tab lists the chats
- **THEN** A is not listed, and opening the project in the Projects tab opens A
