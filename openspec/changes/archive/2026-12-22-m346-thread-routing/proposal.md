# m346 · Console: capability routing, quota-aware scheduling and a strict task graph for threads

## Why
The main session plans and the threads do the work, but today a new thread silently runs the main chat's model and
effort (CON-375), `thread_max` is a fixed number whatever the accounts have left, a cancelled or unknown prerequisite
frees the tasks that wait for it, and a thread on a full account waits for the reset even when another account or
engine has room. The owner wants the main session to plan (what, how hard, which skills, in which order) and the
console's own code to decide the rest: the model and effort, the account, how many threads run, when, and what happens
on a limit or a failure. These rules must hold even when the main session forgets them or is itself on a limit.

## What Changes
- CON-400: a hand carries a task spec (`category`, `needs`, `complexity`, `risk`, `scope`, `accept`, `tdd`,
  `touches`, `why`); bad values are refused per field and told once; a hand with no spec runs on a safe fixed policy.
- CON-401: a new thread never takes the main chat's model or effort by itself; it runs what the router picked, or the
  model and effort the hand names.
- CON-402: a model catalog built from the models that are really on (Claude, Codex's own list, custom and local), with
  a tier (cheap, standard, strong) and capabilities set by the owner (`model_tiers`, `model_caps`); nothing is assumed
  (no image generation unless the owner says so); an unrated model is used only when named.
- CON-403: routing: the task's size sets the lowest tier and the effort; the owner's rules (`route_rules`, global and
  per project) prefer or require an engine, a tier or a capability; the cheapest model that is enough wins; a full
  account never lowers the tier; each pick has a short reason.
- CON-404: one resource manager for every project: each account's room from the numbers the console keeps (both
  windows), unknown or old numbers never count as room, bands with hysteresis, the account chosen when a task starts,
  under the same lock as the queue.
- CON-405: how many threads run at once follows the accounts' room (configurable table), never above `thread_max`;
  a lower number only holds new starts back.
- CON-406: completion first: priority, then work that goes on, then a task others wait for, then age (with aging); an
  account under the low band only finishes work; when every fitting account is full the task waits and says why.
- CON-407: a strict task graph: a task starts only when every prerequisite is done; a failed, cancelled or unknown
  prerequisite blocks it (told once), `unblock` drops those prerequisites, a prerequisite that goes on again makes it
  wait again. This replaces CON-337.
- CON-408: tasks that name overlapping `touches` in the same folder never run at the same time; each thread works in
  its own git worktree and branch.
- CON-409: test-first tasks (`tdd`): the thread reports red and green with `[[console:tdd]]`; a build error is not a
  valid red; the task is done only after a valid red and then green.
- CON-410: failover: a thread paused by a limit moves to an account of its engine with room, else (when nothing pins
  it and its needs allow) to the other engine with a handoff brief; else it waits for the reset as today.
- CON-411: escalation: `escalate` control, and automatic escalation when a task makes no progress after the checklist
  nudges or fails twice for a reason that is not the infrastructure; at most `route_escalate_max` steps.
- CON-412: history: each ended task records its category, size, model, effort, time and outcome; estimates use it only
  after `route_min_samples` runs; the usage report shows it.
- CON-413: the thread card shows the engine, model, effort and account it runs on, and on demand the reason, what it
  waits for, its TDD state and escalations.
- CON-414: ⚙︎ Settings › Models › Routing: automatic routing on or off, the tiers and capabilities of each model, the
  rules (Preferred or Required, also per project), the concurrency table and the quota bands.
- CON-415: the orchestrator's rule asks for the task spec, with an example of a request split by skill.
- CON-416: temporary planning: the project's main session on the default model plans each owner turn on a model of
  its engine that fits the turn's size and risk, never saving it; an explicit pick always runs.
- Modified: CON-143 (dynamic number of places), CON-144 (strict graph), CON-375 (no inheritance), CON-377 (the
  report lists tiers, capabilities, rules and the history).
- Removed: CON-337 (a cancelled prerequisite no longer frees its tasks; CON-407).

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-400 to CON-416, changes CON-121, CON-143, CON-144, CON-224, CON-325, CON-354, CON-375, CON-377 and
  removes CON-337.

## New settings (rule 4)
`route_auto` (true), `route_missing` (`standard`), `model_tiers`, `model_caps`, `route_rules`, `project_route_rules`,
`quota_fresh` (600 s), `quota_high` (50), `quota_low` (20), `quota_hysteresis` (5), `quota_unknown_slots` (2),
`slots_many` (4), `slots_two` (2), `slots_one_high` (2), `queue_aging` (1800 s), `route_escalate_max` (2),
`route_min_samples` (5), `route_history` (500), `route_cooldown` (60 s), `route_nudges` (2), `route_fix_tries` (2),
`route_start_tries` (3), `route_catalog_cache` (60 s), `route_planning` (true), `route_plan_short` (80 characters),
`route_plan_long` (1200 characters).

## Impact
New: `Routing.cs`, `Capacity.cs`, `TaskGraph.cs`, `RouteStats.cs`. Changed: `Threads.cs`, `Chat.cs`, `Config.cs`,
`Api.cs`, `Usage.cs`, `CodexUsage.cs`, `web/chat.js`, `web/settings.js`, `web/i18n.js`, `web/app.css`, tests,
`docs/CONSOLE.md`, `docs/CONSOLE-UI.md`. Old threads, tasks and hands keep working: missing fields take the safe policy.
