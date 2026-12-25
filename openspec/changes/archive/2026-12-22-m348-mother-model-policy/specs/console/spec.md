## ADDED Requirements

### Requirement: CON-418 The main session's model is the owner's
Inside a conversation the console SHALL run every turn of a main session, from the owner or from the console, on the
model and effort the chat shows. It SHALL never pick another one by the text, size or risk of a message. A pick SHALL
hold from the next turn, whoever starts it. Only the owner's pick or CON-420 changes the model.

#### Scenario: A simple question
- **GIVEN** a project's main session on `opus` with medium effort
- **WHEN** the owner asks a short question and then a thread reports to it
- **THEN** both turns run on `opus` with medium effort, in the same Claude process

#### Scenario: A pick before a console message
- **GIVEN** the owner picks `sonnet` in that chat
- **WHEN** the next message comes from a thread
- **THEN** that turn runs on `sonnet`

### Requirement: CON-419 No default in the main session
The model and effort pickers SHALL offer only real models and levels, never "default". A main session with a stored or
sent `default` SHALL run on its engine's strong model (the first strong one of the model tiers that is on, never a
local one) with medium effort where the model has it, and SHALL show it. With no strong model known, the engine's own
default runs and the button shows the model it reports.

#### Scenario: A stored default
- **GIVEN** a main session kept on `default` by an older version
- **WHEN** it opens
- **THEN** it runs with `--model opus --effort medium` and its state says so

#### Scenario: The pickers
- **WHEN** the owner opens the model menu or the effort gauge
- **THEN** no row or button says default

### Requirement: CON-420 The main session moves before its limit
When the account of a project's main session has used `main_limit_switch` percent, or is limited, the console SHALL move
the session, at a turn's start or after a turn the limit cut: to the roomiest account of its engine with the same model,
else to the other engine's strong model on an account with fresh room, else it waits (CON-226). It SHALL never move to
a weaker tier. The chat SHALL say the account and model. A cut turn SHALL go on there once.

#### Scenario: Same engine first
- **GIVEN** a main session on `opus`, its account at 97 percent, and another Claude account at 10 percent
- **WHEN** the owner sends a message
- **THEN** the turn runs on `opus` on the other account and the chat shows a line with it

#### Scenario: The other engine
- **GIVEN** every Claude account is full and a Codex account has room
- **WHEN** the main session hits its limit
- **THEN** it goes on, on the strong Codex model, never on a standard or cheap one

#### Scenario: Not near
- **GIVEN** its account is at 60 percent and another is at 0
- **WHEN** the owner sends messages
- **THEN** the session stays where it is

### Requirement: CON-421 Effort by category
The router SHALL set the effort from the larger category of `complexity` and `risk`: low, medium or high. A strong model
SHALL run at medium or above. The router SHALL never pick xhigh or max by itself: they come only after a try at high
failed or got stuck (CON-411), or when the hand or an owner's rule names them. An effort the hand names SHALL be kept.

#### Scenario: Normal work on a strong model
- **WHEN** a task with medium complexity and low risk runs on a strong model
- **THEN** its effort is medium

#### Scenario: Hard and risky work
- **WHEN** a task has high complexity and high risk
- **THEN** its effort is high

#### Scenario: Asked by name
- **WHEN** a hand has `"effort": "xhigh"`
- **THEN** the thread runs at xhigh

## MODIFIED Requirements

### Requirement: CON-98 A limited account shows on its chat
When Claude says a chat's account hit its usage limit, the chat SHALL show it: its state dot in red on the chat and on
the Sessions page, and the title "Usage limit reached" with the reset time when known; in the split of CON-329 the limit
and its reset SHALL be on the chat's own pill instead of its title (CON-330). It SHALL clear at the reset time, on a new
message or on a switch of the account. Only a project's main session switches by itself (CON-420).

#### Scenario: Limit hit
- **GIVEN** a chat on `pc`
- **WHEN** Claude answers with a rejected rate limit that resets at 14:30
- **THEN** the chat's dot is red and the title says "Usage limit reached · resets 14:30"
- **AND** the session's card on the Sessions page says the same in red

