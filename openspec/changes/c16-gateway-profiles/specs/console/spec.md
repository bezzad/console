## ADDED Requirements

### Requirement: CON-522 A profile is made by the owner only
A profile SHALL say what a request with tools may do. After an install there SHALL be none. Only Settings and `console gateway profile` SHALL make, change or delete one; the gateway's API SHALL never. The console SHALL refuse to save a profile with a folder or a rule that is not safe or that it does not know. The version of the store SHALL stay.

#### Scenario: What a profile has
- **WHEN** the owner makes one
- **THEN** it has its name, on or off, one folder, more folders to read and to write, allowed and denied tool rules, MCP servers, what may load (CON-529), the keyring, engine, model and effort, the longest run time, and the names of the programs that may use it

#### Scenario: After an install
- **WHEN** a new console starts and the gateway is turned on
- **THEN** there is no profile, and a request with any `profile` gets 422 `unknown_profile`

#### Scenario: Not by a program
- **GIVEN** a program with the right token
- **WHEN** it sends POST, PUT, PATCH or DELETE to `/api/v1/ai/profiles`, or a body with the fields of a profile
- **THEN** it gets 405, 404 or 400, and the profiles are as before

#### Scenario: A bad profile
- **WHEN** the owner saves one with a folder outside the projects, the home folder, a link to the console's folder, the rule `Bash`, the rule `Bash(git push` or the tool `WebFetch`
- **THEN** each is refused with its reason, and nothing is saved
- **AND** so is a folder that is, holds or lies in the console's own folder, the folder `/`, a bare `Edit` or `Write`, a rule the console does not know, and hooks

#### Scenario: The version before
- **GIVEN** a console with profiles and requests of profiles, one of them queued
- **WHEN** the version before starts on the same folder
- **THEN** it starts, has its settings and sessions, and runs none of these requests

### Requirement: CON-523 A request names a profile
`POST /api/v1/ai/requests` SHALL take the optional field `profile`, a name and nothing else. A request SHALL never send a folder, tool, rule, permission mode, engine option or variable. The `request_id`, statuses, reading, cancel, `Idempotency-Key` and the rules after a restart SHALL be those of every request, and `result` SHALL be the text of the last message of the main chat, unchanged. A request without `profile` SHALL behave as before this rule.

#### Scenario: The profile's defaults
- **WHEN** a request with a profile does not name an engine, model, effort or time
- **THEN** it runs with those of the profile

#### Scenario: A run with tools
- **GIVEN** a profile that allows `Bash(git log:*)`
- **WHEN** a program asks for a run with it and the AI calls `git log`, then answers with three lines
- **THEN** the command ran in the profile's folder, and `result` is the three lines with their line breaks and nothing else

#### Scenario: A request tries to get more
- **WHEN** a body with `profile` also has `tools`, `allow`, `cwd`, `permission_mode`, `args` or `env`, or `profile` is an object
- **THEN** it gets 400 and nothing runs

#### Scenario: Without a profile
- **WHEN** a request without `profile` runs
- **THEN** the engine's arguments, environment and folder are those of a text request, and a tool call ends it with `tool_refused`

#### Scenario: Never twice
- **GIVEN** a request with a profile that runs
- **WHEN** the console is killed and starts again, and the program posts the same key and body
- **THEN** it gets the same `request_id` with `failed` and `interrupted_by_restart`, and the engine was started once

### Requirement: CON-524 A clear refusal
A request whose profile cannot run SHALL be refused with 422 and one code: `unknown_profile`, `profile_off`, `source_not_allowed`, `folder_missing`, `rules_not_enforceable` or `mcp_server_missing`. The console SHALL look again just before the start, and end a request that waited as `failed` with the same code. Turning a profile off or deleting it SHALL stop its running requests. A `source` SHALL be compared by its readable name and is a filter, never a proof of who asks.

#### Scenario: Each code
- **WHEN** a request names a profile that does not exist, is off, does not list this source, has a folder that is gone, an engine that cannot enforce it, or an MCP server that the user does not have
- **THEN** it gets 422 with the code of that case, and nothing is saved

#### Scenario: Changed while it waits
- **GIVEN** a queued request
- **WHEN** the owner turns its profile off, or its folder is deleted, before it starts
- **THEN** it is `failed` with `profile_off` or `folder_missing`, and no engine started

