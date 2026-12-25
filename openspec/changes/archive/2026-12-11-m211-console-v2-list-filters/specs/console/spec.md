## ADDED Requirements

### Requirement: CON-165 List filters as the approved prototype
The chat list SHALL have the filters All (not archived), Active, Pinned and Archived as segments under Search; the
Projects list SHALL have All, Pinned and Archived with Pin in each row and Restore in an archived row; the threads
column and the phone's threads page SHALL have All, Active (with its count) and Waiting. A project's pin and archive
SHALL be kept by the console for every device; archive only hides it from the list. A list keeps its pick in this browser.

#### Scenario: Archived chats
- **GIVEN** an archived chat and two others
- **THEN** All lists the two others, and Archived lists only the archived chat, also after a reload

#### Scenario: Pin and archive a project
- **WHEN** the owner pins `ArcaneBot` from its row
- **THEN** it moves under Pinned, also on another device
- **WHEN** the owner archives `Old shop` on its card in ⚙︎ Settings → Projects
- **THEN** it shows only under Archived, with Restore, and its folders and chats stay

#### Scenario: Threads waiting on the owner
- **GIVEN** a working thread, a thread with a question and a done thread
- **THEN** Active says 2 and lists two, and Waiting lists only the thread with the question
