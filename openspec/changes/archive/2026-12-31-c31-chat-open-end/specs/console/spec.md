## ADDED Requirements

### Requirement: CON-600 A chat opens at its last message
A chat SHALL open with only its newest part: about `history_messages` (20) messages of the owner and the assistant with the tool cards, results and notices between them, and at most about `history_items` (200) items. It SHALL stand at the last message and stay there while late parts come in, until the reader scrolls up. This SHALL be the same for main chats, threads, general and API chats. It is display only: no transcript changes, and an engine gets the same context as before.

#### Scenario: A long chat
- **GIVEN** a chat with hundreds of messages
- **WHEN** the owner opens it and its answer is slow
- **THEN** the last message is at the end of the view, and about 20 messages were loaded

#### Scenario: One turn with many steps
- **GIVEN** a last turn with a thousand tool steps
- **WHEN** the owner opens the chat
- **THEN** about 200 items are loaded, with the newest step

### Requirement: CON-601 Older pages join without a gap
`GET /api/history` SHALL give a cursor `older` while the chat has more, and `before=<older>` SHALL give the page that ends where that one began. All pages together SHALL be the full conversation: nothing doubled, missing or out of order. A session outside the allowed folders SHALL be 403, a malformed or foreign cursor 400, and a cursor whose file changed under it 409.

#### Scenario: All pages
- **WHEN** a page asks page after page until `older` is gone
- **THEN** the joined items are the whole conversation in its order

#### Scenario: Everything a chat can hold
- **GIVEN** a chat with a clear (CON-272), carried parents (CON-101), moves (CON-420) or turns on both engines (CON-313)
- **WHEN** its pages are joined
- **THEN** they are the same items as the full history

#### Scenario: Messages arrive meanwhile
- **GIVEN** a first page
- **WHEN** ten messages are added and the older page is asked for
- **THEN** it ends right before the first page

#### Scenario: Not allowed
- **WHEN** `before` comes with a session outside the folders, with words that are no cursor, or with another session's cursor
- **THEN** the answers are 403, 400 and 400, with no item

### Requirement: CON-602 Opening reads only the end of the transcript
The console SHALL read a page from the end of the transcript and SHALL stop when it is full or `history_read_mb` (16) is read; a page SHALL cost about the same in a 1 MB and a 200 MB transcript, also right after a start of the console. A character at a block's edge, a last line still being written and a very long line SHALL do no harm.

#### Scenario: A big transcript
- **GIVEN** a console that just started and a transcript of 200 MB
- **WHEN** its chat is opened
- **THEN** the console reads less than 8 MB for it

### Requirement: CON-603 Older messages load on scrolling up
Near the top of the list the next older page SHALL load by itself and go in above. The line being read SHALL not move, also in a browser without scroll anchoring. One small quiet line at the top SHALL say that older messages load; a failed load SHALL say so with "Try again"; at the start of the chat both SHALL be gone. One page SHALL load at a time, each once.

#### Scenario: Read back to the start
- **WHEN** the owner scrolls up through several pages, on a phone or a computer
- **THEN** the message at the top of the view keeps its place at each load, and at the start every message is there once and in order

#### Scenario: A message arrives meanwhile
- **WHEN** new messages of a running answer arrive while an older page loads
- **THEN** both are in their place and the line being read did not move

#### Scenario: The load fails
- **WHEN** an older page cannot be loaded
- **THEN** the top line says so, and "Try again" loads it

### Requirement: CON-604 Only the newest opening draws
When a chat is opened again, or another one is opened, before the first answer came, the late answer SHALL be dropped. A chat that is drawn again SHALL change in one step. A place held during a running answer (CON-441) SHALL be kept, and older pages loaded when it is on one of them.

#### Scenario: Two taps
- **WHEN** the owner taps a slow chat twice
- **THEN** every message is there once

#### Scenario: Another chat
- **WHEN** the owner opens chat A and then chat B, and A's answer comes last
- **THEN** only B's messages show

### Requirement: CON-605 A chat that comes back shows its last message
After a break of the connection the missed events SHALL come in as one update, and the chat SHALL stand at its last message; so SHALL a chat whose page or app comes back to the screen. Only a reader who holds a place in an answer that still runs (CON-441) SHALL keep it. The stream's `hello` SHALL say with `back` how many kept events follow it, and those SHALL come before any newer one.

#### Scenario: Many missed events
- **GIVEN** a chat whose line broke
- **WHEN** it joins again and 60 missed events come one after the other
- **THEN** the list changes once, and the last message is at the end of the view

#### Scenario: Reading during an answer
- **GIVEN** the owner reads higher up while the answer runs
- **WHEN** the line breaks and joins again
- **THEN** what they read stays on its place
