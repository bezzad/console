## ADDED Requirements

### Requirement: CON-417 The summary question says its cost
Before a manual summary (CON-272, or `/compact` typed in a Claude or Codex chat) the console SHALL ask in its own box: what happens,
that earlier messages cannot return to the model's memory, that the account's limit pays for reading the context again,
and its size in tokens or "unknown", with no price. Cancel SHALL be focused and nothing sent until the red button.

#### Scenario: A tap by mistake
- **GIVEN** an open Claude chat with 50,000 tokens of context
- **WHEN** the owner taps Summarize and clear
- **THEN** the box shows the effect, the cost and "50k" tokens, with Cancel focused
- **AND** Enter, Escape or Cancel closes it and nothing is sent

#### Scenario: Unknown size
- **GIVEN** a Codex chat, which has no context size
- **WHEN** the owner taps Summarize and clear
- **THEN** the box says the context size is unknown