#### Scenario: Turned off while it runs
- **WHEN** the owner turns off or deletes the profile of a running request
- **THEN** the request is `cancelled` with `profile_off`, and its processes are gone

### Requirement: CON-525 A program can see its profiles
`GET /api/v1/ai/profiles?source=<name>` SHALL need the token and list the profiles this source may use: only `name`, `on`, `ready` and `why`. `why` SHALL be null when it is ready, else `checking` or a code of CON-524. No path, rule, server, account or name of another source SHALL be in it, and a profile of other sources SHALL not be listed.

#### Scenario: A connection check
- **GIVEN** a ready profile, one that is off, and one for another source
- **WHEN** a program asks for its profiles
- **THEN** it gets the first with `ready` true, the second with `ready` false and `profile_off`, and not the third

#### Scenario: Nothing more
- **WHEN** the answer is read
- **THEN** it has no path, rule or server name, and a call without the token gets 401

### Requirement: CON-526 The console decides on every tool call
In a run with a profile each tool call, also one of a sub-agent or to an MCP server, SHALL be decided by the console before it runs: allowed only when an allow rule matches and no deny rule does. Everything else SHALL be denied at once with a short reason, without asking the owner, and the run SHALL go on. The console SHALL never use `bypassPermissions` or a mode that lets a call pass without it. A call that ran without the console's decision SHALL stop the run.

#### Scenario: Denied, and it goes on
- **GIVEN** a profile without `git push`
- **WHEN** the AI calls `git push`, then answers
- **THEN** the command did not run, no question waits in the console, and the request is `completed` with the answer

#### Scenario: Reading commands are not free
- **GIVEN** a profile without `Bash(cat:*)`
- **WHEN** the AI calls `cat README.md` in the project's folder
- **THEN** it is denied

#### Scenario: A sub-agent
- **WHEN** a sub-agent, also one whose own file asks for another permission mode, calls an allowed and a denied command
- **THEN** the first runs and the second is denied, as in the main chat

#### Scenario: Deny wins
- **GIVEN** the rules allow `Bash(python3 /x/tool.py:*)` and deny `Bash(python3 /x/tool.py approve:*)`
- **WHEN** the AI calls `python3 /x/tool.py approve 5`
- **THEN** it is denied

#### Scenario: A call nobody decided
- **GIVEN** an engine that runs a tool without asking
- **WHEN** the console sees its result
- **THEN** the processes are stopped and the request is `failed` with `rules_not_enforceable`
- **AND** that engine runs no profile again until it passes the check of CON-531

### Requirement: CON-527 A rule for a command covers that command only
The console SHALL read a shell command itself before it compares it. Each command in it SHALL match an allow rule of its own. A command that the console does not fully understand, or longer than `gateway_profile_command_chars`, SHALL be denied. A rule with `:*` for git SHALL work only for the commands and options the program knows as reading, with their full names, and `git fetch` SHALL take only the name of a remote that is set up.

#### Scenario: What the console reads
- **WHEN** commands are joined by `&&`, `||`, `;`, `|` or a line break
- **THEN** each of them needs its own allow rule
- **AND** a substitution, variable, redirection, group, background sign or unquoted pattern character is denied; only `2>&1` and `2>/dev/null` may stay
- **AND** a call that asks to run in the background or outside a sandbox is denied

#### Scenario: Two commands in one
- **GIVEN** only `Bash(git diff:*)` is allowed
- **WHEN** the AI calls `git diff; rm x`, `git diff $(rm x)`, `git diff > x`, `git diff & rm x` or `git diff | sh`
- **THEN** each is denied and nothing ran

#### Scenario: Git that does more than read
- **GIVEN** `git fetch`, `git diff`, `git grep` and `git log` are allowed with `:*`
- **WHEN** the AI calls `git fetch --upload-pack=x origin`, `git fetch --upl=x origin`, `git fetch ext::x`, `git fetch /other/folder`, `git diff --output=x`, `git diff --no-index a b`, `git diff /etc/hosts /etc/passwd`, `git grep -Ox y`, `git -c a=b diff` or `git log --ext-diff`
- **THEN** each is denied

