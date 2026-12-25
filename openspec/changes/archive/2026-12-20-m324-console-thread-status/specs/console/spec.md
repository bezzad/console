## MODIFIED Requirements

### Requirement: CON-139 A thread stopped by the limit says so
A Claude or Codex thread whose turn ends on a usage limit SHALL be `limited` with the reset when known. Its card SHALL show the limit. Its parent SHALL receive the short report of CON-327 with the worker's engine and account, even across engines. Other errors SHALL send a short failure reason even without a reply. Only genuine reply text may accompany it. Raw errors and quota notices SHALL stay out of reports, compacts and carries (CON-138).

#### Scenario: Thread limit
- **GIVEN** a thread working on an account
- **WHEN** the account hits its limit
- **THEN** its card says "Usage limit · resets 14:30"
- **AND** the main session gets no message with the limit text, only the line of CON-327

#### Scenario: Codex worker under Claude
- **WHEN** a Codex worker sends an error and turn failure for the same usage limit
- **THEN** its Claude parent hears once which Codex account paused and when it resets, or that the time is unknown
- **AND** the queue lists the task as limited and keeps it for continuation

## ADDED Requirements

### Requirement: CON-333 A thread reports an interruption
The console SHALL tell the parent once in a short `[Console thread]` message when a worker stops or fails, including a lost process after restart. The message SHALL give its title, state, reason and current queue. A control result counts as the report. Recovery SHALL keep existing limit pauses.

#### Scenario: Interrupted by restart
- **WHEN** the console starts with a previously running worker
- **THEN** the parent hears it stopped because the console restarted, and the task stays stopped

#### Scenario: No successful reply
- **WHEN** the worker fails without answering
- **THEN** the parent hears the failure and its cause without engine diagnostics

### Requirement: CON-334 The parent sees the actual turn
The parent queue and public task states SHALL show running only for a busy worker with a live engine process. They SHALL distinguish launch, permission, question, inactivity and usage limits. Both parent engines SHALL be instructed to claim running only on current evidence, report stops and limits immediately and suggest continuing after reset or switching the worker's account.

#### Scenario: Waiting for the owner
- **WHEN** the worker needs permission or asks a question
- **THEN** the parent hears which input is needed and the queue shows the wait

#### Scenario: Evidence for the owner
- **WHEN** a main session on Claude or Codex receives its instructions
- **THEN** they require current evidence and prompt notice of a stop or limit with recovery options

### Requirement: CON-335 A quiet turn is visible
After a configurable interval without output from a working engine, the console SHALL tell the parent once per quiet spell and show the inactivity on the card. Output SHALL clear the warning. Silence alone SHALL NOT stop the process or free a slot.

#### Scenario: A long command
- **WHEN** a live worker produces no output past the configured interval over several scheduler passes
- **THEN** the parent hears once about the silence, and the worker can finish normally
