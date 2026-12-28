# Where the lists come from

Checked on 28 December 2026 with Claude Code 2.1.358 and Codex 0.180.0, and in their published sources.

## Codex

`codex app-server` has `model/list` (`cursor`, `limit`, `includeHidden` → `data`, `nextCursor`). It gives the id, the display name, the
effort levels and the default level. The console already talks to this server for the quota, on the account's own sign-in.

Codex answers from `models_cache.json` when that file is under 5 minutes old, else it asks OpenAI. When that fails it still answers,
with an old list or the one inside the program, and says nothing of it. Only the `fetched_at` of the cache file tells: the server
confirmed the list then. So an answer counts only when `fetched_at` is newer than `models_refresh_fresh` seconds. With an API key Codex may
use only its built-in list; the console says so and keeps what it had.

## Claude

`claude -p` with stream-json answers the control request `initialize` with `models` (`value`, `resolvedModel`, `displayName`,
`supportsEffort`, `supportedEffortLevels`) and `account`. This is what `supportedModels()` of the Agent SDK reads. No user message is sent,
so no model runs.

The answer has no time and no sign that it is complete. Tried here:

| State | Answer |
|---|---|
| Signed in, the user's own Claude folder | 15 models: aliases and full names |
| Signed in, a new Claude folder, 10 seconds later too | the 5 aliases only |
| Signed out | the 5 aliases only, `tokenSource` is `none`, no error |

So the console runs Claude with the user's own folder, refuses an answer with no sign-in, calls it partial when all full names are
gone at once, and takes a single model away only after `models_missing_reads` complete answers in a row without it.

## Not used

- `GET /v1/models` of the Claude or OpenAI API: a list of the API, not of a subscription, and it would need the token itself.
- A fixed list of new names: nothing is guessed. The old Claude list stays only until the first good answer.
- Codex's levels `ultra` and `persistent`: they change how Codex works (it hands work to helpers, or goes on by itself), not only how long it
  thinks. `max` is offered where the model lists it.
