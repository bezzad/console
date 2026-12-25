# m285: GPT models work when a local Codex gateway is off

## Why
The owner (console v2.142.0, account "Mofid GPT"): every message to a GPT model failed. `~/.codex/config.toml` sends
Codex through a local cost gateway (`model_provider` with `base_url = "http://127.0.0.1:8787/chatgpt"`) that was not
running, and a named account links that file, so every turn failed with "stream disconnected … 127.0.0.1:8787". The shared
`models_cache.json` was written by a newer Codex (0.173) for another sign-in, so the console's Codex (0.147) could not read
it ("missing field `supports_parallel_tool_calls`"). The chat showed the error twice, plus Codex's log lines, and stayed
"still answering" while Codex retried.

## What changes
- CON-278: before a Codex turn, when the account's `config.toml` picks a provider whose `base_url` is on this PC (loopback)
  and nothing answers there, that turn runs on Codex's own `openai` provider (`-c model_provider="openai"`) and the chat
  shows one grey info line naming the gateway. A gateway that answers, or one on another host, is used as set.
- CON-279: a named Codex account keeps its own `models_cache.json` (never linked; an old link is removed), so Codex writes
  a list for its own sign-in and version.
- CON-280: a Codex failure is one short red line ("Codex: cannot reach http://127.0.0.1:8787 (is it running?)"); Codex's
  own log lines stay out of the chat; on `turn.failed` the console ends the turn at once, so the next message goes.

No new setting.