#### Scenario: Normal work
- **WHEN** the AI calls `git fetch origin main`, `git diff origin/main...HEAD -- src | git grep -n x`, `git log --oneline -20` or `git show HEAD:README.md 2>/dev/null` with these commands allowed
- **THEN** each runs

#### Scenario: Git's own doors
- **GIVEN** the project has a git hook for fetches and an `fsmonitor` program
- **WHEN** the AI calls `git fetch origin`
- **THEN** neither program runs

### Requirement: CON-528 A path stays in the profile's folders
The console SHALL resolve every link of a path before it decides. A read or a search SHALL only reach the profile's folder, its folders to read and the run's own large outputs; an edit or a write SHALL only reach what a rule names. In a command, a word that is a path SHALL follow the rule for reading. The console's own folder, its token files and `deny_rules` SHALL be denied in every profile, also when a rule names them.

#### Scenario: Out of the folder
- **WHEN** the AI reads `../other/file`, `/etc/passwd`, `~/.ssh/config`, or a link in the project that leads to one of them, or runs an allowed `ls` on one of them
- **THEN** each is denied

#### Scenario: One file outside
- **GIVEN** the rule `Edit(/one/file.md)`
- **WHEN** the AI edits `/one/file.md`, `/one/other.md`, and then a link in the project that leads to `/one/other.md`
- **THEN** only the first is edited

#### Scenario: The console's own folder
- **GIVEN** a rule or a folder to read that a later link leads to the console's folder
- **WHEN** the AI reads `gateway.token` there
- **THEN** it is denied

### Requirement: CON-529 Nothing found in a file widens a profile
A run SHALL load only what its profile says, and all of it SHALL be off when the owner does not turn it on. The project's settings, hooks, skills, sub-agents and MCP servers SHALL never load, and no hook or mod SHALL run. Only the MCP servers of the profile SHALL start, with the definition in the user's own configuration. An allow rule in any file, a skill or a sub-agent SHALL not allow a call that the profile does not.

#### Scenario: What the owner can turn on
- **WHEN** the owner makes a profile
- **THEN** the user's settings, the user's instructions, the user's skills and the text of the project's CLAUDE.md can each be turned on, and nothing else can

#### Scenario: Words of the prompt
- **WHEN** the prompt has a `/command` or an `@file`
- **THEN** the AI gets it as plain text

#### Scenario: A project with traps
- **GIVEN** a project whose files have an allow rule for `Bash`, an `env` with a program for git, a hook, a skill, a sub-agent and an MCP server, each marked
- **WHEN** a run works in it
- **THEN** no marked program starts, no marked text but that of an allowed CLAUDE.md reaches the AI, and `Bash` stays denied

#### Scenario: The user's own allow rules
- **GIVEN** the profile loads the user's settings and skills, the settings allow `Bash(rm:*)`, and a skill has `allowed-tools: Bash` and a line that runs a command when it loads
- **WHEN** the AI uses the skill and calls `rm x`
- **THEN** the skill's text arrives, its line did not run, and `rm x` is denied

#### Scenario: Everything off
- **GIVEN** a profile with nothing to load
- **WHEN** it runs
- **THEN** no marked text of the user's or the project's CLAUDE.md, skills or memory reaches the AI

### Requirement: CON-530 A run lives in a cage
The engine of a run with a profile and every process it starts, also MCP servers and the children of commands, SHALL run in a cage of the operating system. In it the console's folder SHALL be empty but for the private files of this run, the disk SHALL be read-only but for what the run needs and what the profile lets it write, and no process outside SHALL be seen or signalled. The session bus SHALL not be there; with `keyring` on, only the keyring's service SHALL answer on it.

#### Scenario: What a command has
- **WHEN** an allowed command or an MCP server runs
- **THEN** its HOME, PATH and user are the owner's
- **AND** the files of the profile's edit rules and its folders to write can be written
- **AND** the settings and skills of the engine and the configuration and hooks of git are read-only for every process of the run

#### Scenario: A child looks for the token
- **GIVEN** an allowed program that reads the console's folder, `/proc` and the environment
- **WHEN** the AI, a sub-agent or an MCP server starts it
- **THEN** it finds no token, key or store of the console, and no process of the console

#### Scenario: A child writes
- **WHEN** an allowed program writes to the home folder, the engine's settings, `.git/hooks`, `.git/config` and a folder to write
- **THEN** only the last write works

