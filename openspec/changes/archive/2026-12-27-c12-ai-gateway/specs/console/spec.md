## ADDED Requirements

### Requirement: CON-500 The AI Gateway has a port of its own
The console SHALL offer the API of `docs/AI-GATEWAY.md` on 127.0.0.1 only, on `gateway_port`, only while `gateway_on` (off by default) and the console are on. That port SHALL serve no other route of the console, and the console's own port SHALL not serve the API. A port in use SHALL be shown in Settings and tried again; the console SHALL go on and SHALL never take another port. Turning it off SHALL close the port at once and cancel every open request.

#### Scenario: Off after an install
- **WHEN** a new console starts
- **THEN** nothing listens on `gateway_port`

#### Scenario: Two doors
- **GIVEN** the gateway is on
- **WHEN** a request with a right token asks the gateway for `/api/state`, `/` or `/sse/term`, and one with a right cookie asks the console's port for `/api/v1/ai/requests`
- **THEN** each gets 404

#### Scenario: Port in use
- **GIVEN** another program has the port
- **WHEN** the owner turns the gateway on
- **THEN** the console works, Settings says that the port is in use, and the gateway opens when the port is free

#### Scenario: Turned off
- **GIVEN** a running and a queued request
- **WHEN** the owner turns the gateway off
- **THEN** both are `cancelled` with `gateway_off` and the port is closed

### Requirement: CON-501 The gateway's token
Every call SHALL need `Authorization: Bearer` with the gateway's token: 32 random bytes or more, compared in constant time. The token SHALL be only in one file that only the user can read (0600; on Windows an access list with the same effect), made when the gateway is first turned on. The console SHALL show the file's path and never the value. A new token SHALL end the old one at once. A file that others can read SHALL refuse every call.

#### Scenario: Wrong token
- **WHEN** a call has no token, a wrong one, or the right one in the query
- **THEN** it gets 401 `unauthorized`

#### Scenario: Replaced
- **WHEN** the owner makes a new token, in Settings or with `console gateway token`
- **THEN** the next call with the old token gets 401 and one with the new token works, without a restart

#### Scenario: Readable by others
- **GIVEN** the token file has the mode 0644
- **WHEN** a call has the right token
- **THEN** it gets 503 `token_unsafe`

### Requirement: CON-502 No web page and no tunnel
The gateway SHALL refuse with 403, before it looks at the token or reads the body: a `Host` that is not `127.0.0.1` or `localhost` with its port, any `Origin` or `Sec-Fetch-*` header, and any `Forwarded`, `Via`, `X-Forwarded-*`, `X-Dalan-*` or `X-Tunnel-Proof` header. It SHALL never send a CORS header or read or set a cookie.

#### Scenario: A web page
- **WHEN** a call has a right token and an `Origin` header, also `null` or the gateway's own address
- **THEN** it gets 403 `browser_refused` with no `Access-Control-*` header

#### Scenario: DNS rebinding
- **WHEN** a call has a right token and the `Host` `evil.example:8793`, `127.0.0.1` with another port, or none
- **THEN** it gets 403 `host_refused`

#### Scenario: Through a tunnel
- **WHEN** a call has a right token and one of the headers of a proxy, even empty
- **THEN** it gets 403 `forwarded_refused`

### Requirement: CON-503 Limits before work
The gateway SHALL limit connections at once, the time to send a call, the body, new requests and other calls per minute, wrong tokens per minute and waiting requests, each by a setting. Over a limit it SHALL answer 413 or 429 with its code, start nothing and keep nothing. Wrong tokens SHALL never stop a call with the right one.

#### Scenario: Too big
- **WHEN** a POST says a `Content-Length` over `gateway_body_kb`
- **THEN** it gets 413 `body_too_large` and the body is not read

#### Scenario: Queue full
- **GIVEN** `gateway_queue_max` requests wait
- **WHEN** one more comes
- **THEN** it gets 429 `queue_full` with `Retry-After`, and no chat is made

#### Scenario: Someone guesses
- **GIVEN** more than `gateway_fail_max` wrong tokens in a minute
- **THEN** the next wrong one gets 429, the right one still works, and the log has one line with a count, not one for each

#### Scenario: A slow caller
- **WHEN** a call is not whole after `gateway_read_timeout` seconds
- **THEN** its connection is closed

### Requirement: CON-504 Ask for an answer
`POST /api/v1/ai/requests` SHALL take the fields of `docs/AI-GATEWAY.md` with their defaults, save the request, and answer 202 with a random `request_id` at once, never after the AI. A wrong or unknown field, account, model or effort SHALL be refused with its code, and nothing SHALL be saved or run.

#### Scenario: Only what is needed
- **WHEN** a program posts only `source` and `prompt`
- **THEN** it gets 202 and `queued`, and the request has engine and model `auto`, effort `medium` and 600 seconds

