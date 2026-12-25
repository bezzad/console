# m292: GPT models in the model menu; the model picks the engine

## Why
The owner: the model menu beside the message box listed Claude and local models, never the GPT models of the signed-in
Codex accounts. Codex's list was only "default" and custom names, and the menu showed only the chat's own engine. A
GPT model could also be set as a thread's model while the thread ran on Claude. On the owner's PC GPT did not work at all:
Codex said "Reconnecting... waiting for network" with no address.

## What changes
- CON-290: Codex's models are "default", then each signed-in Codex account's own `models_cache.json` (the models Codex
  lists, in its order, each once), then the custom ones. The model menu has a group for every engine that is on: Claude,
  then Codex, then the local models.
- CON-291: the model decides the engine. A GPT model runs on Codex, on the chat's Codex account; a Claude or local model on
  Claude, on its Claude account. In the menu, the page and the console (a chat, a config message, a thread's setup).
- CON-292: a Codex error with no address ("waiting for network") says "cannot reach the model's server: check this PC's
  network, DNS, proxy or VPN".

No new setting.
