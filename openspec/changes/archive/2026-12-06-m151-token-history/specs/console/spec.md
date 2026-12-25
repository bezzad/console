## ADDED Requirements

### Requirement: CON-73 Token history
The console SHALL have a Token history page, opened from ⚙︎ Settings and the usage popover, that counts the tokens of every Claude transcript (subagents included) and Codex session on the PC by engine, model and local day, for the last 1, 7, 30 or 90 days, for all engines or one. Tokens SHALL be split into input, cache read, cache write and output. It SHALL show the total, sessions, each engine's share, a chart, a type bar and a table by model or day, store nothing and show no cost.

#### Scenario: Two engines
- **GIVEN** a Claude transcript with one answer written on two lines, and a Codex session with two `token_count` events where the second repeats the first
- **WHEN** the page asks for the last 7 days
- **THEN** the answer counts the Claude answer once and the Codex tokens once, each under its engine and model

#### Scenario: One engine
- **WHEN** the page asks for engine `codex`
- **THEN** only Codex models and Codex sessions are counted

#### Scenario: Read once
- **GIVEN** a transcript already read
- **WHEN** a line is added to it and the page asks again
- **THEN** only the new line is read, and its tokens are added

#### Scenario: Old work
- **GIVEN** an answer 40 days old
- **WHEN** the page asks for the last 30 days
- **THEN** it is not counted; for 90 days it is

#### Scenario: A wrong range
- **WHEN** the page asks for 5 days or an unknown engine
- **THEN** it gets 400

#### Scenario: From Settings
- **WHEN** the owner opens ⚙︎ Settings and presses Token history
- **THEN** the page shows the total, the chart and the table by model, in both languages and both themes
