## MODIFIED Requirements

### Requirement: CON-222 A pull request belongs to the thread that made it
A pull request link SHALL be recorded on the session whose AI text or tool result showed it. A project's main chat that
has any thread SHALL NOT record one (it only mentions or merges them), and pull requests it already holds SHALL be
dropped and not shown. A thread's pull requests SHALL show on its thread card, its row in the threads sheet and the line
above its own message box (CON-258). A chat with no threads SHALL keep its own pull requests as in CON-93.

#### Scenario: The main chat merges a thread's pull request
- **GIVEN** a main chat with threads, and a thread that made pull request 7
- **WHEN** the main chat prints the link of pull request 7
- **THEN** the main chat has no badge, and the thread card shows `PR7`

#### Scenario: A chat with no thread
- **WHEN** a chat with no threads prints a pull request link
- **THEN** its header and its session card show the badge

## ADDED Requirements

### Requirement: CON-256 Only the logo and the name hover
In the app header only the logo and the app's name ("Dalan Console vX.Y.Z") SHALL react to the pointer (hover, the logo's
turn, the press that opens the chat). The link SHALL be as wide as its words, left to right in both languages; the rest of
the bar SHALL be empty space.

#### Scenario: The pointer on the empty bar
- **GIVEN** the console at 390 px or 1280 px, in English or Persian
- **WHEN** the pointer rests on the bar between the name and the usage button
- **THEN** the logo does not turn, and the link ends where the version ends
- **AND** on the name the logo turns

### Requirement: CON-257 A thread's box and header line up with its main session's
A thread's message box and header SHALL have the sizes of its main session's: beside it on a computer (CON-153, a narrow
pane) the two message boxes SHALL share their top, bottom and height and their send buttons one centre line, and the two
headers one height; on a phone a thread SHALL keep the box and header its main session had. A thread's title and its
header buttons (Back or ✕, its state, ⋯) SHALL sit on the header's vertical middle.

#### Scenario: A thread beside its main session
- **GIVEN** a main session at 1280 px with a thread open beside it
- **THEN** both message boxes share top and bottom within 1 px, both headers have one height, and the thread's title is on its header's middle

### Requirement: CON-258 A thread's pull requests above its message box
Inside a thread its pull requests SHALL NOT show in its header. They SHALL show as clickable badges (each opens the pull
request) on the line above its message box, where a main session has its threads line; with none the line is hidden.

#### Scenario: A thread with two pull requests
- **GIVEN** a thread that made PR553 and PR554, at 390 px or beside its main session
- **THEN** its header has no badge and the line above its box has two badges that link to the pull requests

### Requirement: CON-259 Stopped threads that will not go on leave the panel
The threads panel and column SHALL NOT list (nor count) a stopped or failed thread whose pull requests are all merged
or closed, whose checklist is all done, or that has no stopped or failed task to continue. The Stopped group SHALL be
folded at first and, open, SHALL end with "Close all stopped" at its start side, which closes each thread's chat (its
history stays) and keeps it out of the panel in this browser until it changes again.

#### Scenario: Three finished and one half-done stopped thread
- **GIVEN** stopped threads: one never started, one with its PR merged, one with every step done, one half done
- **WHEN** the threads panel opens
- **THEN** Stopped is folded with the count 1, and open it lists only the half-done one
- **WHEN** the owner presses Close all stopped
- **THEN** the console is asked to close it, the group is gone and a toast says so; a new task shows it again
