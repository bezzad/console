## ADDED Requirements

### Requirement: CON-570 Independent minimum for AI Gateway requests
Text and project requests SHALL use the inclusive `gateway_quota_min` percentage of remaining quota, independent of thread bands and recovery margin. Full accounts remain unavailable. Shared places, account and model restrictions, unknown quota rules and thread policy SHALL stay unchanged. Settings › AI Gateway SHALL save whole percentages from 1 to 99, default 2 even on upgrade, and immediately recheck waiting requests.

#### Scenario: Room below the thread minimum
- **GIVEN** a thread minimum of 20% and a Gateway minimum of 2%
- **WHEN** an otherwise available account has 17% or exactly 2% left
- **THEN** either kind of request can start, even after a low reading, while a new thread waits
- **AND** at 1% or zero both kinds of request wait

#### Scenario: Change while queued
- **GIVEN** a request waiting at 17% with the Gateway minimum at 20%
- **WHEN** the owner lowers the minimum to 17%
- **THEN** the request starts without a restart or another request

#### Scenario: Saved setting
- **WHEN** the owner opens AI Gateway after upgrading
- **THEN** the minimum starts at 2%, rejects fractions and out-of-range values and keeps a saved choice after reload

#### Scenario: Find both limits
- **WHEN** the owner opens AI accounts in Persian or English
- **THEN** one line shows both current limits and opens the corresponding settings section for each
