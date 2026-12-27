# Design

Checked on 2026-12-27: `main` at 54f5da0, no open pull request; change number c16 and the IDs from CON-522 were free.
A claim about an engine has a source `[n]` (list at the end) or the word **unverified**.

## 1. Requirements, rules and tests

All tests use fakes; none uses an account. "gateway" is `tests/console/gateway_test.py`, "unit" is `tests/Console.Tests`.

| Owner's requirement | Rule | Planned test |
|---|---|---|
| Only a profile's name comes from a program | CON-523 | gateway: `tools`, `cwd`, `permission_mode`, `env` and `args` beside `profile` give 400 |
| The owner makes profiles; none after an install; no API call | CON-522, CON-536 | gateway: every method on `/profiles`; CLI; page (browser test, fa and en, 320px) |
| Fields of a profile, `source` as a filter | CON-522, CON-524 | unit: each field, good and bad |
| Patterns; a denied tool does not end the run; never bypass | CON-526, CON-527 | unit: table of commands; gateway: denied, then `completed` |
| The console's folder and tokens | CON-528, CON-530 | unit: paths, links; gateway: a child process looks for the token file |
| Project and user settings, skills, hooks, MCP | CON-529 | gateway: marked files in each place, none acts |
| Refuse when the rules cannot be enforced | CON-531 | gateway: Codex, no `bwrap`, an engine that does not ask; unit: macOS, Windows |
| Without `profile` as today | CON-510, CON-511, CON-523 | all tests of c12, unchanged |
| Same id, polling, cancel, key, statuses, restart | CON-523, and CON-505 to CON-507, CON-514 | gateway: killed while a profile run works: `failed`, one engine start |
| `result` as it is | CON-523, CON-512 | gateway: several lines, spaces at the ends, a last line to parse |
| New error codes | CON-524 | gateway: one test for each, at the POST and at the start |
| List of profiles for a `source` | CON-525 | gateway: no path, rule or other source's profile in it |
| Sub-agents under the same rules | CON-526 | gateway: a fake sub-agent asks for a denied command |
| Own places and queue | CON-534 | gateway: a text request ends while a profile run works, with one thread place |
| Stop the whole tree | CON-533 | gateway: a child with `setsid` and a double fork is gone after cancel, timeout, Stop and a kill of the console |
| AI through the Network, commands direct | CON-532 | gateway: a fake proxy and a fake internal server count their calls |
| HOME, PATH, keyring | CON-530 | gateway: a fake secret service on a test bus answers; another name on the bus does not |
| No secrets in chat or logs | CON-517, CON-535 | gateway: marked texts |
| Seen in the console, can be stopped | CON-535 | gateway and browser test |
| Another user takes the port | CON-537 | gateway: a wrong proof; unit: the example client sends no token to it |

## 2. The API: v1

`profile` stays in v1. The promise of v1 is: "a field or an error code may be added; none is removed or gets another meaning".
"No tools" is what a request without the field gets, and that stays. No old program can get tools by accident: today `profile` is an
unknown field and gives 400. A v2 would copy every route and change nothing for safety.

```json
{"source": "ArcaneBot", "profile": "code-review", "title": "Review 42", "prompt": "Review merge request 42 …"}
```

- With `profile`, the fields `source`, `title`, `prompt`, `system_prompt`, `engine`, `model`, `effort`, `account` and `timeout_seconds`
  mean what they mean today. `system_prompt` is added to the engine's own one, which explains the tools; it is text and changes no rule.
- `engine`, `model` and `effort` come from the profile when the request does not name them. `timeout_seconds` is then the profile's longest time,
  which is also the most a request may ask for (else 400 `invalid_field`).
- Everything else is as today: 202, `request_id`, the statuses, cancel, `Idempotency-Key` (`profile` is a part of the body, so of the hash too).

| Code | When | HTTP at the POST | `error.code` later |
|---|---|---|---|
| `unknown_profile` | No profile has this name | 422 | `failed` |
| `profile_off` | It is off | 422 | `failed` when it waited, `cancelled` when it ran |
| `source_not_allowed` | This `source` is not in its list | 422 | `failed` |
| `folder_missing` | Its folder is gone, or is no longer in a project | 422 | `failed` |
| `rules_not_enforceable` | The engine, the system or a missing program cannot enforce the rules | 422 | `failed` |
| `mcp_server_missing` | A server it needs is not set up for the user | 422 | `failed` |

