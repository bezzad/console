## ADDED Requirements

### Requirement: CON-360 A thread's own account switch continues its task
When the owner switches a thread's Claude or Codex account in the thread's own chat, the console SHALL act as "Switch
account and continue" (CON-327): a task a usage limit paused, or that stopped by itself, SHALL go on once in the same
session, and the switch itself SHALL send nothing. An owner's or main session's stop, a question and a permission wait
SHALL stay as they are.

#### Scenario: A limited Claude thread
- **GIVEN** the thread "Wall" limited on `rs1`
- **WHEN** the owner opens its chat and picks the account `rs2` there
- **THEN** "Wall" goes on once on `rs2` in the same session, the "account was switched" message is not sent, the main chat stays on `rs1` and gets one line

#### Scenario: A limited Codex thread
- **GIVEN** a Codex thread limited by the quota of `quota8`
- **WHEN** the owner picks the Codex account `quota9` in its chat
- **THEN** it goes on once on `quota9`

#### Scenario: The owner's stop is kept
- **GIVEN** a thread the owner stopped
- **WHEN** the owner picks another account in its chat
- **THEN** the thread stays stopped and nothing is sent
