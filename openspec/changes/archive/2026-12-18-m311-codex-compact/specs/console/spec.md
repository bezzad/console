## ADDED Requirements

### Requirement: CON-315 Summarize a Codex chat
An idle Codex chat SHALL offer Summarize and clear (CON-272). The confirmed action SHALL use the selected Codex
model and account, include the conversation across engines (CON-313), and keep the session id and thread links.
After success the chat SHALL reopen with the summary block (CON-274) and continue from that summary.
On failure the conversation and its context SHALL stay intact.

#### Scenario: Confirm in a Codex chat
- **GIVEN** a Codex session with messages
- **WHEN** the owner presses Summarize and clear or types `/compact` in the composer
- **THEN** the console asks for confirmation and cancelling leaves the chat alone
- **AND** confirming starts the same summary operation in either case

#### Scenario: A message waits for the Codex summary
- **GIVEN** a chat started on Codex
- **WHEN** the owner confirms the summary and sends another message while it runs
- **THEN** the message goes once after the summary in fresh Codex context under the same session id
- **AND** the reopened history starts with the three lists and includes the new turn

#### Scenario: A mixed chat and a pending model pick
- **GIVEN** a Claude session with Codex turns and a GPT model selected while a reply finishes
- **WHEN** the owner summarizes the idle chat
- **THEN** the selected Codex model receives both parts in order and the old messages disappear after success

#### Scenario: An incomplete summary
- **GIVEN** a Codex chat with messages
- **WHEN** the summary process fails or returns an empty or incomplete answer
- **THEN** the chat reports failure and its original history and Codex thread still work
- **AND** a `turn.failed` event frees the chat immediately even if Codex stays open (CON-280)
