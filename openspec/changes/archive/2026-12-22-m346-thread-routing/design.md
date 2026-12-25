# Design

## Context
Baseline a2db6a42. The last agent PR (#697) passed the agent, build, browser, specs and Result jobs. #698 passed pr-checks.
Hand copied the parent's setup. Ready accepted absent and cancelled tasks. The launch callback could finish a newer turn.
Accounts.Models can contact Ollama. Keep discovery outside the queue lock.

## Goals / Non-Goals
Reuse the sealed task queue and resume loop. Plan once in the parent. Enforce routing and reservations in the agent.
Keep separate provider session IDs. A model description alone cannot verify an image tool.

## Decisions
Validate tasks and DAG before dispatch. Reserve under Threads.Gate by changing the existing task to running.
Tie events to a dispatch generation. Recheck before posting. Snapshot quota windows outside the lock.
Preserve per-task evidence and an independent bounded history. Show details inside the checklist.
Use deterministic tests with injected times and fake accounts, then exercise both CLIs in console tests.

## Settings
route_auto true, route_missing standard, model_tiers and route_rules from Routing defaults, model_caps and project_route_rules empty.
quota_fresh 600 seconds, quota_high 50, quota_low 20, quota_hysteresis 5, quota_unknown_slots 2.
slots_many 4, slots_two 2, slots_one_high 2, queue_aging 1800 seconds, route_escalate_max 2, route_min_samples 5,
route_cooldown 60 seconds, route_history 500, route_nudges 2, route_fix_tries 2, route_start_tries 3,
route_catalog_cache 60 seconds, route_planning true, route_plan_short 80, route_plan_long 1200. Keep thread_max as the global ceiling.

## Rollback
Turn `route_auto` off: hands without a model run on `route_missing` with medium effort; `route_planning` off keeps the
main session on its pick; `slots_*` equal to `thread_max` give back the old fixed number of places. A full rollback installs the previous agent;
the extra task fields (`spec`, `lease`, `route`, `blocked_by`) are ignored by it.

## Risks / Trade-offs
Shared account consumption cannot be attributed to a task. Record reliable measurements only.
Evidence reported by a worker needs review. Keep unknown quota bounded and require fresh room after exhaustion.

## Migration Plan
Add optional fields. Resume old tasks with saved choices. Stop interrupted work on recovery and recheck queued work.
Before downgrade drain the queue, since older versions treat cancellation as success. Restore the previous agent and sealed store together.
