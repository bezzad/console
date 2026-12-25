# Design

## Context
The CLI flags and PC defaults exist. The session store currently saves only the selected model alongside the engine.

## Goals
Keep effort local to a chat or a thread. Keep the normal model choice automatic.

## Decisions
- Save model and effort together, including a pending choice during a turn. Store the literal `default` to preserve a reset.
- Snapshot the parent's effort on a fresh queued thread. Respect an explicit `thread_effort`. Map Max to Extra high on Codex.
- Use the existing Codex catalog for available levels and default. Use Claude Code model defaults and a Medium fallback for unknown models. These values position the gauge only.
- Use the composer popover, shared Button, a native range and named stops. Reuse `main_effort_claude`, `main_effort_codex` and `thread_effort`. No new settings.

## Risks
An external CLI configuration can change the actual default. Label automatic mode explicitly and omit the flag so the CLI remains in control.
