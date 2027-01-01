## MODIFIED Requirements

### Requirement: CON-137 A carried session is one session
A session carried to new ids (CON-101) SHALL be one session, however often it was carried: the title of its first id (CON-136),
a history that goes back to its first id (CON-601), and a console message (a thread's report, a new task) or an open of one of
its old ids SHALL go to its newest id, never to an old copy that knows nothing newer. A session of the chain whose transcript is
gone SHALL not end it, and a loop in what the store says SHALL do no harm. A long chain SHALL cost an opening no more than its
newest page (CON-602).

#### Scenario: A report after a carry
- **GIVEN** a main session carried to a new id, its chat closed
- **WHEN** its thread ends and the console tells the main session
- **THEN** the newest id is opened and told, not the old one

#### Scenario: More than ten moves
- **GIVEN** a chat that moved thirteen times between two accounts
- **WHEN** it is opened by its first id, by one in the middle or by its newest, also after a restart of the console
- **THEN** each opens the newest session, and its pages joined are every message from the first one, once and in order

#### Scenario: A transcript in the middle is gone
- **WHEN** Claude Code removed the old transcript of one session of the chain
- **THEN** the first id still leads to the newest, and the rest of the history is there

## ADDED Requirements

### Requirement: CON-624 The main chat shows at once on the way back from its thread
While a thread is open in the place of its main chat, the page SHALL keep the main chat's messages in its memory, and only there.
On the way back they SHALL show at once, at the last message, before the history answers. Text not sent yet SHALL stay. Sign out,
the end of the sign-in (CON-474) and a history that is refused SHALL remove what is kept.

#### Scenario: A slow history
- **GIVEN** a main chat and one of its threads open in its place, on a phone or a computer
- **WHEN** the owner goes back and the history takes seconds
- **THEN** the last message is in view before the answer comes, and the list is never empty

#### Scenario: Signed out
- **WHEN** the sign-in ends while the thread is open
- **THEN** the page holds no message of the main chat any more

### Requirement: CON-625 The kept messages are read again behind the reader
The history of a main chat that shows again (CON-624) SHALL take the place of the kept messages in one step, with what was said
meanwhile, also after a move to another account (CON-137), each message once. A reader who scrolled up SHALL keep the line they
read. Older pages SHALL load as before (CON-603). A history that fails SHALL be asked again, with the kept messages still there.

#### Scenario: New messages
- **GIVEN** three messages said while the thread was open
- **WHEN** the history answers
- **THEN** they are there once, the last one is in view, and no frame was without messages

#### Scenario: Reading meanwhile
- **WHEN** the owner scrolls up before the history answers
- **THEN** the line they read stays on its place when it does

#### Scenario: Moved meanwhile
- **GIVEN** the main chat moved to another account while the thread was open
- **WHEN** the owner goes back
- **THEN** the newest messages show as soon as the history answers, and the page keeps the new id
