# m219: Console v2: Models list

## Why
Difference 4 of the final audit (`console-v2/m213/audit.md`): the approved prototype shows Models as one radio list per
engine ("Parent defaults"), then the engines and models with switches. The app showed filters with checkboxes first.

## What changes
- CON-173 (added): the Settings page `#settings/models` starts with "Default model": one radio list grouped by engine
  (Claude, local models, Codex), the picked model filled with a check. A pick saves the same default the Chat page saves
  (the engine and that engine's model, kept on the PC). Under it, "Available engines & models": the search box, then a card
  per engine with its count, Turn all on/off, a switch for the engine and a switch per model; the custom model field stays.

## Not changed
Which models are on or off, the custom models, the threads and the effort and permission settings (they stay in Chat),
and the rule that an open session keeps its own model. No setting, endpoint or stored value is new.

## New settings
None.
