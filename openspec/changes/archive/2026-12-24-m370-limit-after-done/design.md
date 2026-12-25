## Decisions

- **A new task, not the old one reopened.** Tasks that wait with `after` point to a task id. The old task stays `done`, so a
  waiting task is never blocked again and a started one never runs twice. Its test-first phases and its statistics stay as
  they are. The new task copies the spec, pins and setup of the old one without `tdd` and the task id, and gets its own lease.
- **State.** It is `running` in a thread that is `limited`: the state every paused task already has, so the resume loop, a
  restart, the queue, the card, failover (CON-410) and the account switches need no new case. It stands before the queued tasks.
- **Swallowed messages** are kept on the paused (or waiting) task as `missed` and go into its next prompt. They are dropped when
  a turn of it ends without a limit.
- **Background tasks.** Claude starts such a turn by itself and the console has no text for it. The prompt says so; the note
  is in the session's history.
- **The owner's own message** is treated the same: the owner waits for its answer. In a stopped, cancelled, failed or
  closed thread it is not kept, and the owner sends it again.
- **Closed** is now kept on the thread (`closed`), because closing a done thread left no trace. A new start of the thread clears it.
