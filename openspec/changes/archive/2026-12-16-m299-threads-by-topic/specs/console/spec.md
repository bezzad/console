## ADDED Requirements

### Requirement: CON-305 Threads by topic, not by message
The main session's built-in system prompt SHALL tell it to make threads by topic and the part of the code a task
changes, never by the owner's message: a message with several tasks SHALL be split by topic; tasks on the same topic
and code SHALL go to one thread; a new task on the topic of an existing thread (open or done) SHALL go to that thread
with its exact title; a different topic SHALL get a new thread. The rule SHALL be part of the console, never only of
the owner's memory.

#### Scenario: One message, two topics
- **GIVEN** a main session with threads on
- **WHEN** the console starts it
- **THEN** its system prompt holds the rule: threads by topic, not by message; split a message by topic; reuse the
  thread of the same topic by its exact title; a different topic gets a new thread
