## ADDED Requirements

### Requirement: CON-538 Owner control of project chats
Settings › AI Gateway and `console gateway` SHALL let only the owner allow project chats (off on installation or upgrade), pick a chat mode (initially `acceptEdits`) and change the project running limit (initially one). The page SHALL confirm Full access. A request SHALL never set mode, tools, engine arguments or environment.

#### Scenario: An existing token
- **WHEN** a program names a project before the owner allows project chats
- **THEN** the gateway returns 422 `projects_off` and starts nothing

#### Scenario: The owner changes their mind
- **WHEN** the owner cancels the Full access question
- **THEN** the previous mode stays

### Requirement: CON-539 Only a registered project
The optional `project` SHALL name one registered project (first folder) or give the full path of a registered folder after resolving links. Unknown, ambiguous and missing folders SHALL give distinct 422 errors. The same project and folder MUST still be valid at launch.

#### Scenario: Shared folder
- **WHEN** the path belongs to two projects
- **THEN** the gateway returns 422 `project_ambiguous`

#### Scenario: Unregistered folder
- **WHEN** a program names a subfolder or a link outside the registered folders
- **THEN** the gateway returns 422 `unknown_project`

### Requirement: CON-540 Files for the AI
Only a project request SHALL take `files`, a bounded array of paths relative to its selected folder. Absolute paths, parent traversal and links out SHALL be refused. The list SHALL tell the AI what to work on without restricting its other tools.

#### Scenario: A path changes
- **WHEN** a link replaces a folder while the request waits and points outside the project
- **THEN** the request fails with `invalid_file` before the engine runs

### Requirement: CON-541 A normal project chat
A project request SHALL open a new chat with its project, program name, chosen account, normal tools, agents, skills, settings, environment, network and deny rules. Its system prompt SHALL add to the normal instructions. An unsupported mode SHALL give `mode_unsupported`. The chat SHALL show questions and permissions while the request stays running. The owner can stop it. Only the exact final answer SHALL go to the client.

#### Scenario: A tool is refused
- **WHEN** the owner refuses a tool and answers a question
- **THEN** the AI can finish and the client gets the final text with its line breaks

#### Scenario: A Codex project
- **WHEN** a program names a Codex account with a supported mode
- **THEN** the chat runs in the project on that account with its normal protected paths

### Requirement: CON-542 Account and project choices
Authenticated `GET /api/v1/ai/options` SHALL list accounts with name, engine and usability and, only while enabled, project names. It SHALL expose no path, email or token. The usual Host, browser, proxy, authentication and rate checks SHALL apply.

#### Scenario: Untrusted call
- **WHEN** a browser, a proxy or a caller with no token asks for choices
- **THEN** no choices are returned

### Requirement: CON-543 Project runs and stops
Project requests SHALL have their own running limit. They SHALL keep the request ID, idempotency, polling, two deadlines and restart rules. Cancellation, timeout and turning off the gateway SHALL stop the process tree including child commands.

#### Scenario: One project run
- **WHEN** a project chat waits for the owner and the project limit is one
- **THEN** a second project request waits and a text request can finish

#### Scenario: Restart during a request
- **WHEN** the console restarts while a project request runs
- **THEN** the request fails once and using the same key returns that request

## MODIFIED Requirements

### Requirement: CON-33 One memory for every account and engine
The console SHALL keep a memory of rules, for all projects or one, in the sealed store (CON-04), at most
`memory_chars` characters. Every Claude SHALL get its project's memory in its system prompt, every Codex chat before
its first turn and after a change, on any account, model or engine; a change SHALL reach an open chat at its next
message. A text-only chat of the AI Gateway SHALL get none (CON-511). ⚙︎ Settings → Memory and `console memory` SHALL show and
change it, audited (CON-07).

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
- **WHEN** a text-only request of the AI Gateway runs, on Claude or Codex
- **THEN** nothing the engine gets has that rule

### Requirement: CON-509 One queue for threads and requests
Requests SHALL wait in the console's one scheduler (CON-404 to CON-406): they SHALL share the places and the room of each account with the threads, at most `gateway_parallel` text and `gateway_project_parallel` project requests at once. With `auto` the router SHALL pick the model (CON-401 to CON-403). A named account SHALL be the only one tried. A suspended account SHALL never be used (CON-497). A usage limit during the run SHALL end it with `usage_limit`; it SHALL not run again.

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
A gateway chat without a project SHALL give the AI no tool that runs a command, reads or changes a file, reaches the network or starts another agent, by options of the engine and never by a sentence in the prompt. A tool that is called anyway SHALL be denied and end the request with `tool_refused`.

#### Scenario: No tools
- **WHEN** a text-only request runs, on Claude or Codex
- **THEN** the call to the model offers no such tool

#### Scenario: A file named in the prompt
- **WHEN** the prompt has `@/home/me/secret.txt`, `$skill`, or starts with `/compact`
- **THEN** the model gets these words as they are, no file or skill is read, and no command runs

#### Scenario: A tool in spite of all
- **WHEN** the engine reports a tool call or asks for a permission during a text-only request
- **THEN** it is denied, the process ends, and the request is `failed` with `tool_refused`

### Requirement: CON-511 Nothing of the owner in a request
Without a project, the AI SHALL get only the system prompt, the prompt and what the engine itself adds. It SHALL get none of the console's memory and rules, CLAUDE.md or AGENTS.md, hooks, skills, plugins, MCP servers or the engine's own memory. Its folder SHALL be empty and of no project. The console's markers in an answer SHALL be plain text. No prompt SHALL be on a command line.

#### Scenario: Marked texts
- **GIVEN** a marked text in the console's memory, the user's CLAUDE.md and AGENTS.md, a skill, a hook and an MCP server
- **WHEN** a text-only request runs, on Claude or Codex
- **THEN** no marked text reaches the model and no hook or MCP server starts

#### Scenario: A marker in the answer
- **WHEN** an answer has `[[console:remember]] x`, `[[console:end]]`, a handed task, an attachment or a pull request link
- **THEN** `result` has it as it is; nothing is proposed, ended, started, attached or watched

### Requirement: CON-515 A request's chat in the console
Without a project the chat SHALL be on the Sessions page in the section of its program (CON-129), with the request's title and a badge that says it came through the API, and SHALL be followed live as any chat. It SHALL stay text only for ever, also opened again, copied or carried on; the Terminal tab SHALL not open it. While the request is open the owner SHALL only be able to stop it; a later message SHALL not change the result.

#### Scenario: Follow it
- **WHEN** MyApp's request runs
- **THEN** the section MyApp has its chat with its title, and the opened chat shows the answer as it comes

#### Scenario: The owner writes in it
- **GIVEN** a completed request
- **WHEN** the owner opens its chat and asks it to run a command
- **THEN** the AI has no tools, and the request's result is as before

### Requirement: CON-519 The console checks that an engine is text only
Before an engine's first text-only request, and again after a start of the console or a change of the engine's program, the console SHALL check CON-510 and CON-511 on the installed program, with a made-up key and a model server of its own on this computer: no account, no usage. An engine that does not pass, or gives no answer in `gateway_check_timeout`, SHALL not be used for text-only requests: left out for `auto`, else refused with `text_only_unavailable`.

#### Scenario: An engine that changed
- **GIVEN** a new version of an engine that offers a tool in spite of the options
- **WHEN** a request names this engine, and another says `auto`
- **THEN** the first ends with `text_only_unavailable`, the second runs on the other engine, and Settings says why

#### Scenario: No account in the check
- **WHEN** the check runs
- **THEN** the engine gets no token or sign-in of an account, and nothing leaves the computer
