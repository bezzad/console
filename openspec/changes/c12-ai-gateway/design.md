# Design

The HTTP contract is `docs/AI-GATEWAY.md` and is not repeated here. Names of classes are those in `src/Console` today, but for the three new ones:

- `Gateway`: the port, the token, the requests and their states.
- `GatewayApi`: the checks of a call and the routes.
- `TextOnly`: the arguments of an engine with no tools, and the check that they work.

## 1. Requirements and rules

| Owner's requirement | Rule |
|---|---|
| 1 Loopback, port, token | CON-500, CON-501 |
| 2 The POST and its fields | CON-504 |
| 3 A new chat, no other history | CON-508, CON-511 |
| 4 Same runner, accounts, Network | CON-508 |
| 5 Same choice, limits, queue | CON-509 |
| 6 Visible, with the program's name | CON-515, CON-128 |
| 7 `request_id` at once | CON-504 |
| 8 The GET and its statuses | CON-506 |
| 9 Cancel | CON-507 |
| 10 Only the final answer | CON-512 |
| 11 Text only | CON-510, CON-511, CON-519, CON-33 |
| 12 Settings | CON-516 |
| 13 No secrets in logs, localhost only | CON-500, CON-502, CON-517 |
| 14 Restart, nothing twice | CON-505, CON-514, CON-518 |
| 15 One real request | task 6.1 |

Limits: CON-503, CON-513.

## 2. A port of its own

`Gateway` makes a second `HttpServer` on `IPAddress.Loopback`; the address is not a setting. Its handler is `GatewayApi.Handle`, never `Api.Handle`, so
no route of the console exists there. The console's own port gets no `/api/v1/ai` route, so the site of Dalan, which leads only to that port, does not
reach the gateway. `Auth.cs`, `Tunnel.cs` and the lock of the main port stay as they are.

- `HttpServer` gets two optional limits, used only here: connections at once and one deadline for the head and the body. It has a thread per connection
  and none of these limits today.
- `Gateway.Loop` looks once a second: it opens, moves or closes the port as the settings say (also after a CLI command), ends times and deletes old records.
- The gateway runs only while the console is on (`Cfg.Enabled`).
- A port in use: the console goes on, Settings shows "Port 8793 is in use", and the loop tries again. It never takes another port: a program would send its token to whoever has the old one.
- Turning it off closes the port at once and cancels every open request (`gateway_off`), so "off" means that nothing runs. A new port leaves the requests alone.

## 3. Who gets in

The order of the checks, each before the body is read: loopback peer, `Host`, browser headers, headers of a proxy, token, rate, route.

The word `gateway` is already the name of a secret in the store (`Store.Secret("gateway")`, the proxy login of `Auth.cs`). That is another thing; the new token never goes there.

The token is `cgw_` and 32 random bytes in base64url, in `<console folder>/gateway.token`, made when the gateway is first turned on.

- The file is the only copy and is read for each call, so a replaced token ends at once, also from the CLI. Both sides are hashed with SHA-256 and compared with `CryptographicOperations.FixedTimeEquals`.
- `Paths.WriteAtomic` writes it 0600. On Windows it gets an access list with only the user and SYSTEM. A file others can read, or owned by another user, refuses every call (`token_unsafe`).
- The console folder is in the deny rules of every Claude (`Cfg.DenyRules`), so the file is too.
- A right token always gets in. Only wrong ones are counted; over the limit they get 429. So a program that guesses cannot lock ArcaneBot out.

### Threats

| Threat | Answer |
|---|---|
| A web page calls `127.0.0.1` | `Origin` or `Sec-Fetch-*`: 403. No CORS header, `OPTIONS` refused. JSON only. No cookie is read. It has no token |
| DNS rebinding | `Host` must be `127.0.0.1` or `localhost` with this port |
| Dalan or another tunnel | Another port, a check of proxy headers (the list of `LocalLogin.Refuse` plus the proof), and the `Host` |
| Another user of the computer | Cannot read the token; 256 random bits cannot be guessed |
| Another user takes the port first | Can get the token a program sends. It gives text answers only; replace the token. Accepted, and said in the guide |
| A program of the same user | Can read the file. It could already start Claude itself; the gateway gives it less |
| Slow or many calls | Deadline, limits of connections, body, rate and queue |
| A bad text in the prompt (prompt injection) | No tool, no file, no memory: only the answer can be wrong. The program must not trust it as a command |
| `[[console:…]]` in an answer | Never read in such a chat |
| The owner opens the chat later | It stays text only (section 5) |

## 4. The run

