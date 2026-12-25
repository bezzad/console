## ADDED Requirements

### Requirement: CON-352 A reasoning gauge beside the model
The composer SHALL show a round gauge beside the model. It SHALL open a labeled, stepped slider for Low, Medium, High,
Extra high and (Claude only) Max, with a way back to the model default. The gauge SHALL show the chosen or default
level. A fixed model such as Instant SHALL have no slider. The control SHALL work with keyboard and touch in either direction.

#### Scenario: Choose a level and reset it
- **WHEN** the owner opens the gauge in a Claude chat, picks Max and returns to the model default
- **THEN** the gauge moves to Max and back, and Escape returns focus to the gauge

#### Scenario: A GPT model
- **WHEN** the owner switches to Codex
- **THEN** the scale ends at Extra high, and picking Instant hides the gauge

### Requirement: CON-353 The next turn keeps the chat's own effort
Settings → Models SHALL offer a default per engine for new chats, initially the model default. The console SHALL keep
each chat's choice with its model, even when picked during a turn. It SHALL pass explicit levels as Claude's `--effort`
or Codex's `model_reasoning_effort`. It SHALL omit the override for the model default and single-level models.

#### Scenario: Close while busy
- **WHEN** the owner selects Extra high while Claude works and reopens the chat
- **THEN** it starts with `--effort xhigh` even if the new chat default differs

#### Scenario: Codex default and override
- **WHEN** the owner starts a Codex chat on the model default, chooses High and then switches to Instant
- **THEN** only the High turn gets `model_reasoning_effort=high`

### Requirement: CON-354 Threads inherit effort once
With the default thread effort setting, a new thread SHALL inherit the main chat's choice at creation. A configured
thread effort SHALL still take precedence. A thread SHALL keep subsequent changes independently of the main chat.

#### Scenario: A thread chooses its own effort
- **WHEN** a main chat on High creates a thread and the owner changes the thread to Low
- **THEN** the thread starts on High, reopens on Low and the main chat stays on High
