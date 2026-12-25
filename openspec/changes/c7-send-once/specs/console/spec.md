## MODIFIED Requirements

### Requirement: CON-113 A sent message stays in the box until the console has it
Each message sent from the page SHALL carry an id, and the console SHALL answer it with an `ack` event that says
whether it was taken. One id SHALL be taken only once, also on another connection, after the chat closed and after a
restart (the last `sends_kept` ids). The page SHALL keep the text and photos in the box, with the send button waiting,
until a taken ack, and resend once on a fresh stream after `send_wait` seconds with no ack. An error that says a message
was not sent SHALL be an error toast, never a line in the chat, in main chats and threads, for Claude and Codex.

#### Scenario: No ack at all
- **GIVEN** a message sent and resent with no ack
- **THEN** the text stays in the box, an error toast says it was not sent, and the chat has no new line

#### Scenario: The stream is half dead
- **GIVEN** a stream that looks open but drops what the page sends
- **WHEN** the owner sends "hello"
- **THEN** "hello" stays in the box and the send button waits; after `send_wait` seconds the page reconnects and sends
  it again; when it is taken the box is cleared

#### Scenario: The same message twice
- **WHEN** the console gets the message id `m1` twice, also after its chat closed or the console restarted in between
- **THEN** the AI gets it once, and both get an ack that it was taken

#### Scenario: Refused
- **WHEN** the owner sends a message with a photo that has expired
- **THEN** the ack says it was not taken, an error toast says why, and the text stays in the box

#### Scenario: The page closed before the ack
- **GIVEN** a message sent with no ack yet
- **WHEN** the owner reloads the page and opens the session
- **THEN** the text is back in the box, unless the console says it took that id; an older message with the same text
  changes nothing

### Requirement: CON-317 A message sent while Claude works, or before its ack, never goes missing
The history SHALL show the owner's message that Claude read mid-turn (its `queued_command` row, with photos), and a
message the console took that the transcript does not have yet, once. It SHALL say which of the ids the page asks about
were taken. A message waiting for its ack when another chat opens SHALL be sent again with the same id when its chat
opens again, unless the console says it took it.

#### Scenario: Sent during an idle compact, back from a thread
- **GIVEN** the console compacts the main chat and the owner sends a message with a photo
- **WHEN** the owner opens a thread and comes back before Claude writes the message to its transcript
- **THEN** the chat shows the message once, and after Claude writes it, still once

#### Scenario: A message sent while Claude answers
- **GIVEN** a message Claude read in the middle of a turn
- **WHEN** the chat is opened again
- **THEN** it shows the message and its photo

#### Scenario: No ack before the thread opened
- **GIVEN** a message sent on a slow line with no ack yet
- **WHEN** the owner opens a thread and comes back
- **THEN** the page sends it again with the same id, and its ack frees the box
- **AND** when the console already took it, nothing is sent again and the box is freed

## ADDED Requirements

### Requirement: CON-492 A message sent again after "not sent" is the same message
After "not sent" (CON-113) nothing SHALL go by itself any more. The same text and files sent again in that chat SHALL keep
the message's id. An ack that comes late SHALL free the box, unless the owner changed the text, and take the toast away.
A changed text or changed files SHALL go as a new message that withdraws the earlier one: the console SHALL refuse the
earlier id if it arrives later, and SHALL keep it when it had already arrived. A reply's quote SHALL come back with the text.

#### Scenario: It had arrived, only its ack was lost
- **GIVEN** a message the console took, with both acks lost and a "not sent" toast
- **WHEN** the owner presses send again
- **THEN** the AI gets it once, the chat shows it once and the box is cleared

#### Scenario: The ack comes late
- **GIVEN** the same message, and the line comes back before the owner presses send
- **THEN** the chat shows the message once, the box is cleared and the toast goes

#### Scenario: Changed, and the first one never arrived
- **GIVEN** "fix it" with a "not sent" toast that never reached the console
- **WHEN** the owner changes it to "fix it today" and sends it
- **THEN** the AI gets only "fix it today", also when the first one arrives late

#### Scenario: Changed, and the first one had arrived
- **GIVEN** "fix it" that the console took, with its acks lost
- **WHEN** the owner changes it to "fix it today" and sends it
- **THEN** the AI gets both, each once, and the chat shows both

#### Scenario: The same text twice on purpose
- **WHEN** the owner sends "go on", it is taken, and the owner sends "go on" again
- **THEN** the AI gets two messages

### Requirement: CON-493 A new chat stays one chat over a dropped line
The page SHALL give each new chat a random name and send it with every connection until the chat has its session id. A
connection of the same user with the name of an open chat SHALL join that chat, never start a second one.

#### Scenario: The line drops on the first message
- **GIVEN** the first message of a new chat, taken, and the line drops before its ack
- **WHEN** the page connects again and sends the message again
- **THEN** it is in the same chat, the AI got it once and the chat shows it once

#### Scenario: Another new chat
- **WHEN** the owner starts another new chat in the same project
- **THEN** it has another name and is a chat of its own
