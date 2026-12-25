## ADDED Requirements

### Requirement: CON-148 A thread's reference under its message
In the main chat, each message that hands a task to a thread (CON-122) SHALL show right under it one reference card
per thread it named, and each console message with a thread's result (CON-123) one for that thread. A card SHALL be
one button (state icon, title in its own direction, state, chevron) that opens the thread. The kind (`delegation`,
`followup`, `result`) SHALL be read from the transcript, so the cards come back in place after a reload.

#### Scenario: A new thread and the same thread later
- **GIVEN** a main chat whose answer hands `Fix login` to a new thread
- **AND** two messages later another answer hands `Fix login` a new task
- **THEN** both answers have a card for `Fix login` under them, and both open the same thread
- **AND** after a reload the two cards are under the same two answers

#### Scenario: The approved arrow
- **WHEN** a card is drawn
- **THEN** a 64×40 curved arrow (the owner-approved paths) goes from the message to the card and stops before it,
  `brand` bowing down for a delegation or result, `muted` bowing up for a follow-up, mirrored when the message's text
  is left to right (a console report sits on the left, so its arrow starts there)
- **AND** no line crosses another message

#### Scenario: The result
- **WHEN** the thread ends its turn and the console tells the main session
- **THEN** that console message shows a card for the thread, with its real state

### Requirement: CON-149 A thread's header
Inside a thread the chat bar SHALL show a back button to the main session at the start, the thread's title and one
state badge (its icon and word, the same states as its card) on one centre line. The header's threads button
(CON-124) SHALL NOT show inside a thread.

#### Scenario: Open a thread
- **WHEN** the owner taps a thread's card
- **THEN** the bar shows the back button, the thread's title and its state, and no threads button

## MODIFIED Requirements

### Requirement: CON-123 Thread cards and the main session told
The main chat SHALL show its threads as reference cards under the messages that name them (CON-148): its state icon,
title and state, updated live. A tap SHALL open the thread as a chat; inside a thread a "Main session" button SHALL go
back to the main chat. When a thread ends a turn, the main session SHALL be told in a console message (CON-94) that the
thread is done, or its question, with the thread's last reply in short and the queue (CON-147).

#### Scenario: Done
- **GIVEN** a thread started by the chat
- **WHEN** the thread's turn ends
- **THEN** its cards say done, and the chat gets a console message with the thread's title and its last reply

#### Scenario: Back
- **WHEN** the owner taps the card and then "Main session"
- **THEN** the thread opens as a chat, then the main chat opens again

### Requirement: CON-124 The threads list
While a main chat that has threads is open, the header SHALL show a threads button with the number of threads still
working; inside a thread it SHALL NOT show (CON-149). It SHALL open a list of the main chat's threads with their
state; a tap opens one. `GET /api/threads?sid=` SHALL return them: id, title, task, state, last reply in short.

#### Scenario: Two threads
- **GIVEN** a chat with a working thread and a done thread
- **WHEN** the owner taps the threads button
- **THEN** both are listed with their states, and the button shows 1