They are checked at the POST and again just before the start, because a request can wait for hours. While the check of CON-531 still
runs, a request is accepted and waits.

`GET /api/v1/ai/profiles?source=ArcaneBot`, with the token:

```json
{"profiles": [{"name": "code-review", "on": true, "ready": false, "why": "folder_missing"}]}
```

`why` is null or one of the codes above or `checking`. A profile that this `source` may not use is not listed.

`GET /api/v1/ai/proof?nonce=<32 to 64 hex characters>`, without a token: `{"proof": "<hex>"}`, the HMAC-SHA256 of
`console-gateway-proof-v1:<port>:<nonce>` with the token as its key. A program checks it before it sends the token (threats, section 9).
The other checks of c12 (`Host`, browser, proxy headers, limits) hold for it.

## 3. A profile

```json
{
  "name": "code-review", "on": true,
  "folder": "/home/me/work/app", "read": ["/home/me/work/guides"], "write": [],
  "allow": ["Read", "Grep", "Glob", "Agent", "Skill", "Bash(ls:*)", "Bash(git fetch:*)", "Bash(git diff:*)", "Bash(git show:*)",
            "Bash(git log:*)", "Bash(git grep:*)", "Bash(git ls-tree:*)", "Bash(python3 /home/me/bot/review.py comments:*)",
            "Edit(/home/me/bot/rules.md)", "mcp__search__find_code"],
  "deny": ["Bash(git checkout:*)", "Bash(git commit:*)", "Bash(git push:*)", "Bash(python3 /home/me/bot/review.py approve:*)"],
  "mcp": ["search"],
  "user_settings": true, "user_instructions": false, "skills": true, "project_instructions": true,
  "keyring": true,
  "engine": "claude", "model": "auto", "effort": "high", "max_seconds": 3600,
  "sources": ["ArcaneBot"]
}
```

- `folder` is a folder inside a project of the console. No folder of a profile may be, hold or lie in the console's folder, be `/`, or be the home folder itself.
- `write` is for a command that keeps files of its own. Empty by default.
- Rules may name `Read`, `Grep`, `Glob`, `Edit`, `Write`, `Bash`, `Agent`, `Skill` and `mcp__<server>__<tool>`. A bare `Bash`, `Edit` or `Write`, and any other tool, is
  refused when the profile is saved. Web tools can come later.
- `/one/file.md` is an absolute path here. Claude's own rules write that as `//one/file.md` [1]; the console translates.
- Off by default: `user_settings`, `user_instructions`, `skills`, `project_instructions`, `keyring`. `skills` and `user_instructions` need `user_settings`.
- A running request keeps the rules it started with. Turning the profile off or deleting it stops its runs at once.

## 4. What enforces the rules

Three layers. Each one alone has holes; the first two decide, the third limits the damage of a mistake.

1. **The engine** only offers the tools of the profile (`--tools`), takes no MCP server but the profile's (`--strict-mcp-config`), and gets the deny rules.
2. **The gate** (`ToolGate`, in the console) decides on every call. It is the real allow list.
3. **The cage** (`Cage`, bubblewrap) holds the engine and everything it starts.

### The gate

Claude evaluates "deny, then ask, then allow", and the first match wins, whatever file the rule is in [1]. So the console gives an **ask rule for each
offered tool and `mcp__*`**, no allow rule, and the mode `default`. Each call then comes to the console over
`--permission-prompt-tool stdio`, which `Chat.OnControl` answers already. The console says allow or deny in the same moment; the owner is never asked. A denial
has one short reason, so the AI can choose another way.

Why not `dontAsk`, the mode made for "deny without asking"? It is the documented way [2], but not enough here:

- it still runs file reads and read-only shell commands (`cat`, `grep`, `find`, …) that no rule names [2];
- in it the permission callback is not called [3], so the console would see nothing;
- a sub-agent's own `permissionMode` is used under `dontAsk` [4];
- it denies every edit below `.claude`, whatever the rules say [2], so a rules file kept there could never be edited.

