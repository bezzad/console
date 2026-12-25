## ADDED Requirements

### Requirement: CON-317 A message sent while Claude works, or before its ack, never goes missing
The history SHALL show the owner's message that Claude read mid-turn (its `queued_command` row, with photos), and a
message the console took that the transcript does not have yet, once. A message waiting for its ack when another chat
opens SHALL be sent again with the same id when its chat opens again, unless the chat already shows it.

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
- **AND** when the chat already shows it, nothing is sent again and the box is freed
