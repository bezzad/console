## ADDED Requirements

### Requirement: CON-191 The Chat tab as the approved design
The Chat tab SHALL show Select on its title row, the app filter beside Search, one label "General conversations" over
the cards (pinned, waiting, live, then the rest) and New chat at the bottom of the column. A new general chat SHALL show
the day, the chat icon and "A little room to think" until its first message; its header SHALL have Archive. On a
computer the Chat tab SHALL open a general chat, never a project's.

#### Scenario: One label
- **GIVEN** chats made by the console and by ArcaneBot, and one outside the allowed folders
- **WHEN** the owner opens the Chat tab
- **THEN** one label "General conversations" is over the cards, "Out of access" is last, and no section folds
- **AND** picking ArcaneBot in the filter beside Search lists only ArcaneBot's chats

#### Scenario: A new chat
- **WHEN** the owner presses New chat at the bottom of the column
- **THEN** the chat shows Today, the chat icon and "A little room to think" until the first message

#### Scenario: Back to the Chat tab
- **GIVEN** a computer showing a project's main session
- **WHEN** the owner presses the Chat tab
- **THEN** the general chat last opened opens beside the chat list

## MODIFIED Requirements

### Requirement: CON-126 Threads inside their session
The Sessions tab SHALL list sessions only. A session with threads SHALL have a Threads icon button with their number,
sized like Archive and just before it, that opens a sheet of its threads with their state; a tap opens one.

#### Scenario: A session with two threads
- **GIVEN** a main session with two threads, one working
- **WHEN** the Sessions tab is shown
- **THEN** only the main session has a card, with a Threads button showing 2 just before Archive
- **AND** the button opens a sheet with both threads, and a tap on one opens it

#### Scenario: Home
- **GIVEN** an idle main session whose thread is working
- **WHEN** the home is shown
- **THEN** it lists no session: it is an empty new chat (CON-191), and the thread has no card anywhere but its sheet

### Requirement: CON-175 Chat list cards like the approved prototype
A chat card SHALL show the chat icon (a monitor for a local model), the title, one line of its last prompt (if known),
a coloured state word (Ready, Working, Waiting on you, the usage limit…) with chips for its model, its app and its
project, then its own account and the time of its last use. Pin, Threads and Archive (or Delete) SHALL be small quiet
icon buttons at the bottom end of the card, 36 px on a phone, never covering the last line; what they do SHALL not change.

#### Scenario: A card with a last prompt
- **WHEN** a chat has a last prompt, the account "work" and a project
- **THEN** the card shows its title, the prompt on one line, the state, the model, app and project chips, and "work · time" last

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the card mirrors, the project icon comes before its name, and the page does not scroll sideways on a phone

### Requirement: CON-181 The Chat tab holds general chats
As in the approved design, the Chat tab SHALL list general chats, never a project's main session or a thread. New chat
SHALL sit at the bottom of the column and start a chat of no project in the console's own chats folder (only this user,
outside the console folder), with no project to pick, "General chat" under its title, no project gear and "Ask Dalan
anything…" in its box. In Persian the tab is «گفت‌وگو».

#### Scenario: New chat
- **WHEN** the owner presses New chat at the bottom of the Chat tab's column
- **THEN** a chat opens in the chats folder with no project, "General chat" under its title and no project gear
- **AND** a main session's box says "Message the parent session…", a thread's "Message this thread…"

#### Scenario: The main session is not in the Chat tab
- **GIVEN** a project whose main session is A
- **WHEN** the Chat tab lists the chats
- **THEN** A is not listed, and opening the project in the Projects tab opens A

## REMOVED Requirements

### Requirement: CON-129 Sessions grouped by app, every section folds
**Reason**: the approved design shows one label over all chats; the app filter beside Search picks an app (CON-156, CON-191).
**Migration**: none; a folded section's choice kept in the browser is ignored.