#### Scenario: Reset passed
- **GIVEN** a limited chat whose reset time has passed
- **WHEN** the page or the Sessions list reads its state
- **THEN** it shows the normal dot and no limit note

### Requirement: CON-120 A model picker in the chat bar
The message box SHALL show the model of the chat (or thread, or the new one being drafted) as a button with a short
name (`claude-opus-5-5` as `Opus 5.5`) and a chevron (CON-163). It SHALL open a menu of the models that are on for the
chat's engine. A pick SHALL change only that chat and SHALL apply from its next message, after the answer running now;
other chats and new sessions SHALL NOT change.

#### Scenario: A stronger model for one chat
- **GIVEN** an open Claude chat on `sonnet`
- **WHEN** the owner picks `claude-opus-5-5` in the message box
- **THEN** the button shows `Opus 5.5` and the chat's next message runs with `--model claude-opus-5-5`
- **AND** a new session still starts on the engine's strong model (CON-419)

### Requirement: CON-133 A session and a thread keep their own model
A session or thread SHALL reopen on the model it last ran on or was set to (its own pick, a thread's routed model),
never on the model the page shows, until the owner changes it in its bar (CON-120) or CON-420 moves it. The chat's
model chip SHALL show the model Claude reports it runs when no strong model is known (CON-419: the console then passes
no `--model`).

#### Scenario: Sonnet stays
- **GIVEN** a session set to `claude-sonnet-5-5`
- **WHEN** it is closed and the owner opens it again while the page shows another model
- **THEN** it runs with `--model claude-sonnet-5-5` and its chip shows `Sonnet 5.5`

#### Scenario: A thread of one turn
- **GIVEN** a thread that started on the thread model `claude-opus-5-5` and answered once
- **WHEN** the owner opens it from its card
- **THEN** it runs on `claude-opus-5-5`

#### Scenario: The real model
- **GIVEN** a chat with no strong model known for its engine
- **WHEN** Claude starts and says it runs `claude-opus-5-5`
- **THEN** the chip shows `Opus 5.5`

### Requirement: CON-142 Every default model is kept on the PC
The main session's defaults (`main_engine`, `main_mode`, a local model in `main_model_claude` and `main_model_cloud`, where
`default` means none) SHALL be settings on the PC, returned as `main_defaults`. A model or effort picked for a new chat
SHALL be its own. Old defaults (`main_model_codex`, `main_effort_*`, `thread_model`, `thread_effort`, a project's
`main_model`, `thread_model`) SHALL be dropped. A save of other settings SHALL NOT change the defaults.

#### Scenario: Reload and restart
- **GIVEN** the owner sets the main permissions to plan
- **WHEN** the page reloads on another device, or the console restarts
- **THEN** the permissions are still plan, and `main_defaults` holds no effort and no cloud model but `default`

#### Scenario: Other settings
- **GIVEN** the main permissions plan
- **WHEN** the owner turns a model off in ⚙︎ Models or changes a thread setting
- **THEN** the main permissions are still plan

#### Scenario: Old values
- **GIVEN** a store with `thread_model` `opus` and `main_effort_claude` `high`
- **WHEN** the console starts
- **THEN** a new thread and a new session do not use them, and they are gone from the store after the next save

### Requirement: CON-297 The console never runs a model that is off
The console SHALL refuse a pick of a model that is off: the chat keeps its own model and shows "<model> is off in Settings ›
Models". A new chat with an off model SHALL start on the engine's strong model (CON-419), and a thread on the engine's
own default.

#### Scenario: A stale page picks an off model
- **GIVEN** gpt-5.6-luna is off
- **WHEN** a config message asks for gpt-5.6-luna in a chat on claude-opus-5-5
- **THEN** the chat stays on claude-opus-5-5 and shows "gpt-5.6-luna is off in Settings › Models"

#### Scenario: A new thread with an off model
- **GIVEN** gpt-5.6-luna is off
- **WHEN** a new chat opens with gpt-5.6-luna
- **THEN** it never runs gpt-5.6-luna

