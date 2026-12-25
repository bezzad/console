## ADDED Requirements

### Requirement: CON-311 A Codex main session leads its threads
A project's main session that runs on Codex SHALL get the same orchestrator rule as on Claude (CON-122, CON-143 to
CON-147, CON-305), once with the console memory and again after it changes. The `[[console:thread]]` and
`[[console:control]]` lines of its answer SHALL be taken out of the text and handled as Claude's: each task queued on
its thread and shown as a card under the answer.

#### Scenario: Codex hands a task
- **GIVEN** threads are on and a project's main session runs on Codex
- **WHEN** the owner sends a message and Codex answers with a `[[console:thread]]` line
- **THEN** Codex's prompt held the orchestrator rule, the answer shows without the line with the thread's card, and the
  thread starts and ends