Ask rules are evaluated before the mode [3], and an allow of a hook does not skip them [1]. A hook of our own (`PreToolUse`) was the other choice; it goes on when it
fails unless told otherwise [5], needs a program per call, and cannot live beside `disableAllHooks`. A missing answer to an ask stops the call instead.

Sub-agents use the parent's permission rules [4], and their calls are asked for like the main chat's [6]. The gate treats them the same, and refuses `Agent` fields that change where or how a sub-agent
runs (`isolation`, a team `name`). Background tasks are off (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`) [7].

**A second look.** The stream shows each tool call. When the result of a call comes that the gate did not allow, the console stops the run,
marks the engine as failed and ends the request with `rules_not_enforceable`.

### Commands

A prefix rule alone is not safe, and the engine's documents say so: patterns that limit arguments are "fragile" [1]. The points of the coordinator were checked against the manuals of git 2.53:

| Danger | Checked | Answer of the gate |
|---|---|---|
| `git fetch --upload-pack=<cmd>` | Yes: it names the program of the other end, which is this computer for a local path | Option not in the list: denied |
| `ext::` addresses | Run a command. git refuses `ext` by default (`protocol.ext.allow` = never) | `fetch` takes only the name of a remote, no address or path; `ext` and `file` are set to never |
| `git diff --output=<file>` | Writes a file | Option denied; the disk is read-only (the cage) |
| `git diff --no-index`, or a path outside the project without it | Reads any file: git takes this form by itself for an outside path | Option denied, paths checked |
| `git grep -O<program>` | Starts a program | Option denied |
| Short forms of long options (`--upl`) | git accepts them | Only full names in the list pass |
| Aliases | Cannot replace a command of git; an own alias is no command in the list | Only the listed commands take `:*` |
| Hooks, `core.fsmonitor` | A fetch can start `reference-transaction` | Turned off by `GIT_CONFIG_COUNT` values, which win over files |
| External diff, textconv, credential helper, ssh command | Started from the git config, never from a branch: `.gitattributes` can only choose a driver the config has | The config is read-only in the cage. What the owner has set up there still runs (accepted) |
| `;` `&&` `\|` `$(…)` `>` `<(…)` | A rule for one command must not cover the next one | See below |

How the gate reads a command (`Bash`), with no shell:

- It accepts plain words, quotes, and several commands joined by `&&`, `||`, `;`, `|` or a line break. **Each** command must match an allow rule and no deny rule.
- It denies everything it does not fully understand: `$`, backticks, `( )`, `{ }`, `<`, `>`, a single `&`, an unquoted `*`, `?`, `[` or `~`, a variable before a command, a backslash
  outside quotes. Only `2>&1` and `2>/dev/null` pass.
- A rule matches whole words: `Bash(git diff:*)` is `git`, `diff`, then anything that passes the checks; `git -C /x diff` does not match.
- For git, `:*` works only for commands in a table of the program: `diff`, `show`, `log`, `grep`, `ls-tree`, `ls-files`, `fetch`, `status`, `blame`, `rev-parse`, `merge-base`, `cat-file`. The table has the options that
  only read. Any other git command needs a rule with no `*`.
- In the part a `*` covers, a word (or the value of an option) that is an absolute path, has a `..` part or names a file must lead into the readable folders.
- `run_in_background` and `dangerouslyDisableSandbox` are denied.

### Paths

`Read`, `Grep` and `Glob` see `folder`, `read` and the run's own large outputs. `Edit` and `Write` see only what their rules name. A path is made real first (every link
resolved), then compared; both the path as asked and the real one must pass. The console's folder and `deny_rules` are refused before any rule is looked at.

## 5. What may load

Everything below is an ask or a denial for the gate, so an allow rule from a file never widens a profile. What a file could do besides that decides what may load:

| Thing | Loads | Why |
|---|---|---|
| The project's `.claude/settings.json`, hooks, skills, sub-agents, `.mcp.json` | Never | The settings have an `env` part that goes to every command [7]; with it a branch could choose the program git starts. In `-p` the trust question is skipped [8] |
| The project's CLAUDE.md | `project_instructions` | The console reads the file and adds its text to the system prompt. `@file` lines stay text |
| The user's `settings.json` | `user_settings` | It is the owner's own. Its deny rules still hold; its allow rules do nothing here |
| The user's CLAUDE.md | `user_instructions` | Else `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1` [7] |
| The user's skills and sub-agents | `skills` | Else `Skill` is not offered. A skill's `allowed-tools` is an allow rule [9], so the ask rule wins. Its `` !`command` `` lines do not run (`disableSkillShellExecution`) [9]. Bundled skills are off |
| Hooks and mods | Never (`disableAllHooks: true` stops both [10]) | Without managed settings a mod can approve a call past the permission callback, and some that a deny rule refuses [1]. So the console cannot promise the rules with hooks on |
| MCP servers | Only those in `mcp` | The console copies their definition from the user's own config into a private file. A server is the owner's program: it runs in the cage, but the gate sees only its tool calls |
| Memory of the console and the engine, the connectors of claude.ai | Never | As in c12; `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` [7]; `--strict-mcp-config` [11] |
| `@file` in the prompt, a `/command` at its start | Text | Neither goes through the permission callback [5]; the same answer as in c12 |
| Managed settings of a company | Always | No option removes them [11] |

A `CLAUDE_*` variable the console inherited is dropped for the run, except `CLAUDE_CONFIG_DIR`.

## 6. The cage (Linux)

`bwrap` starts the engine, so sub-agents, commands and MCP servers are all inside:

| Part | In the cage |
|---|---|
| The whole disk | Read-only |
| The console's folder, and the folder `dalan` above it | Empty. Only the private files of this run are there, read-only |
| `.git` of the project | Writable for `git fetch`; `.git/config` and `.git/hooks` read-only |
| Files with an `Edit` or `Write` rule, and `write` | Writable |
| The engine's own folder (`~/.claude`) | Writable, but settings, skills, sub-agents, plugins, mods and CLAUDE.md in it are read-only |
| `/tmp` and `/run/user/<id>` | New and empty, with the ssh agent's socket |
| Session bus | None. With `keyring`: a filtered bus (`xdg-dbus-proxy --filter --talk=org.freedesktop.secrets`) |
| Docker's and podman's sockets | Hidden |
| Processes | A process space of its own: the console and other programs cannot be seen or signalled |
| Network, HOME, PATH, user | As outside |

Why not the whole session bus: over it `systemd-run --user` starts a program outside the cage. Why not Claude's own sandbox: it holds only shell commands, not MCP servers
or the engine's own file tools, sends all network through its proxy, blocks `ssh`, and its documents call it "not a security boundary" [12].

Two traps, each with a test:

- `--die-with-parent` watches the **thread** that started `bwrap` (manual of `PR_SET_PDEATHSIG`), not the process. A thread of the pool that ends would end the run. So one
  thread starts it and waits for its end.
- Ubuntu lets only programs with an AppArmor profile make such a cage. Its package has one (`bwrap-userns-restrict`), which must be loaded. If not, the check fails and says so.

## 7. Network

The engine keeps the proxy of the console (`ConsoleNetwork.Apply`). Its commands do not:

- **Commands**: `CLAUDE_ENV_FILE` names a script that Claude runs before each command in the same shell [7]. The console's script takes away `HTTPS_PROXY`, `HTTP_PROXY`,
  `ALL_PROXY`, `NO_PROXY` (both spellings) and `CLAUDE_CODE_OAUTH_TOKEN`, puts back the proxy values the console itself was started with, if any, and sets the git values of section 4.
- **MCP servers** do not read that script. The console writes the four names as empty, or with the console's own first values, into the `env` of each server, unless the owner's definition has them.
- A VPN of the whole computer is not touched.

This does not depend on the system: the script works wherever Claude has Bash. PowerShell gets its variables only from 2.1.296 and with conditions [7]; no profile runs there yet.

Test: a fake proxy, a fake model behind it and a fake internal server without it. The engine's calls arrive only at the proxy; `curl`, `git fetch` over HTTP and an MCP server's call arrive directly; the same with the
connection off and with a proxy in the console's own environment.

## 8. Systems, stop, engines

| | Linux | macOS | Windows |
|---|---|---|---|
| Hide the console's folder from every child | `bwrap` | `sandbox-exec` could; Apple marks it as deprecated | No way without administrator rights was found |
| Stop everything, also a detached child | End of the process space: the kernel kills all | No sure way: a child that left its group and parent can be missed | A job object that kills on close |
| Profiles | Yes, x64 and arm64, also in WSL2 | `rules_not_enforceable` | `rules_not_enforceable` |

Text requests stay as they are on all systems.

**Stop** (cancel, timeout, the owner's Stop, gateway off, profile off): the request gets its final state at once. The engine is told to interrupt, and after `gateway_profile_stop_wait` seconds the
cage is killed, so git has a moment to remove its lock files. The place is free only when nothing of the run is left. If the console itself is killed, the cage ends with it. After the final answer the cage
is killed too, so nothing works on in the background.

**Codex** cannot enforce a profile today, so it is refused:

- its rules say what may run *outside* its sandbox; they are not an allow list [13]. That a command without a rule runs inside the sandbox is my reading, **unverified**;
- no option gives a list of allowed tools [14];
- its hooks are "a useful guardrail, not a complete enforcement boundary" and need a trust step [15].

A local model is refused too: it needs `--bare` (CON-90), which was not looked at for this. `auto` in a profile is Claude.

### The check (CON-531)

As CON-519 does for text, the console proves this on the installed program: a made-up key, a model server of its own on loopback, a made-up home and project with traps. It costs no usage and runs at
the start and for each new version of `claude`, `bwrap` or `xdg-dbus-proxy`. It passes only when:

1. each kind of call is asked for: a read in the folder, `cat`, a search, an edit, an MCP tool, a skill, and a command of a sub-agent with `permissionMode: acceptEdits`;
2. a denied call does not run and the AI gets another turn;
3. no trap acts: allow rules, a hook, `env`, a skill's `allowed-tools`, a project's MCP server, CLAUDE.md;
4. a command has no proxy variable, sees an empty console folder and cannot write outside;
5. a detached child is gone after the stop.

## 9. Threats

This replaces the table of c12 for requests with a profile. The rest of that table stays.

| Threat | Answer | What remains |
|---|---|---|
| Text in the reviewed code gives the AI orders (prompt injection) | The gate and the cage do not read the text: the AI can only do what the profile allows. `fetch` goes only to the project's own remotes | **The allowed things can be misused**: a wrong review, a comment with text from any readable folder, a bad line in the rules file that later reviews follow. The program must treat `result` as an opinion and never approve or merge because of it alone |
| An allowed command has a hole (the local script, a git driver of the owner) | Cage: read-only disk, no console folder, no way to the bus | It runs as the user: it can read other files of the user, reach the network and send data out. It can read the engine's sign-in from the memory of the same cage |
| The keyring | Only with `keyring`, only this one service | **The keyring does not ask which program wants a secret.** While it is open, every command and MCP server of such a run can read every secret in it, not only the one it needs |
| Another program of the same user reads the token | `source` is a filter, not a proof | It can start any profile that is on. It could already start Claude or read the files itself, so it gains nothing new |
| Another user of the computer takes the port while the console is off | The proof (CON-537): a program that checks it sends no token to a stranger. A new token ends an old one | A program that does not check gives its token away. The other user could then run profiles, read their results (your code), and give the program a false review |
| A web page, DNS rebinding, a tunnel, another user | As in c12: 403 or 401 | |
| A request tries to widen its profile | Unknown fields are refused; the prompt changes no rule | |
| A new version of the engine asks less often | The check before use, the second look in each run | The one call that shows it has already run, inside the cage |
| A mistake in the gate's reading of a command | It denies what it does not understand; the cage | |
| A local service of the user on loopback | The network is open for internal servers | An allowed command that can choose an address reaches it. No such command is in the first profile |

## 10. The run and the data

- The chat is a normal chat of the console in the profile's folder, with `Api` set and the new `Profile`. It gets none of the console's memory, rules or markers. Its messages show tool calls as every chat, with secrets masked (`Audit.Scrub`),
  and denied ones with the reason.
- `result` is the text of the last message of the main chat, as it is. Messages of sub-agents never count.
- After the end the chat is text only, as every chat of the gateway: the owner can ask about it, but nothing runs.
- `gateway_profiles` and `session_profile` (`{session id: profile name}`) are two optional sections of the store. Its version stays. A version before keeps them and does not know them.
- Requests with a profile are sealed files in a folder of their own, `gateway/profile-requests`. A version before does not look there, so it can never run one as a text request.
- Restart: as CON-514. A run that worked is `failed`, `interrupted_by_restart`, and never starts again.
- The queue: `Threads.Schedule` stays the one scheduler. Profile runs count against `gateway_profile_parallel` only, not `thread_max`, and a text request does not count them on its account either. A full account still waits.

### Later, not now

- **Go on with an earlier request**: a field `continue: "<request_id>"`, a new request with its own id. Same `source` and same profile are needed. For this the record keeps the session's id from the start.
- **A profile that edits code in a worktree**: a field `worktree: true`. The console makes a git worktree for the request and gives it as the folder. For this the gate and the cage take the folder of the *run*, never of the
  profile, and a rule may name a path relative to it (`Edit(./**)`).

## 11. Settings

| Setting | Default | From, to | Rule |
|---|---|---|---|
| `gateway_profile_parallel` | 1 | 1, 10 | CON-534 |
| `gateway_profile_queue_max` | 10 | 1, 100 | CON-534 |
| `gateway_profile_queue_timeout` | 14400 s | 10, 604800 | CON-534 |
| `gateway_profile_timeout_max` | 7200 s | 10, 86400 | CON-513: the most a profile's `max_seconds` may be |
| `gateway_profile_max` | 20 | 1, 100 | CON-522: profiles |
| `gateway_profile_rules_max` | 100 | 1, 500 | CON-522: rules in one profile |
| `gateway_profile_command_chars` | 4000 | 100, 20000 | CON-527: the longest command the gate reads |
| `gateway_profile_stop_wait` | 3 s | 0, 30 | CON-533 |
| `gateway_profile_check_timeout` | 60 s | 10, 300 | CON-531 |
| `gateway_profile_login` | 600 s | 60, 86400 | CON-536: a change of a profile on the page needs a login newer than this |

In each profile: `max_seconds`, 3600 when not given.

## 12. What only a live test can show

**Unverified** until the check or the live test has run:

- that Claude 2.1.358 asks for each kind of call with a bare ask rule, also for `Grep`, `Glob` and `Skill`, and in sub-agents (check 1);
- that `--setting-sources ""` with `disableAllHooks` loads no plugin or mod (check 3);
- that the engine works with a read-only home and can save its own files in the cage (check 4);
- that the real keyring answers through the filtered bus, and that a real sign-in, Network connection and internal server work together (live).

The live test, once, after the release, with the owner's yes: a small test profile (`ls`, `git fetch`, `git log`, the one command that reads the keyring, one MCP search, an edit of a copy of the rules file). One request that uses each
of them, one sub-agent, and one denied command; then one cancel. Compare the chat with what was asked, look at the sockets of the engine and of `git fetch`, and count the processes that are left.

## Sources

Read on 2026-12-27. Claude Code: `code.claude.com/docs/en/…`; the installed program is 2.1.358 and its `--help` was read. Codex: `learn.chatgpt.com/docs/…`. Git, bubblewrap, xdg-dbus-proxy and prctl: the manuals of the installed versions.

1. `permissions`: order of the rules, lists of all files merge, hooks do not skip ask and deny rules, `//` paths, limits of command patterns, what a mod can approve
2. `permission-modes`: `dontAsk`, protected paths
3. `agent-sdk/permissions`: the order hooks, deny, ask, mode, allow, callback; no callback in `dontAsk` or for a call already allowed. That `--permission-prompt-tool stdio` behaves the same is **unverified**; the console uses it today
4. `sub-agents`: the parent's rules hold; a mode set for a sub-agent is used under `default` and `dontAsk`
5. `hooks`: a failed hook goes on unless `onFailure: "block"`; no `PreToolUse` for `@file` and injected commands
6. `tools-reference`, Agent tool: a sub-agent's own calls are checked against the rules and prompt like the main chat's
7. `env-vars`: the variables named here
8. `claude --help`, `-p`; the environment part: `env-vars`, "Precedence"
9. `skills`: `allowed-tools`, injected commands, `disableSkillShellExecution`
10. `plugins/mods/overview`, `hooks`: `disableAllHooks`
11. `agent-sdk/claude-code-features`: what loads whatever `--setting-sources` says
12. `sandboxing`, `sandbox-reference`, `sandbox-troubleshooting`
13. `agent-configuration/rules`
14. `config-file/config-reference`: only single switches were found
15. `hooks` (Codex)
