# The code of the console

A web page for AI chat and a terminal on this PC, in one file (CON-01): no package, the page (`web/`) embedded. `console help`
lists the commands; the user guide is `docs/CONSOLE.md`. Rules: `openspec/specs/console/spec.md`.
Tests: `tests/console/run` (black-box, a fake `claude`; run as a normal user, the console refuses root).

```sh
console init              # the gateway secret (once); give it to the gateway
console projects add work ~/src/app
console enable
console serve             # http://127.0.0.1:8792
```

## Data: one folder, sealed

`~/.config/dalan/console/` (macOS `~/Library/Application Support/dalan/console`, Windows `%APPDATA%\dalan\console`;
`DALAN_CONSOLE_HOME` moves it), 0700, every file 0600:

| File | What |
|---|---|
| `store` | settings, gateway secret, cookie key, accounts and their tokens, archive, titles, session projects and accounts, Codex threads, Codex accounts (name, label, note) and each session's Codex account, the memory (CON-33). One JSON document (`"v": 1`), AES-GCM sealed (`DLC1` + nonce + tag + ciphertext), written to a temp file, flushed, renamed |
| `key` | the 32-byte key of this PC (Windows: sealed with DPAPI for this user, CON-84). Never in the binary; a copied `store` opens nowhere else |
| `audit.sealed` | the audit log: one sealed line per event, appended; `console audit` reads it |
| `speech/` | CON-546: the files of speech to text on the page's device, each under its SHA-256; prepared automatically for supported Persian dictation unless switched off (`Speech.cs`) |
| `gateway/` | the AI Gateway: one sealed file per request (`requests/`), the files of its runs and the Codex folders |
| (in `store`) `session_api` | CON-515: {sid: program} of a chat a program asked for through the gateway |
| `runtime/` | the 0600 `--settings` file of each running Claude (it holds the account's token), deleted when that Claude ends and at every start |
| `locks/` | one lock file per open session |
| (in `store`) `session_sources` | CON-128: {sid: "app:Name"} of a headless session the console saw running under another program |
| (in `store`) `held` | CON-616: per chat, messages waiting for a Codex answer, summary or limit, with their files |
| (in `store`) `sends` | CON-113: the ids of the last `sends_kept` messages the console took (`Sends.cs`) |
| (in `store`) `sent_rows` | CON-317: owner messages until the transcript shows them, bounded by `sends_kept` |
| (in `store`) `model_catalog` | CON-551: {engine: {account: {at, tried, error, models}}}, the models each account's own program lists (`ModelCatalog.cs`) |
| (in `store`) `account_out` | CON-558: {engine/account: {stamp, at}}, the sign-ins an engine refused: a short hash and the time, never a token (`AccountGate.cs`) |
| (in `store`) `pr_watch` | CON-92: {sid: [pull request]} the agent watches with `gh pr view` (`PrWatch.cs`) |
| (in `store`) `tasks` | CON-575: {id: task}, the owner's tasks: title, status, one entry with the text and the files, runs (`OwnerTasks.cs`). Optional: an older console keeps it and does not use it |
| `codex/NAME/` | a Codex account's `CODEX_HOME` (CON-62): its own `auth.json` (written by Codex), links to every other entry of `~/.codex` |

Uploads go to `~/.cache/dalan/console-uploads` (`DALAN_CONSOLE_UPLOADS`), kept 7 days: Claude may read them, while
the console folder is in every Claude's deny rules.

## Token isolation (CON-27)

Every Claude the console starts (chat, terminal, `health --live`) gets `CLAUDE_CODE_OAUTH_TOKEN` in its environment
and in its own 0600 `--settings` file: the account's token, or `""` for the PC's own login and for a local Ollama
model. `--settings` beats `~/.claude/settings.json` key by key, so another token there never leaks in. Codex and the
shell get no Claude token. The console never writes `~/.claude/settings.json`.

## Shell (CON-19)

On by default; ⚙︎ Settings › Console or `console shell off` turns it off (the page gets 403 only for the public address). Refused for root. A new shell needs a
login newer than `shell_reauth` (600 s). The page has tabs, one per shell (CON-71); when no page has watched any shell for `shell_idle` (900 s), all are closed. A real pty:
`posix_openpt` + `posix_spawn` with `POSIX_SPAWN_SETSID` on Linux and macOS, ConPTY on Windows (`Windows.cs`), behind `IPty` (CON-84).

## Code

`Main` (`start`, `run`, `version`), `Launcher` (CON-472), `Releases` (CON-473: the signed update and its public keys), `Program` (the other commands), `Store` (paths, key, seal, store), `Audit`, `Config` (settings, folder
policy), `AccountGate` (CON-557: which account may get work, and why not), `Threads.Standing` (CON-564..569: the places and why each task waits, one record for the page and the main session), `Accounts` (accounts, child env, settings files, processes, HTTP clients), `Http` (a small HTTP/1.1 server and
SSE), `Tunnel` (contract v1 with `dalan`, docs/CONSOLE-CONTRACT.md), `Auth` (gateway secret, Dalan passkey guard, cookie, CSRF), `Api` (routes), `Sessions` (`.Page`: a chat for the screen, page by page from the end of its transcripts, CON-600 to CON-602; `History` is the whole one, for the engines), `Chat`, `Term`, `Pty`,
`Speech` (CON-546: the pinned files of speech to text on the page's device), `Programs` (CON-84: a program on PATH, an npm `.cmd`, a Windows command line, folder rules), `Windows` (DPAPI key, ConPTY),
`Memory` (the shared memory and the remember marker), `OwnerTasks` (CON-574..598: the owner's tasks; `.Rewrite` the text-only rewrite, `.Runs` the loop that sends a run to a main session and judges its end, `OwnerTaskRules` its pure rules, `Chat.Tasks` and `Threads.Runs` the hooks; not the tasks of `Threads`, which are the parts a main session hands out), `PrWatch` (CON-92..94: pull requests a session printed, their badges, the message to the session), `Usage` (limits and titles), `History` (token history, CON-73: read from the transcripts, nothing stored), `Sources` (CON-128: the app that made a session), `Health`, `Json`, `Libc`, the AI Gateway (`Gateway`, `GatewayApi`, `GatewayBody`, `GatewaySettings`, `Chat.Api`, `TextOnly`; docs/AI-GATEWAY.md). JSON is `JsonNode` only (no reflection); P/Invoke is source
generated. Warnings are errors, so an AOT or trimming warning fails the build.
