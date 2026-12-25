# m152: choose the models

## Why
Owner (2026-12-06): the console's model pickers show every model. Settings should let the owner choose which engines
and which models are on, close to the Providers page of the T3 app, so only those appear in the pickers.

## What changes
- CON-74 (new): a **Models** card in ⚙︎ Settings. One part per engine: Claude, Local (Ollama, when it has models) and
  Codex (when installed). Each part has an on/off switch for the engine, a switch per model, its count, Turn all off /
  Turn all on, and a box to add a custom model (Claude and Codex). A filter box narrows the list.
- The pickers of the console show only the models that are on, and `default` always. An engine that is off is not in
  the engine picker. At least one of Claude and Codex stays on.
- Kept on the PC (not in the browser), so every device sees the same list. New settings: `models_off`
  (`{claude: [...], codex: [...]}`, starts empty) and `engines_off` (`claude`, `codex`, `ollama`; starts empty).
  `claude_models` and `codex_models` (the custom models) can now be set from the page too.

## Not changing
- An open session keeps the model it runs on, even if that model is turned off later.
- No favourites and no ordering (owner chose to leave them out for now).
