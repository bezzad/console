# Console v2: audit and decisions (main at f988cb0, 2026-12-10)

## 1. Orchestration: what exists and what is missing (spec 07)

The parent (an orchestrator chat, CON-122) acts by markers in its answer that the console takes out and runs; the
console tells it what happened in `[Console thread]` messages. Claude, Codex and Ollama chats all run through `Chat`.

| Required behaviour | Today | Missing | Change | Tests | Risk |
|---|---|---|---|---|---|
| Create / reuse a worker | `[[console:thread]] {title, task}`; same title = same thread (`Threads.Hand`) | task id | each hand makes a task `k…` on that thread | black-box | low |
| Priority | none | all | `priority`: `high`, `normal` (default), `low`; changed by marker or page | black-box | low |
| Prerequisites | none | all | `after: [titles]`: waits until each named thread's latest task is done; cycles and unknown names refused | black-box | medium |
| Queue and scheduling | every task starts at once | queue, order, cap | eligible = queued + prerequisites done; order priority, then age; start while fewer than `thread_max` work; one running task per thread; runs on every change, not on page presence | black-box | medium |
| Parallel work | unlimited | cap | `thread_max` setting (3) | black-box | low |
| Stop | owner's Stop interrupts a turn (`interrupt`) | parent can't | `stop`: interrupt; task `stopped`, history kept | black-box | low |
| Pause | none; no engine can suspend a turn | — | **not implemented**: Stop + Continue instead | — | — |
| Continue / reopen | a new task reopens the thread's session (`Feed`) | for a stopped task | `continue`: back in the queue, runs on the same session | black-box | low |
| Cancel | none | all | `cancel`: `cancelled` (interrupted if running); tasks after it stay blocked | black-box | low |
| Close | chat closes 30 min after its turn (CON-135) | on request | `close`: the chat process ends now; thread and history stay; a new task reopens it | black-box | low |
| Supervision | live state per thread (CON-140); parent told at turn end (CON-123) | the queue | each `[Console thread]` message ends with the queue: running, next, blocked with reason | black-box | low |
| Questions, permissions | `[[console:question]]` (CON-125); permissions in its chat | — | kept; a waiting task holds its place | existing | — |
| Usage limits | thread `limited` until reset (CON-139) | queue aware | a limited task holds its place, not done | black-box | low |
| Failures | thread `failed`, parent told | queue aware | task `failed`; dependants stay blocked | black-box | low |
| Restart, reconnect | state from the live chat (CON-140) | queue | queue in the sealed store; at start a running task with no live chat becomes `stopped` and never runs again by itself; queued tasks are scheduled; one locked queued→running change, so no double start | black-box | medium |
| Manual controls | the list opens a thread | actions | `POST /api/threads/control` (CSRF), the same code as the markers | black-box + browser | low |
| Natural language | — | — | the orchestrator rule lists the controls; "stop A" makes the parent write the marker | black-box (fake) | low |
| Compact, carry | threads kept (CON-135) | tasks | tasks belong to the thread; `Reparent` moves them; `Brief` lists the queue | black-box | low |

Markers (one per line, JSON after, taken out of the shown text):
- `[[console:thread]] {"title", "task", "priority"?, "after"?: [titles]}`
- `[[console:control]] {"title", "action": "stop" | "continue" | "cancel" | "close" | "priority", "priority"?}`

Task states: `queued`, `blocked`, `running` (inside: the thread's working, waiting, question, limited), `done`,
`failed`, `stopped`, `cancelled`. Page words: Queued, Running, Waiting on you, Blocked, Resolved, Cancelled, plus
Stopped and Failed as their own words.

## 2. Screens and the rest

| Area | Today | v2 wants | Step |
|---|---|---|---|
| Thread references | one card per thread at the end of the chat (`threadCard()`) | a card under the exact message, per occurrence, frozen arrows; kinds read from the transcript (the markers stay in it) | m196 |
| Thread header | threads button shows inside a thread too (CON-124) | back + title + one state; no threads button | m196 |
| Threads panel | header popover list (CON-124) | grouped by state, priority, prerequisites, controls | m197 |
| Parent session | any non-thread chat orchestrates; many per project | one parent per project; older sessions stay | m198 |
| Navigation | tabs Chat / Terminal / Sessions, ⚙︎ in header | phone Projects / Chat / Terminal / Settings with back stack; desktop panes | m199 |
| Messages | `markdown.js` bidi, copy, times, ack | swipe to reply, reply kept with the message | m200 |
| Chat list | `sessCard()` (CON-107..112), sections by app (CON-129) | Pin + Archive inside, source filter by Search | m201 |
| Usage | ring + `accountMenu()` popover | two concentric rings, non-modal popover | m202 |
| Settings, devices, projects | phone-style list (CON-78..80), Add a device (CON-96) | one title, General first, Updates in Console, Devices, project settings from the project, round swatches | m203 |
| Kept as is | accounts (CON-32, CON-119), Codex (CON-62..65), Ollama (CON-75, CON-90), models (CON-120..142), terminal (CON-71, CON-49), memory (CON-33, CON-105, CON-106), voice (CON-42..60), PR watch (CON-92..94), plugins (CON-102..117), updates (CON-134), questions (CON-132), sealed store, passkeys, CSRF, no root, folder policy | same | every step |
