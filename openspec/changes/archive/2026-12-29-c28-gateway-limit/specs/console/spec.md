## MODIFIED Requirements

### Requirement: CON-138 A limit or error notice is not chat content
A usage-limit or API error message from Claude (Claude Code's `<synthetic>` message, `isApiErrorMessage`) SHALL be a
notice: the chat and its history show it as one note, red until reset (CON-573), never as a reply. It SHALL NOT be a turn's reply, a
thread's result, a part of a carried text (CON-101) or of the other engine's context. A console `/compact` SHALL tell
Claude to leave such notices out of its summary. A limit notice SHALL mark the chat limited (CON-98).

#### Scenario: Limit hit
- **GIVEN** a chat
- **WHEN** Claude says "You've hit your 5-hour limit · resets 10:10pm (Asia/Tehran)"
- **THEN** the chat shows it as a red note, and the chat is limited
- **AND** a carry of the chat to another account leaves the text out

### Requirement: CON-508 Each request is a new chat of the console
Except for a refusal before work (CON-572), each request SHALL run once, in a new chat with no history and nothing of another chat. It SHALL use the runner, the accounts with their sign-in, and the Network connection of the console's normal chats.

#### Scenario: Two requests
- **GIVEN** a request that said "the word is apple"
- **WHEN** a second one asks for the word
- **THEN** it is a new session, and nothing the engine gets has "apple"

#### Scenario: Through the Network
- **GIVEN** a connection is on in Settings › Network
- **WHEN** a request runs, on Claude or Codex
- **THEN** its process has the console's local proxy address, as a normal chat has

### Requirement: CON-509 One queue for threads and requests
Requests SHALL wait in the console's one scheduler (CON-404 to CON-406): they SHALL share the places and the room of each account with the threads, at most `gateway_parallel` text and `gateway_project_parallel` project requests at once. With `auto` the router SHALL pick the model (CON-401 to CON-403). A named account SHALL be the only one tried. A suspended account SHALL never be used (CON-497). A usage limit SHALL end it with `usage_limit` unless CON-572 applies.

#### Scenario: The last place
- **GIVEN** one free place, a waiting thread task and a waiting request
- **WHEN** the queue moves
- **THEN** exactly one of them starts

#### Scenario: No room
- **GIVEN** every account is full
- **WHEN** a request comes
- **THEN** it stays `queued` and starts by itself when an account has room

#### Scenario: Suspended
- **WHEN** a request names a suspended account, or its account is suspended while it waits
- **THEN** it gets 422, or ends `failed`, with `account_suspended`

### Requirement: CON-512 Only the final answer
`result` SHALL be the text of the AI's final answer and nothing else: no thinking, earlier message, tool report, notice or system message. No answer SHALL be `failed` with `empty_answer`, and one over `gateway_result_kb` `result_too_large`, never a cut text.

#### Scenario: Words before the answer
- **WHEN** the engine sends thinking and a message, then its final answer
- **THEN** `result` is only the final answer

#### Scenario: A limit notice
- **WHEN** a named account answers with its usage limit notice
- **THEN** the request is `failed` with `usage_limit` and `result` is null

## ADDED Requirements

### Requirement: CON-571 Known room comes first
For a gateway model the scheduler SHALL prefer an eligible account with known room to one with unknown usage, even the default. It SHALL keep an account that refused a gateway request for usage full until its known reset.

#### Scenario: An old reading
- **WHEN** the default has stale usage and another eligible account has known room
- **THEN** the gateway picks the second account

#### Scenario: A late reading
- **WHEN** a gateway account refused until a known reset and a usage read shows room before then
- **THEN** the scheduler still skips the account

### Requirement: CON-572 A refusal before work
On a clear usage refusal before any answer text or tool, an unpinned text or project request SHALL return to the queue with its ID, original queue deadline and any engine and model choices. It SHALL wait for known room and skip each refusing account until its reset, or for this request if unknown. A named account, any work or doubt SHALL end in `usage_limit`. Cancellation, timeout and switching off SHALL win.

#### Scenario: Another account
- **WHEN** the first account refuses before work and a second has room
- **THEN** the same request completes on the second account

#### Scenario: No room
- **WHEN** all fitting accounts refuse before work
- **THEN** the request waits without looping, even after restart, until room, cancellation, timeout or switch-off

#### Scenario: Work may have started
- **WHEN** an answer, streamed fragment, tool or unknown event precedes the refusal
- **THEN** the request fails once with no result

### Requirement: CON-573 A past limit looks past
In the chat and history a usage limit notice SHALL show when it happened if known. Once its known reset passes the line SHALL say so in muted text in Persian or English. A current limit SHALL remain red.

#### Scenario: Reopen after reset
- **WHEN** the owner sees a limit before reset and reads it again after reset
- **THEN** the red line with the time becomes a muted past limit with that time
