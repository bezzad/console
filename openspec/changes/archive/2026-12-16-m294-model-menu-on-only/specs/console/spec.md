## ADDED Requirements

### Requirement: CON-294 The model menu lists only the models that are on
The chat's model menu (main chat and thread) SHALL read the models again each time it opens and list only the models that
are on in ⚙︎ Settings → Models (Claude, Codex, local). A chat already on a model turned off later SHALL keep it as its
current pick only. A part's "All on" or "All off" SHALL keep the other part's offs.

#### Scenario: A model turned off on another device
- **GIVEN** the page loaded while gpt-5.6-luna was on, and then it was turned off on another device
- **WHEN** the owner opens the model menu
- **THEN** the menu does not list gpt-5.6-luna

### Requirement: CON-297 The console never runs a model that is off
The console SHALL refuse a pick of a model that is off: the chat keeps its own model and shows "<model> is off in Settings ›
Models". A new chat or thread with an off model SHALL start on Default.

#### Scenario: A stale page picks an off model
- **GIVEN** gpt-5.6-luna is off
- **WHEN** a config message asks for gpt-5.6-luna in a chat on claude-opus-5-5
- **THEN** the chat stays on claude-opus-5-5 and shows "gpt-5.6-luna is off in Settings › Models"

#### Scenario: A new thread with an off model
- **GIVEN** gpt-5.6-luna is off
- **WHEN** a new chat opens with gpt-5.6-luna
- **THEN** it runs on Default

### Requirement: CON-295 A new model of an engine comes on by itself
A model the engine starts to offer (a signed-in Codex account's `models_cache.json`, CON-290; Claude's list of this
console version) SHALL show in ⚙︎ Settings → Models at once and SHALL be on. A model the owner turned off SHALL stay off,
and a custom model the owner removed SHALL stay off, even when the engine offers it later.

#### Scenario: Codex offers a new model
- **GIVEN** gpt-6.2-sol is off and Codex's cache lists only gpt-6.2-sol
- **WHEN** Codex's cache later also lists gpt-6.4-nova
- **THEN** gpt-6.4-nova is listed and on, and gpt-6.2-sol stays off

#### Scenario: A removed custom model
- **WHEN** the owner removes the custom model gpt-x and Codex later offers gpt-x
- **THEN** gpt-x is listed but off