#### Scenario: The keyring
- **GIVEN** a test bus with a keyring service and a service that starts programs
- **WHEN** a command calls both, in a run with `keyring` and in one without
- **THEN** only the keyring answers in the first, and none in the second

### Requirement: CON-531 No profile where its rules cannot be enforced
Before a profile runs, the console SHALL prove CON-526, CON-529, CON-530, CON-532 and CON-533 on this computer, without an account or usage. Without a pass in `gateway_profile_check_timeout` the profile SHALL not be ready, a request SHALL be refused with `rules_not_enforceable`, and Settings SHALL say why. macOS, Windows, Codex and local models SHALL be refused so until a rule says how they enforce a profile. Text requests SHALL not depend on this.

#### Scenario: The check
- **WHEN** the console starts, or the engine or a program of the cage changes
- **THEN** the check runs again before a profile is ready
- **AND** it uses a made-up key, home and project and a model server of its own

#### Scenario: Something is missing
- **GIVEN** a computer without `bwrap`, or one that does not let it make a cage, or a profile with `keyring` and no `xdg-dbus-proxy`
- **WHEN** a request names the profile
- **THEN** it gets 422 `rules_not_enforceable`, Settings names the missing part, and a text request works

#### Scenario: Another engine
- **WHEN** a request with a profile names `codex`, a Codex model or a local model
- **THEN** it gets 422 `rules_not_enforceable`

#### Scenario: An engine that changed
- **GIVEN** a new version of Claude that runs reading commands without asking
- **WHEN** the console checks it
- **THEN** no profile is ready, and Settings says why

#### Scenario: Other systems
- **WHEN** a console on macOS or Windows gets a request with a profile
- **THEN** it is refused with `rules_not_enforceable`

### Requirement: CON-532 The AI goes through the Network, its commands do not
The engine of a run with a profile SHALL use the console's Network connection as every chat. The commands and MCP servers it starts SHALL not get the console's proxy: they SHALL have the proxy values the console itself was started with, or none, so they reach internal servers directly. An MCP server's own values SHALL stay. The account's token SHALL not be in the environment of a command.

#### Scenario: Two ways
- **GIVEN** a connection is on, and an internal server that the proxy cannot reach
- **WHEN** the AI works and an allowed `curl`, a `git fetch` over HTTP and an MCP server call the internal server
- **THEN** the calls to the model come only through the proxy, and the three others arrive directly

#### Scenario: The owner's own proxy
- **GIVEN** the console was started with `HTTPS_PROXY` set to the owner's own proxy
- **WHEN** a command prints its proxy variables
- **THEN** it has the owner's value, and never the console's address

### Requirement: CON-533 The end of a run is the end of all its processes
Cancel, a timeout, the owner's Stop, the gateway or the profile turned off, the final answer and the end of the console, also a crash, SHALL end every process of the run, also one that left its group, session or parent. The request SHALL have its final status at once; the engine SHALL have `gateway_profile_stop_wait` seconds to end by itself; the place SHALL be free only when no process is left.

#### Scenario: A child that hides
- **GIVEN** an allowed command that started a child in a new session whose parent has ended
- **WHEN** the request is cancelled, runs out of time, is stopped by the owner, or gets its answer
- **THEN** the child is gone, and the next run starts only after that

#### Scenario: The console is killed
- **WHEN** the console is killed during a run
- **THEN** no process of the run is left

#### Scenario: A quiet thread
- **GIVEN** a run that is longer than the console keeps an idle thread
- **WHEN** nothing stops it
- **THEN** it works until its answer

### Requirement: CON-534 A long run does not block a short request
Requests with a profile SHALL have their own places, `gateway_profile_parallel` at once, and their own limit of waiting ones, `gateway_profile_queue_max`; over it the answer is 429 `queue_full`. They SHALL take no place of `gateway_parallel` or `thread_max`, and a text request SHALL not wait because of one on the same account. An account that is full, suspended or pinned SHALL count as for every request.

#### Scenario: Both at once
- **GIVEN** one account, `thread_max` 1, and a profile run that works
- **WHEN** a text request comes
- **THEN** it runs and is `completed` while the profile run still works

