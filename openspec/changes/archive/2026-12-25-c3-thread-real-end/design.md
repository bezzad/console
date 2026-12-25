## Context

A thread's limit and its question already keep the task `running` in the store while the thread's own state says what it waits for. The new states use the same way, so nothing that reads tasks changes.

## Decisions

- **States of the thread, not of the task**: `outside` (Waiting) and `look` (Needs a look). The task stays `running`, so `after` is not satisfied and a wake-up is a turn of the same dispatch (its lease).
- **No place, but its paths**: a waiting thread holds no place (CI and releases take long). It keeps its `touches`, so no task on the same files starts in the middle, until `thread_wait_max` seconds; then they are free. So nothing waits for ever, and a wait of two tasks for each other ends too.
- **Whose pull request**: only one printed by a tool call that creates it (`gh pr create`, or a `create_pull_request` tool) belongs to the running task. A link in a text, or one of an older task, blocks nothing.
- **After the merge**: `gh run list --commit <merge commit>`; the newest run of each workflow over the task's merge commits counts, so a fix in a later pull request replaces an old failure. Scheduled runs are left out. No workflow name is in the code. With no run at all it settles after one `pr_watch_interval`.
- **gh fails**: the state is unknown, and unknown waits. It is never done.
- **Fresh at the end**: a turn's end reads its open pull requests once more, because the watch may be one interval old.
- **One question**: a short message in the same session, not a new dispatch with the whole task. `route_nudges` 0 turns it off.
- **Background tasks**: Claude Code's own `background_tasks_changed` list. They die with its process, so a thread that waits only for them stops at a restart, as before.

## Risks

- A pull request made in another way than those two is not seen: then only the thread's own words count.
- A worker that says "waiting" for something the console cannot see is not woken; the main session hears it after `thread_wait_max`.
