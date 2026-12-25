# The contract between `dalan` and the console, version 1

`dalan run` starts the console as a child process and knows nothing else of it (CON-468). `tests/contract/console_contract.sh <dalan> <console>` tests both sides from outside, with a `dalan` built from the one Dalan commit in `tests/contract/dalan-commit` (CI-03). The number of the contract is `Contract` in `src/Console/Tunnel.cs`; each release says it in its manifest. Dalan has the same document for its side: a change goes to both.

```
dalan start → dalan run → <console> start --tunnel
```

The console's launcher stands in between (CON-472): `console start --tunnel` starts `console run --tunnel`, passes the lines of stdin and stdout on, and ends with its exit code.

## Prepare

`<console> prepare --url https://mypc.dalans.ir --folder <folder> --json`, run by `dalan console setup`: turns the console on for this address behind Dalan's passkey, and adds the folder as a project when there is none. Exit code 0 and one JSON object: `{"v":1,"port":8792,"project":"app"}` (`project` is `""` when none was added). Any other exit code: the reason is on stderr.

## Run

`<console> start --tunnel`

| Where | What |
|---|---|
| stdin, first line | `{"v":1,"proof":"<64 hex digits: 256 random bits>","host":"mypc.dalans.ir"}`. New for each start (only the console's own launcher gives it a second time, to the version it switches to). Any other line: exit code 2 |
| … optional field | `"update":{"server":"https://dalanet.ir","proxy":"socks5://…"}`: for the console inside `dalan` only. `console` ignores it: it has an update of its own (CON-473) |
| stdin, later lines | `{"v":1,"ask":"busy"}`: must an update wait? An unknown line is ignored |
| stdin open | `dalan` lives. When it closes the console says `stopped`, frees its port at once and ends with 0 |
| stdout | `{"v":1,"event":"ready","port":8792,"version":"…"}`: requests may come. `{"v":1,"event":"stopped"}`: no more requests. `{"v":1,"event":"busy","busy":true}`: the answer to `ask`. Any other line is a log line |
| stderr | Log lines |
| Exit code | `0` wanted. `2` cannot start (root, the port taken, the store unreadable): not started again. `75` or `3` with an update that waits: `dalan` ends with that code and the launcher switches. Any other: started again after 1 s, doubling to 30 s |

## Requests

`dalan` sends a visitor's request to `127.0.0.1:<port of ready>`, only between `ready` and `stopped` (or the end of the process). At any other time the visitor gets the page "does not answer", behind the passkey as always.

| Header | From | The console refuses (401) when |
|---|---|---|
| `X-Tunnel-Proof` | `dalan`; a visitor's own is dropped | it is not this start's proof |
| `X-Forwarded-Host` | Dalan's server | it is not the `host` of the first line and of `prepare`'s address |
| `X-Dalan-Auth-Time` | Dalan's server, only after the passkey | it is missing |
| `X-Dalan-User` | Dalan's server | |

Every check must hold; anything missing or unknown means refused, never open. No other site gets `X-Tunnel-Proof`.

## The proof

Only in the memory of the two processes, the pipe between them and the header on loopback. Never in an environment variable (assistants below the console inherit it), a command line, a file, stdout or a log. Programs the console starts inherit neither the contract's stdin nor its stdout.

## Change

A new field is optional and an old one is never removed. A side that sees another `v` refuses.

## Times

Seconds. `dalan.json`: `"console_times": {"first_wait": 1, "max_wait": 30, "stop_wait": 8, "busy_wait": 15}`, the pause before a new start and its most, the time to end, the time to answer `ask` (no answer is busy). The console: `port_wait` 15 (a port still in use), `stop_wait` 8 (its chats' time to close). Keep `stop_wait` under 10: the launcher ends everything then.
