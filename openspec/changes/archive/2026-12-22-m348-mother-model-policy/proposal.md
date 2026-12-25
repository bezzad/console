# m348 · Console: the main session keeps its strong model; effort by category

## Why
The main session plans the work, so the owner wants a strong model there, always. Today the console's own turn planning
(CON-416) moved an owner's opus chat to sonnet after a simple question. Every change of model inside a conversation
also throws the prompt cache away, so it costs money. And a planned model stayed after an explicit pick until the
owner's next message, because the console's own messages returned early.

## What Changes
- CON-416 is removed: no per-turn planning of the main session, with its settings (`route_planning`,
  `route_plan_short`, `route_plan_long`). What the owner picked is what runs, for the console's messages too.
- CON-418: the main session's model changes only by the owner's pick or by CON-420.
- CON-419: no "default" for a main session: its pickers list real models and levels; a stored or sent `default` is the
  strong model of the engine (from the model tiers) on medium effort.
- CON-420: near or at the usage limit the project's main session moves by itself: another account of its engine with the
  same model, else the other engine's strong model, else it waits as before. The chat says where it went.
- CON-421: effort is a category decision: low, medium or high from complexity and risk; a strong model never runs under
  medium; xhigh and max only after high failed, or when asked for by name.
- Modified: CON-98 (the project's main session may switch by itself), CON-120, CON-133, CON-142, CON-297,
  CON-352, CON-353 (no default), CON-403 (effort), CON-411 (the way to xhigh), CON-414 (no planning switch).

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-418 to CON-421, changes the rules above and removes CON-416.

## New settings (rule 4)
- `main_limit_switch` (95, 0 to 100): the used percent of an account at which the main session moves; 0: never by itself.

## Removed settings
- `route_planning`, `route_plan_short`, `route_plan_long`: dropped from the store at the next save.

## Limits kept
- There was no 0 to 100 score in the router: it already used levels. The change is what the levels give.
- The main session never moves back by itself: that would be one more lost prompt cache.
- Threads: the main session still picks their model, effort and account freely.
