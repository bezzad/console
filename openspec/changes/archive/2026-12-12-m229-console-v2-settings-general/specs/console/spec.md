## ADDED Requirements

### Requirement: CON-183 General and Models as the approved design
Settings → General's Workspace SHALL hold "Project details" with a small Manage project button, which opens that project
in Projects (the new project form when there is none), then "Terminal access". There SHALL be no Chat page: its parts
SHALL be in Models as "Parent defaults" and "Child threads", and `#settings/chat` SHALL open Models. The menu SHALL use
the design's icons.

#### Scenario: Manage project
- **WHEN** the owner presses Manage project in General
- **THEN** Settings → Projects opens at the selected project

## MODIFIED Requirements

### Requirement: CON-121 Defaults for the main session and for threads
⚙︎ Settings → Models SHALL have two parts, Parent defaults (the default model, effort and permissions) and Child threads
(engine, model, effort and permissions). The parent part SHALL be the default of the sessions the owner starts; the
threads part SHALL be the setup of every new thread (`thread_engine`, `thread_model`, `thread_effort`, `thread_mode`, and
the `threads` switch, on). Both SHALL be kept on the PC (CON-142). A chat or thread changes its own model from its bar
(CON-120).

#### Scenario: Sonnet talks, Opus works
- **GIVEN** the main part's model is `claude-sonnet-5-5` and the threads part's is `claude-opus-5-5`
- **WHEN** the owner starts a session and it hands a task to a thread
- **THEN** the session runs with `--model claude-sonnet-5-5` and the thread with `--model claude-opus-5-5`