#### Scenario: A slow AI
- **GIVEN** an AI that answers after 30 seconds
- **WHEN** a program posts a request
- **THEN** the 202 comes before the AI has answered

#### Scenario: A wrong field
- **WHEN** a body has `"tools": true`, an empty prompt, or `"effort": "huge"`
- **THEN** it gets 400 and no request exists

### Requirement: CON-505 The same request once
With an `Idempotency-Key`, a POST with the same `source`, key and body SHALL give the first request with 200 and run nothing, also at the same moment and after a restart, while that request is kept. The same key with another body SHALL get 409 `idempotency_conflict`. The same body means the same fields with the same values, in any order; the sealed record SHALL keep a hash of it for this, and the hash SHALL never be logged.

#### Scenario: The answer was lost
- **GIVEN** a POST with a key whose answer never arrived
- **WHEN** the program sends it again, also after a restart of the console
- **THEN** it gets the same `request_id` and there is one chat

#### Scenario: Two at once
- **WHEN** ten equal POSTs with one key come at the same time
- **THEN** all have one `request_id` and one chat runs

### Requirement: CON-506 Read a request
`GET /api/v1/ai/requests/{request_id}` SHALL give `status` (`queued`, `running`, `completed`, `failed`, `cancelled` or `timeout`), `result`, `engine`, `model` and `error` as in `docs/AI-GATEWAY.md`. A final status SHALL never change. `result` SHALL be set only when `completed`, and `error` with a stable code only for the other final ones.

#### Scenario: From start to end
- **WHEN** a program reads a request while it waits, runs and is done
- **THEN** it gets `queued`, `running`, then `completed` with the answer and the engine and model that really ran

#### Scenario: Unknown
- **WHEN** the id is unknown or malformed
- **THEN** it gets 404 `not_found`

### Requirement: CON-507 Cancel a request
`POST /api/v1/ai/requests/{request_id}/cancel` SHALL stop a request: a queued one SHALL never run, and the program of a running one SHALL end. It SHALL be `cancelled` with `cancelled_by_client`; the owner's Stop, End or close of the chat gives `cancelled_by_owner`. A final request SHALL stay as it is, with 200.

#### Scenario: While it runs
- **WHEN** a program cancels a running request
- **THEN** it gets 200 and `cancelled`, the AI's process is gone, and a late answer changes nothing

#### Scenario: Too late
- **WHEN** a program cancels a completed request
- **THEN** it gets 200 with `completed` and the result

### Requirement: CON-508 Each request is a new chat of the console
Each request SHALL run once, in a new chat with no history and nothing of another chat. It SHALL use the runner, the accounts with their sign-in, and the Network connection of the console's normal chats.

#### Scenario: Two requests
- **GIVEN** a request that said "the word is apple"
- **WHEN** a second one asks for the word
- **THEN** it is a new session, and nothing the engine gets has "apple"

#### Scenario: Through the Network
- **GIVEN** a connection is on in Settings › Network
- **WHEN** a request runs, on Claude or Codex
- **THEN** its process has the console's local proxy address, as a normal chat has

### Requirement: CON-509 One queue for threads and requests
Requests SHALL wait in the console's one scheduler (CON-404 to CON-406): they SHALL share the places and the room of each account with the threads, at most `gateway_parallel` at once. With `auto` the router SHALL pick the model (CON-401 to CON-403). A named account SHALL be the only one tried. A suspended account SHALL never be used (CON-497). A usage limit during the run SHALL end it with `usage_limit`; it SHALL not run again.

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

### Requirement: CON-510 Text only, by the engine's own options
A chat of the gateway SHALL give the AI no tool that runs a command, reads or changes a file, reaches the network or starts another agent, by options of the engine and never by a sentence in the prompt. A tool that is called anyway SHALL be denied and end the request with `tool_refused`.

#### Scenario: No tools
- **WHEN** a request runs, on Claude or Codex
- **THEN** the call to the model offers no such tool

#### Scenario: A file named in the prompt
- **WHEN** the prompt has `@/home/me/secret.txt`, `$skill`, or starts with `/compact`
- **THEN** the model gets these words as they are, no file or skill is read, and no command runs

#### Scenario: A tool in spite of all
- **WHEN** the engine reports a tool call or asks for a permission during a request
- **THEN** it is denied, the process ends, and the request is `failed` with `tool_refused`

### Requirement: CON-511 Nothing of the owner in a request
A request's AI SHALL get only the system prompt, the prompt and what the engine itself adds. It SHALL get none of the console's memory and rules, CLAUDE.md or AGENTS.md, hooks, skills, plugins, MCP servers or the engine's own memory. Its folder SHALL be empty and of no project. The console's markers in an answer SHALL be plain text. No prompt SHALL be on a command line.

