## ADDED Requirements

### Requirement: CON-272 Summarize and clear a chat
An idle Claude chat SHALL have a round "Summarize and clear" button beside the context ring. A press SHALL ask first,
then send Claude a `/compact` that keeps the threads (CON-135) and asks for three short lists, with one muted line
"Summarizing the chat…" and a busy button. When done, the chat SHALL show nothing from before it, live or reopened,
in the same session. A failed compact SHALL change nothing.

#### Scenario: Clear
- **GIVEN** an open main session with messages
- **WHEN** the owner presses Summarize and clear and confirms
- **THEN** the chat says "Summarizing the chat…", then shows only the summary block, and the session id is the same
- **AND** opened again, the chat shows the summary block first and nothing from before it

#### Scenario: Cancelled
- **GIVEN** an open chat
- **WHEN** the owner presses Summarize and clear and then Cancel
- **THEN** nothing is sent and the chat stays as it was

### Requirement: CON-273 A message waits for the summary
A message the owner sends while a chat is summarized (CON-272) SHALL wait in the console and go to Claude right after,
in the cleaned chat. Its text SHALL stay in the box with a busy send button until it goes; a reload SHALL NOT lose it.

#### Scenario: A message while it runs
- **GIVEN** a chat being summarized
- **WHEN** the owner sends "next step"
- **THEN** it stays in the box, and goes to Claude right after the summary, under the summary block

### Requirement: CON-274 The summary block
After a clear (CON-272) the chat SHALL start with one summary block, not a message bubble. Its first part SHALL be built
by the console from thread data: one line per thread with its title, state, a link that opens it, and its PR number and
version when known; over 30 lines the oldest done threads SHALL fold into a closed section. Its second part SHALL be
Claude's three short lists: open or waiting tasks, owner decisions that still apply, unanswered questions.

#### Scenario: Threads and lists
- **GIVEN** a main session with the done thread "Fix login" (PR 547, v2.134.0) and a working thread "New page"
- **WHEN** it is summarized and cleared
- **THEN** the block shows "Fix login" done with "PR 547 · v2.134.0" and "New page" working, each opening its thread
- **AND** under them Claude's open tasks, decisions and questions

#### Scenario: Many threads
- **GIVEN** a main session with 40 threads, 35 of them done
- **WHEN** its summary block shows
- **THEN** the old done threads are in a closed section and at most 30 lines show
