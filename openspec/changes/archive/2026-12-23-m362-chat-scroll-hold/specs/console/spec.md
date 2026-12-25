## ADDED Requirements
### Requirement: CON-441 The chat holds its place while an answer runs
Every console chat (main, general or thread; Claude or Codex) SHALL follow the end while the reader is there. When the
reader scrolls up more than 24 px, it SHALL hold the view in place until that answer (one turn) ends, whatever is added or
redrawn. It SHALL follow again when the reader returns to the end, the next answer starts, or the owner sends a message.
It SHALL never scroll against a finger or wheel in motion.

#### Scenario: Read the start of a running answer
- **WHEN** the owner scrolls up slowly while text streams, on a phone or a computer
- **THEN** the view stays where they left it through more text, tools, thinking, a thread's report, a loaded image and a taller message box
- **AND** a second text block or tool step of the same answer does not follow again

#### Scenario: A tiny movement
- **WHEN** the view moves a few pixels and stops
- **THEN** new text shows at the end as before

#### Scenario: Back at the end
- **WHEN** the owner scrolls back to the end during the answer
- **THEN** the chat follows new text at once

#### Scenario: The next answer
- **GIVEN** the owner scrolled up and the answer ended
- **WHEN** the next answer starts
- **THEN** the chat goes to the end and follows it

#### Scenario: The transcript is read again
- **WHEN** the page missed events during an answer and draws the chat again
- **THEN** the same message is at the same place on the screen

#### Scenario: A card opened at the end
- **WHEN** the reader is at the end and opens a tool card
- **THEN** the card's head stays in view