#### Scenario: Marked texts
- **GIVEN** a marked text in the console's memory, the user's CLAUDE.md and AGENTS.md, a skill, a hook and an MCP server
- **WHEN** a request runs, on Claude or Codex
- **THEN** no marked text reaches the model and no hook or MCP server starts

#### Scenario: A marker in the answer
- **WHEN** an answer has `[[console:remember]] x`, `[[console:end]]`, a handed task, an attachment or a pull request link
- **THEN** `result` has it as it is; nothing is proposed, ended, started, attached or watched

### Requirement: CON-512 Only the final answer
`result` SHALL be the text of the AI's final answer and nothing else: no thinking, earlier message, tool report, notice or system message. No answer SHALL be `failed` with `empty_answer`, and one over `gateway_result_kb` `result_too_large`, never a cut text.

#### Scenario: Words before the answer
- **WHEN** the engine sends thinking and a message, then its final answer
- **THEN** `result` is only the final answer

#### Scenario: A limit notice
- **WHEN** the engine answers with its usage limit notice
- **THEN** the request is `failed` with `usage_limit` and `result` is null

### Requirement: CON-513 Two times
`timeout_seconds` (`gateway_timeout` when not given, at most `gateway_timeout_max`) SHALL count from the start of the run; at its end the process SHALL be stopped and the request is `timeout` with `run_timeout`. The wait SHALL have its own limit, `gateway_queue_timeout`, from the POST and through a restart: `queue_timeout`.

#### Scenario: A long wait
- **GIVEN** a request with 10 seconds that waited 60 seconds for a place
- **WHEN** it starts and the AI answers in 5 seconds
- **THEN** it is `completed`

#### Scenario: A long run
- **WHEN** the AI works longer than `timeout_seconds`
- **THEN** the request is `timeout` with `run_timeout`, its process is gone, and a late answer changes nothing

### Requirement: CON-514 A restart never runs a request twice
The console SHALL save that a request runs before it starts the engine. After any stop, also a crash, a queued request SHALL go on, one that was running SHALL be `failed` with `interrupted_by_restart` and never run again, and a final one SHALL read the same. This SHALL be done before the port opens. An automatic update SHALL wait for a running request (CON-67).

#### Scenario: Killed
- **GIVEN** a running and a queued request
- **WHEN** the console is killed and starts again
- **THEN** the first is `failed` with `interrupted_by_restart`, the second runs once, and the engine was started once for each

### Requirement: CON-515 A request's chat in the console
The chat SHALL be on the Sessions page in the section of its program (CON-129), with the request's title and a badge that says it came through the API, and SHALL be followed live as any chat. It SHALL stay text only for ever, also opened again, copied or carried on; the Terminal tab SHALL not open it. While the request is open the owner SHALL only be able to stop it; a later message SHALL not change the result.

#### Scenario: Follow it
- **WHEN** ArcaneBot's request runs
- **THEN** the section ArcaneBot has its chat with its title, and the opened chat shows the answer as it comes

#### Scenario: The owner writes in it
- **GIVEN** a completed request
- **WHEN** the owner opens its chat and asks it to run a command
- **THEN** the AI has no tools, and the request's result is as before

### Requirement: CON-516 Settings of the gateway
Settings › AI Gateway SHALL have a switch, the port, the state (on, off, port in use), the path of the token file with Copy, New token, which asks first, and which engines passed the check (CON-519). `console gateway` SHALL show whether it is on, its address and the token file's path, never the token, and SHALL switch it, set the port, make a token and set each `gateway_*` limit. The page's routes SHALL be behind the console's lock and CSRF check, and SHALL never give the token.

#### Scenario: Turn on
- **WHEN** the owner turns the switch on
- **THEN** the token file exists, the port answers, and the page shows the address and the path

#### Scenario: Without the lock
- **WHEN** a call to `/api/gateway` has the gateway's token but no login of the console
- **THEN** it gets 401

#### Scenario: A wrong port
- **WHEN** the owner sets the console's own port, or 80
- **THEN** it is refused and the old one stays

### Requirement: CON-517 No secret in a log
No log, error or report of the console SHALL have the gateway's token, a prompt, a system prompt, a title or an answer of a request. The activity log SHALL have for each request its id, source, engine, model, account, status, error code and sizes, and each change of the switch, port and token without its value.

#### Scenario: Look for them
- **GIVEN** a request with a marked prompt, title and answer, and a refused token
- **WHEN** the activity log, the errors of the health check and stderr are read
- **THEN** none of the marked texts and no token is there, and the request's id is

### Requirement: CON-518 How long a request is kept
Requests SHALL be sealed files of their own in the console's folder; the version of the store SHALL stay. The prompts SHALL leave the file when the request is final. A final request SHALL be deleted after `gateway_keep_hours`, or earlier as the oldest over `gateway_keep_max`; its chat SHALL stay.

