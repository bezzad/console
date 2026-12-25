## ADDED Requirements
### Requirement: CON-442 A thread and a session name their exact model
A thread's card, its own page and a session's card SHALL name the model in its readable form (`Opus 5.6`, `GPT-6.2-sol`),
never "Default model": the one the engine reported; else, or when set later, the thread's; else, for a queued task, the
router's choice now, which SHALL follow the models that are on and a setup command. With no model the text SHALL be "Model
not chosen yet", and "Model not recorded" on an ended thread.

#### Scenario: Queued
- **GIVEN** no free place, and a queued task the router gives to `sonnet`
- **WHEN** the owner opens the threads
- **THEN** its card and its Task routing details name Sonnet

#### Scenario: The choice changes
- **WHEN** the main session sets that thread to `haiku`, or the chosen model is turned off
- **THEN** the card names Haiku, or the router's new choice, before the thread starts

#### Scenario: Nothing chosen
- **GIVEN** a queued task that no model that is on fits
- **THEN** its card says "Model not chosen yet" / «مدل هنوز انتخاب نشده»

#### Scenario: Ended
- **GIVEN** an ended thread whose last answer came from `claude-sonnet-5-6`
- **THEN** its card says `Sonnet 5.6`, also after a restart of the console
- **AND** an ended thread with no record of its model says "Model not recorded" / «مدل ثبت نشده»

### Requirement: CON-443 A model's alias has the name Claude reported
An alias (`sonnet`) SHALL show the full name Claude last reported for it, kept on the PC with the console's model list.
Before any report only its family name SHALL show. The console SHALL never guess a version.

#### Scenario: Learned
- **GIVEN** a thread started with `--model sonnet`
- **WHEN** Claude says it runs `claude-sonnet-5-6`
- **THEN** every place that has only `sonnet` shows `Sonnet 5.6`, also after a restart

#### Scenario: Not reported yet
- **WHEN** a queued thread is on `haiku` and Claude never ran it here
- **THEN** its card says `Haiku`, with no version
