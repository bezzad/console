## ADDED Requirements

### Requirement: CON-289 The current thread's line opens that thread
Above a main session's message box, the line of the first thread at work SHALL be exactly as wide as the message box and
SHALL mirror in Persian (mark at the start, title, "and N more", an arrow at the end). A tap on it SHALL open that
thread, never the threads list; only the Threads chip SHALL open the list. A thread that is not at work SHALL have no
line, and with no thread at work the line SHALL NOT show (the chip stays, CON-216).

#### Scenario: Open the thread at work
- **GIVEN** a main session with one working thread "Pay page", one done and one stopped
- **WHEN** the owner taps the line "Pay page" above the message box
- **THEN** the thread "Pay page" opens and the threads list stays closed

#### Scenario: Persian and width
- **GIVEN** the console in Persian on a phone
- **THEN** the line has the message box's edges, its mark on the right and its arrow on the left

#### Scenario: Every thread ended
- **WHEN** the last thread at work is done
- **THEN** the line is gone and only the Threads chip shows

## MODIFIED Requirements

### Requirement: CON-151 The folded checklist above the message box
While a main session has threads at work, the chat SHALL show above its message box one folded line of the checklist
(the running task, and "N more") and an "N threads" chip; a tap on the line SHALL open its thread (CON-289), a tap on the
chip SHALL open the threads panel.

#### Scenario: Work in progress
- **GIVEN** a main session with two running tasks and one queued
- **THEN** above the message box the folded checklist and a "3 threads" chip show, and a tap on the chip opens the panel
