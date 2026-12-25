## ADDED Requirements

### Requirement: CON-152 One main session per project
The console SHALL keep one main session per project. Only it SHALL hand tasks to threads; another chat of the project
SHALL keep its markers as text and SHALL say so above its messages, with a button that makes it the main session. A project
with none takes its newest console session that has threads, else its newest one; a new project takes its first chat.
The home's first message in a project SHALL go to its main session. Older sessions SHALL stay; nothing is deleted.

#### Scenario: Two chats in one project
- **GIVEN** a project whose main session is A
- **WHEN** a second chat B in the same project answers with a thread marker
- **THEN** no thread is made for B, A's queue is unchanged, and B shows that it is not the main session

#### Scenario: The owner picks another one
- **WHEN** the owner presses "Make it the main session" in B (`POST /api/projects/main`)
- **THEN** B is the project's main session (its card shows the badge) and from its next answer it hands tasks
