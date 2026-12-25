# m294: the model menu lists only the models that are on; new models come on by themselves

## Why
The owner turned off every Codex model but a few in ⚙︎ Settings → Models, yet the chat's model menu (main chat and
threads) still listed gpt-5.6-luna, and picking it failed with "not supported".

The cause: the page reads the model lists once, when it loads (`/api/state`), and never again. A change on another device,
or a model Codex added to its `models_cache.json` since, never reached the open page, and the console ran any model the
page asked for. Also, Claude and the local models share one "off" list, and "All on" or "All off" of one part wrote over
the other part's offs, so turned-off models came back on.

## What changes
- CON-294: the model menu reads the models again each time it opens, and lists only
  the models that are on, for Claude, Codex and the local models. A chat that already runs on a model turned off later
  keeps it as its current pick only. A part's "All on" or "All off" keeps the other part's offs.
- CON-297: the console refuses a pick of a model that is off (the chat keeps its own model and says why), and a new chat
  or thread never starts on one: it uses Default.
- CON-295: a model the engine starts to offer (Codex's `models_cache.json` of a signed-in account, as CON-290; Claude's
  list of this console version) shows in ⚙︎ Settings → Models at once and is on by default. A model the owner turned off
  stays off, and a custom model the owner removed stays off, even when the engine offers it later.

No new setting, no new endpoint.