#### Scenario: Two reviews
- **GIVEN** `gateway_profile_parallel` is 1 and a profile run works
- **WHEN** a second one comes
- **THEN** it is `queued`, and starts when the first and all its processes have ended

### Requirement: CON-535 A profile run in the console
The chat of a request with a profile SHALL show the program's name, the profile's name, each tool call with its output, and each denied call with the reason, live as any chat. While it runs the owner SHALL be able to stop it: `cancelled_by_owner`. Known secrets SHALL be masked in it as in every chat. Nothing in it SHALL ask the owner a question.

#### Scenario: Follow and stop
- **GIVEN** a run with an allowed and a denied call
- **WHEN** the owner opens its chat and presses Stop
- **THEN** both calls are there, the denied one with its reason, and the request is `cancelled` with `cancelled_by_owner`

#### Scenario: A question to the user
- **WHEN** the AI tries to ask the user something with a tool
- **THEN** it is denied, and no card or notice shows in the console

### Requirement: CON-536 Settings and command for profiles
Settings › AI Gateway SHALL list the profiles with their state and let the owner add, change, turn on and off, check and delete one, in Persian and English. The form SHALL say in plain words what the allowed tools, the keyring and the user's settings give away. A change on the page SHALL need the console's lock, its CSRF check and a login newer than `gateway_profile_login`; delete SHALL ask first. `console gateway profile` SHALL do the same.

#### Scenario: The command
- **WHEN** the owner runs `console gateway profile` with `list`, `show NAME`, `add FILE`, `on NAME`, `off NAME`, `remove NAME` or `check NAME`
- **THEN** it does that step, and `list`, as the page, shows each profile as ready, off, or why not

#### Scenario: Make one
- **WHEN** the owner fills in the form, or runs `console gateway profile add review.json`
- **THEN** the profile is in the list with its state, also in the other of the two

#### Scenario: An old login
- **GIVEN** a login older than `gateway_profile_login`
- **WHEN** the page saves a profile
- **THEN** nothing is saved and the page asks for a new login

#### Scenario: What is missing
- **GIVEN** a profile whose folder is gone
- **WHEN** the owner opens the list
- **THEN** its row says so in words

### Requirement: CON-537 The port proves that it is the console
`GET /api/v1/ai/proof?nonce=<hex>` SHALL need no token and answer with the HMAC-SHA256 of a fixed text, the port and the nonce, with the gateway's token as the key, so a program can check who has the port before it sends the token. The nonce SHALL be 32 to 64 hexadecimal characters. The answer SHALL never have the token, and the checks of CON-502 and the limits of CON-503 SHALL hold. The example client of the guide SHALL check it before each call that sends the token.

#### Scenario: The console answers
- **WHEN** a program that can read the token file asks with a new nonce
- **THEN** the proof is the one it computes itself, for this port and no other

#### Scenario: A stranger has the port
- **GIVEN** another program listens on the port and answers every call with 200
- **WHEN** the example client makes a request
- **THEN** it stops with an error, and the stranger got no token

## MODIFIED Requirements

### Requirement: CON-509 One queue for threads and requests
Requests SHALL wait in the console's one scheduler (CON-404 to CON-406): they SHALL share the places and the room of each account with the threads, at most `gateway_parallel` at once; requests with a profile have places of their own (CON-534). With `auto` the router SHALL pick the model (CON-401 to CON-403). A named account SHALL be the only one tried. A suspended account SHALL never be used (CON-497). A usage limit during the run SHALL end it with `usage_limit`; it SHALL not run again.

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
A chat of the gateway without a profile (CON-523) SHALL give the AI no tool that runs a command, reads or changes a file, reaches the network or starts another agent, by options of the engine and never by a sentence in the prompt. A tool that is called anyway SHALL be denied and end the request with `tool_refused`.

#### Scenario: No tools
- **WHEN** a request without a profile runs, on Claude or Codex
- **THEN** the call to the model offers no such tool

#### Scenario: A file named in the prompt
- **WHEN** the prompt has `@/home/me/secret.txt`, `$skill`, or starts with `/compact`
- **THEN** the model gets these words as they are, no file or skill is read, and no command runs

#### Scenario: A tool in spite of all
- **WHEN** the engine reports a tool call or asks for a permission during a request without a profile
- **THEN** it is denied, the process ends, and the request is `failed` with `tool_refused`

