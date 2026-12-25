## ADDED Requirements

### Requirement: CON-287 A step not started is an empty circle
In a thread's checklist (CON-161) a step not started SHALL show an empty circle: a solid `--muted` ring with no icon,
like Claude Desktop's to-do list. A done step keeps its tick and a running step its turning ring.

#### Scenario: Pending step
- **GIVEN** a thread whose checklist has a step not started
- **WHEN** its card or the top of its own chat shows the checklist
- **THEN** that step's mark is a solid empty ring with no icon

## MODIFIED Requirements

### Requirement: CON-161 Each thread's own checklist
The console SHALL keep each thread's steps from its own to-do list (Claude's TodoWrite, Codex's todo_list), cleared
for a new task, and show them under its card and on top of its own chat with "N of M steps" and the percent: done
struck through, running turning, pending an empty circle (CON-287), then Show more. A turn that ends with open steps
SHALL NOT end the task: the thread is told to go on, at most twice per task, then it waits like a question.

#### Scenario: Live steps
- **GIVEN** a thread's chat with 1 of 3 steps done
- **WHEN** its Claude writes a new to-do list with 2 of 4 done
- **THEN** the card on top of the chat shows "2 of 4 steps · 50%" and the running step

#### Scenario: Not done while steps are open
- **GIVEN** a running thread whose checklist has 2 open steps
- **WHEN** its turn ends without a question
- **THEN** its task stays running and the thread is told to go on with the open steps
