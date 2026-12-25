## ADDED Requirements

### Requirement: CON-142 Every default model is kept on the PC
The main session's defaults (engine, permissions, each engine's model and effort) SHALL be console settings on the
PC (`main_*`), returned by GET /api/state as `main_defaults`. The page SHALL show and save these, never a value kept
only in the browser; a browser's older values SHALL move there once. A save of other settings SHALL NOT change them.

#### Scenario: Reload and restart
- **GIVEN** the owner sets the main model to `sonnet` and the thread model to `opus`
- **WHEN** the page reloads on another device, or the console restarts
- **THEN** Settings → Chat shows `sonnet` for the main session and `opus` for threads, and a new session runs with
  `--model sonnet`

#### Scenario: Other settings
- **GIVEN** the main model `sonnet`
- **WHEN** the owner turns a model off in ⚙︎ Models or changes a thread setting
- **THEN** the main model is still `sonnet`

## MODIFIED Requirements

### Requirement: CON-121 Defaults for the main session and for threads
⚙︎ Settings → Chat SHALL have two parts, Main session and Threads, each with engine, model, effort and permissions.
The main part SHALL be the default of the sessions the owner starts; the threads part SHALL be the setup of every new
thread (`thread_engine`, `thread_model`, `thread_effort`, `thread_mode`, and the `threads` switch, on). Both SHALL be
kept on the PC (CON-142). A chat or thread changes its own model from its bar (CON-120).

#### Scenario: Sonnet talks, Opus works
- **GIVEN** the main part's model is `claude-sonnet-5-5` and the threads part's is `claude-opus-5-5`
- **WHEN** the owner starts a session and it hands a task to a thread
- **THEN** the session runs with `--model claude-sonnet-5-5` and the thread with `--model claude-opus-5-5`