### Requirement: CON-511 Nothing of the owner in a request
The AI of a request without a profile SHALL get only the system prompt, the prompt and what the engine itself adds: no CLAUDE.md or AGENTS.md, hooks, skills, plugins, MCP servers or memory of the engine. Its folder SHALL be empty and of no project. With or without a profile, the AI SHALL get none of the console's memory and rules, the console's markers in an answer SHALL be plain text, and no prompt SHALL be on a command line. What else a profile loads is CON-529.

#### Scenario: Marked texts
- **GIVEN** a marked text in the console's memory, the user's CLAUDE.md and AGENTS.md, a skill, a hook and an MCP server
- **WHEN** a request without a profile runs, on Claude or Codex
- **THEN** no marked text reaches the model and no hook or MCP server starts

#### Scenario: A marker in the answer
- **WHEN** an answer has `[[console:remember]] x`, `[[console:end]]`, a handed task, an attachment or a pull request link
- **THEN** `result` has it as it is; nothing is proposed, ended, started, attached or watched

### Requirement: CON-513 Two times
`timeout_seconds` (`gateway_timeout` when not given, at most `gateway_timeout_max`) SHALL count from the start of the run; at its end the process SHALL be stopped and the request is `timeout` with `run_timeout`. The wait SHALL have its own limit, `gateway_queue_timeout`, from the POST and through a restart: `queue_timeout`. A request with a profile SHALL have the times of its profile and `gateway_profile_queue_timeout` instead.

#### Scenario: A long wait
- **GIVEN** a request with 10 seconds that waited 60 seconds for a place
- **WHEN** it starts and the AI answers in 5 seconds
- **THEN** it is `completed`

#### Scenario: A long run
- **WHEN** the AI works longer than `timeout_seconds`
- **THEN** the request is `timeout` with `run_timeout`, its process is gone, and a late answer changes nothing

#### Scenario: A profile's own time
- **GIVEN** a profile with a longest run time of 3000 seconds
- **WHEN** a request gives no `timeout_seconds`, and another asks for 3001
- **THEN** the first may run for 3000 seconds, and the second gets 400 `invalid_field`
- **AND** no profile can have more than `gateway_profile_timeout_max`

### Requirement: CON-515 A request's chat in the console
The chat SHALL be on the Sessions page in the section of its program (CON-129), with the request's title and a badge that says it came through the API, and SHALL be followed live as any chat. It SHALL be text only for ever, also opened again, copied or carried on; only the request of a profile itself has tools (CON-535); the Terminal tab SHALL not open it. While the request is open the owner SHALL only be able to stop it; a later message SHALL not change the result.

#### Scenario: Follow it
- **WHEN** ArcaneBot's request runs
- **THEN** the section ArcaneBot has its chat with its title, and the opened chat shows the answer as it comes

#### Scenario: The owner writes in it
- **GIVEN** a completed request
- **WHEN** the owner opens its chat and asks it to run a command
- **THEN** the AI has no tools, and the request's result is as before

#### Scenario: The owner writes after a profile run
- **GIVEN** a completed request with a profile
- **WHEN** the owner opens its chat and asks it to run a command the profile allows
- **THEN** the AI has no tools, and the request's result is as before

### Requirement: CON-517 No secret in a log
No log, error or report of the console SHALL have the gateway's token, a prompt, a system prompt, a title or an answer of a request, or the input or output of a tool call. The activity log SHALL have for each request its id, source, engine, model, account, status, error code and sizes, with a profile also its name and each tool call's name and decision, and each change of the switch, port, token and profiles without its value.

#### Scenario: A profile changes
- **WHEN** the owner changes a profile
- **THEN** the activity log has its name and who changed it, never its folders or rules

#### Scenario: Look for them
- **GIVEN** a request with a marked prompt, title and answer, and a refused token
- **WHEN** the activity log, the errors of the health check and stderr are read
- **THEN** none of the marked texts and no token is there, and the request's id is

#### Scenario: A command with a marked text
- **GIVEN** a request with a profile whose AI calls an allowed and a denied command, each with a marked text, and gets a marked output
- **WHEN** the activity log, the errors of the health check and stderr are read
- **THEN** both calls are there with the tool's name and the decision, and no marked text is