#### Scenario: Too old
- **WHEN** `gateway_keep_hours` have passed since a request ended
- **THEN** a read gets 404 `not_found` and its chat is still in the console

#### Scenario: The version before
- **GIVEN** a console with requests
- **WHEN** the version before starts on the same folder
- **THEN** it starts and has its settings and sessions

### Requirement: CON-519 The console checks that an engine is text only
Before an engine's first request, and again after a start of the console or a change of the engine's program, the console SHALL check CON-510 and CON-511 on the installed program, with a made-up key and a model server of its own on this computer: no account, no usage. An engine that does not pass, or gives no answer in `gateway_check_timeout`, SHALL not be used: left out for `auto`, else refused with `text_only_unavailable`.

#### Scenario: An engine that changed
- **GIVEN** a new version of an engine that offers a tool in spite of the options
- **WHEN** a request names this engine, and another says `auto`
- **THEN** the first ends with `text_only_unavailable`, the second runs on the other engine, and Settings says why

#### Scenario: No account in the check
- **WHEN** the check runs
- **THEN** the engine gets no token or sign-in of an account, and nothing leaves the computer

## MODIFIED Requirements

### Requirement: CON-33 One memory for every account and engine
The console SHALL keep a memory of rules, each for all projects or one project, in the sealed store (CON-04), at
most `memory_chars` characters together. Every Claude SHALL get its project's memory in its system prompt, and every
Codex chat before its first turn and after a change, on any account, model or engine; a change SHALL reach an open
chat at its next message. A chat of the AI Gateway SHALL get none of it (CON-511). ⚙︎ Settings → Memory and `console memory` SHALL show and change it, audited (CON-07).

#### Scenario: Claude gets it
- **GIVEN** the memory "never push to main" for all projects
- **WHEN** a chat starts its Claude on any account
- **THEN** its system prompt has "never push to main"

#### Scenario: After an account switch
- **GIVEN** a chat with the memory in its prompt
- **WHEN** the page switches it to another account
- **THEN** the new Claude's system prompt has the same memory

#### Scenario: Codex gets it
- **WHEN** a chat sends its first message to Codex
- **THEN** the prompt Codex gets starts with the memory

#### Scenario: One project
- **GIVEN** a rule for the project `work`
- **WHEN** a chat of another project starts
- **THEN** its prompt does not have that rule

#### Scenario: Too long
- **WHEN** a rule would make the memory longer than `memory_chars`
- **THEN** it is refused and the memory stays as it was

#### Scenario: A request of another program
- **GIVEN** a rule for all projects
- **WHEN** a request of the AI Gateway runs, on Claude or Codex
- **THEN** nothing the engine gets has that rule

### Requirement: CON-128 The app that made a session
The console SHALL give every listed session a `source`: `app:<Name>` when a program asked for it through the AI Gateway, from the request's `source`, made readable; else `console` when this console made it (CON-110); else `app:<Name>` when it saw the session's `claude` running under another program, recorded once; else from the transcript's `entrypoint` (`cli`, `desktop`, `vscode`) or Codex's `originator` (`codex`, `vscode`); else `other`. A source SHALL never be guessed from the title, folder or prompt.

#### Scenario: How the app is seen
- **GIVEN** a running `claude` with `~/.claude/sessions/<pid>.json`
- **THEN** its parent processes are read up to the first terminal or `systemd`; shells, `env` and `timeout` are skipped; the topmost program left names the app, made readable (`arcane-bot` → `ArcaneBot`)

#### Scenario: Codex
- **GIVEN** a Codex session file
- **THEN** it is `console` when it is a thread the console drove, `codex` for `codex-tui` or `codex_cli_rs`, `vscode` for `codex_vscode`, else `other`

#### Scenario: A bot's headless session
- **GIVEN** a program `my-bot` that runs `claude -p` for session S
- **WHEN** the console lists the sessions while it runs, and again after it ended
- **THEN** S has source `app:MyBot` both times

#### Scenario: Claude Code in a terminal
- **GIVEN** a transcript whose lines say `"entrypoint":"cli"`, never seen running
- **THEN** its source is `cli`

#### Scenario: Unknown
- **GIVEN** a headless transcript (`sdk-cli`) never seen running and not made by the console
- **THEN** its source is `other`

#### Scenario: Made here
- **WHEN** the console starts a session that is not a request of the AI Gateway
- **THEN** its source is `console`, whatever ran it

#### Scenario: Asked through the AI Gateway
- **WHEN** a request with the source `arcane-bot` runs, on Claude or Codex
- **THEN** its session has the source `app:ArcaneBot`, also after a restart, and the token history counts it there