### Requirement: CON-352 A reasoning gauge beside the model
The composer SHALL show a round gauge beside the model. It SHALL open a labeled, stepped slider for Low, Medium, High,
Extra high and (Claude only) Max. The gauge SHALL show the chosen level, or the model's own level where none is set. A
fixed model such as Instant SHALL have no slider. The control SHALL work with keyboard and touch in either direction.

#### Scenario: Choose a level and reset it
- **WHEN** the owner opens the gauge in a Claude chat, picks Max and then Medium
- **THEN** the gauge moves to Max and back, and Escape returns focus to the gauge

#### Scenario: A GPT model
- **WHEN** the owner switches to Codex
- **THEN** the scale ends at Extra high, and picking Instant hides the gauge

### Requirement: CON-353 The next turn keeps the chat's own effort
A new chat SHALL start on medium effort (CON-419). The console SHALL keep each chat's choice with its model, even when
picked during a turn. It SHALL pass explicit levels as Claude's `--effort` or Codex's `model_reasoning_effort`. It SHALL
omit the override for single-level models and for a chat with no level.

#### Scenario: Close while busy
- **WHEN** the owner selects Extra high while Claude works and reopens the chat
- **THEN** it starts with `--effort xhigh` even if a new chat starts on medium

#### Scenario: Codex default and override
- **WHEN** the owner starts a Codex chat, chooses High and then switches to Instant
- **THEN** the first turn gets `model_reasoning_effort=medium`, the next one `high`, and Instant none

### Requirement: CON-403 Routing by capability and size
The router SHALL pick, in code, ordered models and an effort per task: the larger of `complexity` and `risk` sets the
lowest tier and the effort (CON-421). The owner's `project_route_rules`, then `route_rules`, SHALL apply: `required`
filters, `preferred` orders. The cheapest enough tier SHALL come first, never one below the lowest unless the hand pins
the model. The effort SHALL be one the model supports. Every pick SHALL have a short reason.

#### Scenario: A small edit
- **WHEN** a hand has `"category": "edit", "complexity": "low", "risk": "low"`
- **THEN** the thread runs a cheap model with low effort

#### Scenario: A complex architecture task
- **WHEN** a hand has `"category": "architecture", "complexity": "high", "risk": "high"`
- **THEN** the thread runs a strong model with high effort and the reason says why

#### Scenario: Preferred against required
- **GIVEN** the rule `{"category": "copy", "engine": "codex", "mode": "preferred"}` and Codex has no room
- **WHEN** a hand has `"category": "copy"`
- **THEN** the task runs on a fitting Claude model
- **AND** with `"mode": "required"` it waits for Codex instead

### Requirement: CON-411 Escalation
`[[console:control]] {"title", "action": "escalate"}` SHALL move a thread one step up from its next turn: effort up to
high, else the next tier, and only then xhigh or max. The console SHALL do so itself when a task ends unfinished after the
nudges with no new done step, or the checks of CON-409 fail. A failed start is tried again after `route_cooldown`, at
most `route_start_tries` times. One step per dispatch, at most `route_escalate_max` per task; never a pinned effort.

#### Scenario: No progress
- **GIVEN** a thread on a standard model at medium effort
- **WHEN** its turn ends with open checklist steps after two nudges and no step was done
- **THEN** its next turn runs at high effort and the main session is told

### Requirement: CON-414 Edit routing
Settings SHALL expose automatic routing, the main session's move near a limit (CON-420), global and project preferences and requirements, model ratings, quota bands and concurrency settings. Existing manual controls SHALL remain available. The API SHALL reject invalid policy before saving it.

#### Scenario: Invalid thresholds
- **WHEN** low is greater than high
- **THEN** the policy stays unchanged

## REMOVED Requirements

### Requirement: CON-416 Temporary planning
**Reason**: it moved the owner's strong main session to a weaker model, and each change lost the prompt cache.
**Migration**: CON-418 and CON-419: the main session runs the owner's pick; the three settings are dropped.
