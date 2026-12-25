## ADDED Requirements

### Requirement: CON-76 Mixed Persian and English in an answer
Each block of a chat answer (a paragraph, a list, a heading, a table cell) SHALL be right to left when at least a third
of its words, without inline code, are Persian, else left to right. A list SHALL have one direction for all its items
and SHALL start at the number written in the answer. In a right-to-left block each run of English words and each
inline code SHALL be isolated, so it never changes the order of the Persian words around it.

#### Scenario: A Persian list with English starts
- **GIVEN** an answer "3. **Dalan agent** روی ویندوز نصب می‌شود" and "4. `npm test` را اجرا کن" on an iPhone
- **WHEN** the console shows it
- **THEN** the list is right to left, starts at 3, and both numbers are on the right
- **AND** the bold English words start each line on the right side

#### Scenario: English words in a Persian sentence
- **WHEN** a Persian paragraph starts with English words or has `code` in it
- **THEN** the paragraph is right to left and the English words and the code keep their place in the sentence

#### Scenario: An English answer
- **WHEN** a paragraph is mostly English with one Persian word
- **THEN** it is left to right

### Requirement: CON-77 Every text of a turn is shown
Every text block Claude writes in a turn, also between tool calls, SHALL show in the chat in its order: live, after
the page reconnects, and when the session is opened while the turn runs. The console's backlog SHALL drop streaming
pieces before texts and tools. A page that missed a dropped event SHALL reload the transcript.

#### Scenario: A long turn while the phone sleeps
- **GIVEN** a turn with a long text, a tool call and another long text
- **WHEN** a page joins after the turn
- **THEN** the backlog holds both texts and the tool call
- **AND** the pieces of a finished text are gone from the backlog

#### Scenario: Open a running session
- **WHEN** the owner opens a session while its turn runs
- **THEN** the transcript call gives the event the transcript ends at, and the page shows every later event from the backlog

#### Scenario: A message sent during the answer
- **WHEN** the owner sends a message while a text is streaming
- **THEN** the finished text replaces its streaming box in place, above the owner's message
