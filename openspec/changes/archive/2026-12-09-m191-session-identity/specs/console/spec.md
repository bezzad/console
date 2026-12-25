## ADDED Requirements

### Requirement: CON-136 A session's title is set once
A session's title SHALL be set once, when it starts: Claude Code's first title of it, else the console's one short
title from its first message. A compact, an account switch, a carry (CON-101), a thread, a model change, a resume or a
new session id SHALL NOT change it. Only `/rename <name>` typed in the chat SHALL change it: the console writes Claude
Code's own `custom-title` line, sends nothing to the AI and shows the new title at once.

#### Scenario: Carried after a limit
- **GIVEN** a session titled "Fix the login page"
- **WHEN** its account hits the limit and the chat is carried to another account as text
- **THEN** the session is listed once, still as "Fix the login page"

#### Scenario: Rename
- **GIVEN** an open chat
- **WHEN** the owner sends `/rename Login work`
- **THEN** the title becomes "Login work" on the chat and the Sessions page, and nothing is sent to Claude

### Requirement: CON-137 A carried session is one session
A session carried to new ids (CON-101) SHALL be one session: the title of its first id (CON-136), and a console message
(a thread's report, a new task) or an open of one of its old ids SHALL go to its newest id, never to an old copy that
knows nothing newer.

#### Scenario: A report after a carry
- **GIVEN** a main session carried to a new id, its chat closed
- **WHEN** its thread ends and the console tells the main session
- **THEN** the newest id is opened and told, not the old one

### Requirement: CON-138 A limit or error notice is not chat content
A usage-limit or API error message from Claude (Claude Code's `<synthetic>` message, `isApiErrorMessage`) SHALL be a
notice: the chat and its history show it as one red note, never as Claude's answer. It SHALL NOT be a turn's reply, a
thread's result, a part of a carried text (CON-101) or of the other engine's context. A console `/compact` SHALL tell
Claude to leave such notices out of its summary. A limit notice SHALL mark the chat limited (CON-98).

#### Scenario: Limit hit
- **GIVEN** a chat
- **WHEN** Claude says "You've hit your 5-hour limit · resets 10:10pm (Asia/Tehran)"
- **THEN** the chat shows it as a red note, and the chat is limited
- **AND** a carry of the chat to another account leaves the text out

### Requirement: CON-139 A thread stopped by the limit says so
A thread whose turn ends on the usage limit SHALL be in the state `limited` with its reset time: its card says
"Usage limit · resets 14:30". Its main session SHALL NOT be sent the limit text as the thread's reply, and the thread
list in a compact or a carry SHALL say it only stopped. A thread that ends on another error SHALL tell its main
session only a real reply it gave in that turn.

#### Scenario: Thread limit
- **GIVEN** a thread working on an account
- **WHEN** the account hits its limit
- **THEN** its card says "Usage limit · resets 14:30"
- **AND** the main session gets no message with the limit text
