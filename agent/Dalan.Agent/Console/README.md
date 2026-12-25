# dalan console

A web page for AI chat and a terminal on this PC (chat and terminal), inside the agent file (CON-01): no package,
the page (`web/`) embedded. `dalan console help` lists the commands; the user guide is `docs/CONSOLE.md`. Rules: `openspec/specs/console/spec.md`.
Tests: `tests/console/run` (black-box, a fake `claude`; run as a normal user, the console refuses root).
The code is frozen here (DEL-24): `docs/CONSOLE.md`, "The freeze", says how to lift that for an urgent fix.
Nothing here names the agent (ARC-07); `agent/Dalan.Console` builds the same code as the program `console` (CON-470).

```sh
dalan console init              # the gateway secret (once); give it to the gateway
dalan console projects add work ~/src/app
dalan console enable
dalan console serve             # http://127.0.0.1:8792
```

## Data: one folder, sealed

`~/.config/dalan/console/` (macOS `~/Library/Application Support/dalan/console`, Windows `%APPDATA%\dalan\console`;
`DALAN_CONSOLE_HOME` moves it), 0700, every file 0600:

| File | What |
|---|---|
| `store` | settings, gateway secret, cookie key, accounts and their tokens, archive, titles, session projects and accounts, Codex threads, Codex accounts (name, label, note) and each session's Codex account, the memory (CON-33). One JSON document (`"v": 1`), AES-GCM sealed (`DLC1` + nonce + tag + ciphertext), written to a temp file, flushed, renamed |
| `key` | the 32-byte key of this PC (Windows: sealed with DPAPI for this user, CON-84). Never in the binary; a copied `store` opens nowhere else |
| `audit.sealed` | the audit log: one sealed line per event, appended; `dalan console audit` reads it |
| `runtime/` | the 0600 `--settings` file of each running Claude (it holds the account's token), deleted when that Claude ends and at every start |
| `locks/` | one lock file per open session |
| (in `store`) `session_sources` | CON-128: {sid: "app:Name"} of a headless session the console saw running under another program |
| (in `store`) `pr_watch` | CON-92: {sid: [pull request]} the agent watches with `gh pr view` (`PrWatch.cs`) |
| `codex/NAME/` | a Codex account's `CODEX_HOME` (CON-62): its own `auth.json` (written by Codex), links to every other entry of `~/.codex` |

Uploads go to `~/.cache/dalan/console-uploads` (`DALAN_CONSOLE_UPLOADS`), kept 7 days: Claude may read them, while
the console folder is in every Claude's deny rules.

## Token isolation (CON-27)

Every Claude the console starts (chat, terminal, `health --live`) gets `CLAUDE_CODE_OAUTH_TOKEN` in its environment
and in its own 0600 `--settings` file: the account's token, or `""` for the PC's own login and for a local Ollama
model. `--settings` beats `~/.claude/settings.json` key by key, so another token there never leaks in. Codex and the
shell get no Claude token. The console never writes `~/.claude/settings.json`.

## Shell (CON-19)

On by default; ⚙︎ Settings › Console or `dalan console shell off` turns it off (the page gets 403 only for the public address). Refused for root. A new shell needs a
login newer than `shell_reauth` (600 s). The page has tabs, one per shell (CON-71); when no page has watched any shell for `shell_idle` (900 s), all are closed. A real pty:
`posix_openpt` + `posix_spawn` with `POSIX_SPAWN_SETSID` on Linux and macOS, ConPTY on Windows (`Windows.cs`), behind `IPty` (CON-84).

## Code

`Program` (the `dalan console` commands), `Store` (paths, key, seal, store), `Audit`, `Config` (settings, folder
policy), `Accounts` (accounts, child env, settings files, processes, HTTP clients), `Http` (a small HTTP/1.1 server and
SSE), `Tunnel` (contract v1 with `dalan`, docs/CONSOLE-CONTRACT.md), `Auth` (gateway secret, Dalan passkey guard, cookie, CSRF), `Api` (routes), `Sessions`, `Chat`, `Term`, `Pty`,
`Programs` (CON-84: a program on PATH, an npm `.cmd`, a Windows command line, folder rules), `Windows` (DPAPI key, ConPTY),
`Memory` (the shared memory and the remember marker), `PrWatch` (CON-92..94: pull requests a session printed, their badges, the message to the session), `Usage` (limits and titles), `History` (token history, CON-73: read from the transcripts, nothing stored), `Sources` (CON-128: the app that made a session), `Health`, `Json`, `Libc`. JSON is `JsonNode` only (no reflection); P/Invoke is source
generated. Warnings are errors, so an AOT or trimming warning fails the build.
