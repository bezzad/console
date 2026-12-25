## ADDED Requirements

### Requirement: CON-278 A local Codex gateway that is off
Before a Codex turn, when the `config.toml` of the account's Codex folder picks a `model_provider` whose `base_url` is a
loopback address and nothing accepts a connection there, the console SHALL run that turn with `-c model_provider="openai"`,
SHALL show one info notice that names the gateway, and SHALL write `codex_gateway_off` to the audit log. A gateway that
answers, or one on another host, SHALL be used as set.

#### Scenario: The gateway is off
- **GIVEN** `model_provider = "caveman"` with `base_url = "http://127.0.0.1:8787/chatgpt"` and nothing on port 8787
- **WHEN** the owner sends a message in a Codex chat
- **THEN** Codex runs with `model_provider="openai"`, answers, and the chat shows a grey line naming `caveman (127.0.0.1:8787)`

#### Scenario: The gateway runs
- **GIVEN** the same config and the gateway listens on port 8787
- **WHEN** the owner sends a message
- **THEN** Codex runs as set, through the gateway, with no notice

### Requirement: CON-279 A Codex account's own models list
A named Codex account's folder SHALL keep its own `models_cache.json`: it SHALL never be linked to the PC's Codex folder,
and a link left by an older console SHALL be removed before the next run.

#### Scenario: A link from an older console
- **GIVEN** an account folder whose `models_cache.json` links to `~/.codex/models_cache.json`
- **WHEN** a Codex turn starts on that account
- **THEN** the link is gone, the PC's file is unchanged, and the other entries stay linked

### Requirement: CON-280 A Codex failure in one short line
A failed Codex turn SHALL show one short red line: a request that never reached its address SHALL say "cannot reach <address>
(is it running?)"; the same error SHALL NOT show twice; Codex's log lines on stderr SHALL NOT show. On `turn.failed` the
console SHALL end the turn at once, so the chat is free for the next message.

#### Scenario: The address does not answer
- **GIVEN** Codex reports "stream disconnected before completion: error sending request for url (http://127.0.0.1:8787/chatgpt/responses)"
- **WHEN** the turn fails
- **THEN** the chat shows only "Codex: cannot reach http://127.0.0.1:8787 (is it running?)" and the next message is sent, never "still answering"