A request is one `Chat`, opened with `Chat.Open` as every other, with a new field `Api` (the request's id). `Accounts.ChildEnv`, `Accounts.Token`,
`CodexAccounts.Env`, `ConsoleNetwork.Apply` and the readers `OnMessage` and `CodexRead` stay the same, so sign-in, limits and Network are the same code.
With `Api` set:

| Place | Change |
|---|---|
| `Chat.Argv`, `Accounts.RunSettings`, `CodexStartInfo` | The arguments and settings of `TextOnly` |
| `Send` | No `Memory.Prompt`, no `Missed`, no `Threads.Rule`; a suspended account ends the request, it is never held |
| `OnMessage`, `CodexRead` | None of `EndMark`, `ReactMark`, `Memory.Take`, `TakeAttachments`, `Threads.Take`, `PrWatch.Scan`; the text stays as it is |
| `OnControl` | Always deny. This and any event of a tool stop the run: `tool_refused` |
| `OnResult`, end of `CodexRead` | No `Plugins.AfterTurn`, `Compact`, `MoveOnLimit`, `Resume`; `Gateway.Ended` gets the text or the error |
| `Adopt` | Writes `session_api`; no project, never `Threads.SetMain` |
| `Sessions.WantTitle` | Not called: the title comes from the request, so no second call to an AI |

The folder is a new empty one, `Paths.ApiChats` (`console-api` beside `console-chats`, 0700, `DALAN_CONSOLE_API` moves it). It is of no project, even
inside a project's folder. The console checks that it is empty before each start. The process ends after the answer, unless a page watches the chat.

The result is the text of the last answer: for Claude the text blocks of its last message, for Codex the last `agent_message` before `turn.completed`.
A notice (`Sessions.IsNotice`) is an error, never a result.

## 5. Text only

Tried on 2026-12-26 with Claude Code 2.1.358 and Codex 0.180.0 against a local fake model server, with a marked text in each place that could leak. No account was used.

**Claude**: `--safe-mode --tools "" --strict-mcp-config --setting-sources "" --disable-slash-commands --max-turns 1 --system-prompt-file <0600 file>`, and
`permissions.deny: ["Read"]` in the `--settings` file. The model got no tools and none of CLAUDE.md, skills, hooks, MCP servers or memory; the hook did not run.

- `--tools ""` alone is not enough: CLAUDE.md, hooks and MCP servers still came in.
- `@/path/file` in a prompt puts that file into the message, even with no tools. The deny rule on `Read` stops it (`CLAUDE_CODE_DISABLE_ATTACHMENTS=1` is a second lock).
- `/compact` at the start of a prompt runs as a command. The console puts a line break before a leading `/`.
- `--bare` cannot be used for an account: it reads no OAuth sign-in. A local model keeps it (CON-90), with the same other options.

**Codex**: no single option turns its tools off. Together these do:

- `--ignore-user-config --ignore-rules --web-search disabled --no-subagents --no-read-memories -s read-only -c approval_policy="never"`, and `--disable` for each feature with a tool;
- a model list of the console (`model_catalog_json`): the account's `models_cache.json` with `shell_type: "disabled"`, `apply_patch_tool_type: null`, `tool_mode: null`, `experimental_supported_tools: []`. Without it `apply_patch` stays;
- its own `CODEX_HOME` per account in the console folder, with links only to that account's `auth.json` and `sessions`. The PC's `AGENTS.md` came in with every option tried;
- an empty `HOME`: `$name` in a prompt puts the text of a skill from `~/.agents/skills` into it;
- `model_instructions_file` for the system prompt.

One tool stays, `request_user_input`: it only asks the user, and `codex exec` refuses it. A command the model called anyway did not run. "Text only" here means: no tool that runs, reads, changes or fetches something.

On Windows the empty `HOME` does not keep the user's skills away, so Codex is refused there (`text_only_unavailable`).

The prompt goes through stdin and the system prompt through a file, never on the command line, where other users could read it.

**Fail closed.** These options can change with a new version, so the console checks them. `TextOnly.Check` starts the engine once with the same arguments, a
made-up key and a model server of the console on a random loopback port. The prompt names a marked file, a marked skill and a command. It passes
only when the call has no tool outside the list above and no marked text. It costs no usage. It runs again for each new program file (path, size, time) and each start of the
console. At each real run Claude's `init` must also have empty `tools`, `mcp_servers`, `skills` and `slash_commands`. With `auto`, an engine that did not pass is left out; named, it is refused (`text_only_unavailable`). `auto` takes Codex only with `gateway_codex_auto` (off until task 3.3 passes), or when the model named is one of Codex.

An API chat stays text only for ever: `session_api` in the store marks it, a copy or a carried chat gets the mark too, and the Terminal tab does not
open it. Its text came from another program, so it never meets tools. The owner may write in it only after the request is final, and that never changes the result.

## 6. State without a new store version

The store is one document, written whole on each change, and its version must stay. So a request is a file of its own,
`<console folder>/gateway/requests/<id>`, sealed with `Seal` and the console's key (magic `DLG1`) and written with `Paths.WriteAtomic` (flushed, renamed). An
older console does not look there. The prompts leave the record when the request is final; the chat has them.

The store gets one optional section, `session_api`: `{session id: name}`. An older console keeps it but does not know it: there such a chat opens as a normal one. Accepted for a downgrade.

```
queued ──► running ──► completed | failed | timeout | cancelled
   └──────────────────► failed | timeout | cancelled
```

Each change is under one lock and is on disk before anything acts on it; the first final state wins.

| The console stops while a request is | After the start |
|---|---|
| not yet answered to the POST | Unknown to the program: it posts again with the same key; if it was saved, it gets that one |
| `queued` | It stays queued; its time in the queue went on |
| `running` (saved before the program starts) | `failed`, `interrupted_by_restart`, even if the answer was almost there. Never run again |
| final | The same answer until it is deleted |

`Gateway.Recover` does this before the port opens. An automatic update waits for a running request (`Idle.Why`), not for a queued one.

## 7. The queue

There is one scheduler. `Threads.Schedule` takes the queued requests into its pass, under its lock:

- `Reservations` counts running requests, so threads and requests share `thread_max`, the bands of `QuotaPool` and the places per account. `gateway_parallel` (1) keeps requests from taking every place.
- `TaskGraph.Order` sorts them with the tasks, at normal priority, with aging.
- `Routing.Decide` picks the model with an empty `TaskSpec`: the tier `route_missing`, the owner's rules for `*`, any engine; `model` and `effort` are pins. `QuotaPool.Eligible` picks the account; `account` is a pin. `Accounts.Blocked` keeps a suspended one out, also for a request that waits (CON-497).
- A local model runs only when it is named.

A usage limit during the run ends it (`usage_limit`). It does not move to another account: that would be a second run.

## 8. Decisions

As the main session decided: off by default, the token file, `running` never again after a restart, the idempotency key, text only by options of the engine, the optional account. Nothing of it was changed. Decided here:

1. A second port and server, not a route on the console's port: the lock there stays whole.
2. `timeout_seconds` counts the run only. A wait for room can take hours and says nothing about the answer; it has its own limit and its own code.
3. The key is the header `Idempotency-Key`, per `source`. Another body with the same key is 409. Bodies are compared by the SHA-256 of the body as sent, written with its names sorted and no spaces, so the order, the spaces and the escapes do not count, and a field sent with its default does. The sealed record keeps this hash, not the body, so it also works after a restart and after the prompts left the record. The hash is never logged.
4. Cancel is `POST …/cancel` and may be repeated.
5. An unknown field is refused, so a wrong name is seen at once.
6. One token for all programs; `source` is a name, not a proof. A token per program can come later without a change of the contract.
7. The engine proves "text only" on this computer, not by a list of versions.
8. An API chat stays text only for ever.
9. The status `completed` is saved before it is shown. If the console dies between the answer and the save, the request is `failed`, though its chat has the answer.

Not in v1: streaming, a callback, files and pictures, several turns, a list of requests.

## 9. Settings

| Setting | Default | From, to | Rule |
|---|---|---|---|
| `gateway_on` | false | | CON-500 |
| `gateway_port` | 8793 | 1024, 65535, not the console's port | CON-500 |
| `gateway_connections` | 32 | 4, 256 | CON-503 |
| `gateway_read_timeout` | 10 s | 1, 120 | CON-503 |
| `gateway_body_kb` | 512 | 16, 8192 | CON-503 |
| `gateway_rate` | 30 a minute | 1, 600 | CON-503 |
| `gateway_read_rate` | 600 a minute | 10, 6000 | CON-503 |
| `gateway_fail_max` | 10 a minute | 1, 1000 | CON-503 |
| `gateway_queue_max` | 20 | 1, 500 | CON-503 |
| `gateway_codex_auto` | false | true, false | CON-509 |
| `gateway_parallel` | 1 | 1, 20 | CON-509 |
| `gateway_timeout_max` | 3600 s | 10, 86400 | CON-513 |
| `gateway_queue_timeout` | 3600 s | 10, 604800 | CON-513 |
| `gateway_timeout` | 600 s | 10, `gateway_timeout_max` | CON-513 |
| `gateway_keep_hours` | 24 | 1, 720 | CON-518 |
| `gateway_keep_max` | 500 | 10, 10000 | CON-518 |
| `gateway_result_kb` | 1024 | 16, 16384 | CON-512 |
| `gateway_check_timeout` | 20 s | 5, 120 | CON-519 |

The lengths of `source`, `title` and the key are part of the contract, not settings.

The page talks to the console's own port, behind its lock and CSRF check: `GET /api/gateway` (on, port, state, path of the token, how many wait and run),
`POST /api/gateway` (`on`, `port`), `POST /api/gateway/token` (a new token, after a question). None gives the token.

## 10. Risks

- Codex saves a refreshed sign-in to `auth.json`. In a try, `codex login` wrote through the link and kept it, but a refresh of a ChatGPT login was not tried. Task 3.3 tries it; until it passes, Codex stays out of `auto`.
- On Windows a link needs a right the user may not have. Then Codex is refused there and Claude works.
- The option names of Codex change often. The self-check then refuses Codex, and Settings says so.
- Rules of a company in Claude's managed settings still hold; no option removes them.
