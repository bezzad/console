## ADDED Requirements

### Requirement: CON-268 A plugin's own buttons
Settings › Plugins SHALL draw each button a project tool lists (`actions`, while it is on) as a small button on its
card, busy while its job runs, a failure as one line. Codebase Memory SHALL have Reindex, which runs `index_repository`
on each folder of the project. A project SHALL NOT have two index runs at once.

#### Scenario: Reindex from the card
- **GIVEN** Codebase Memory is installed and on for project x
- **WHEN** the owner presses Reindex on its card
- **THEN** the console runs `index_repository` with x's folder once
- **AND** a second press while it runs is refused and runs nothing more

### Requirement: CON-269 Auto reindex after threads finish
A project tool MAY have its own switches (`options`: id and on), drawn under its card's text. Codebase Memory SHALL
have "Auto reindex after threads finish", on by default and kept per project in `reindex_auto_off`. The run of
CON-115 SHALL start only when no thread of the project is starting, working or waiting, and SHALL NOT start while the
switch is off.

#### Scenario: A thread still works
- **GIVEN** a thread of project x works and a turn in x changed files
- **WHEN** `reindex_delay` passes
- **THEN** nothing is indexed until the thread is done, then x is indexed once

#### Scenario: Switch off
- **GIVEN** the owner turned "Auto reindex after threads finish" off on x
- **WHEN** a turn in x changes files
- **THEN** nothing is indexed, and Reindex still works

### Requirement: CON-270 A project's plugins from its settings
The plugins row of a project in Settings › Projects SHALL turn a plugin off only after the ask of CON-267, and SHALL
have a "Manage plugins" button that opens Settings › Plugins with that project chosen.

#### Scenario: Off from the project's row
- **GIVEN** OpenSpec is on for project x
- **WHEN** the owner taps its chip in x's plugins row
- **THEN** the same box as on the Plugins page asks first, and Cancel leaves it on
