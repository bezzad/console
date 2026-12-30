# Proposal

## Why

The owner has ideas for work at any moment, but the console only has chats: writing one down starts an AI at once, or it is lost in another app. A list of tasks keeps the work, lets it grow, and gives it to a project when the owner says so.

## What Changes

- A fifth place in the middle of the navigation: **Tasks / کارها**, a list of tasks and a page for each one.
- A task has a title and entries (text, dictated words, photos, files), written with the chat's own message box. Adding runs no AI.
- "Rewrite with AI" makes one clear, editable prompt of the whole task. The owner's own text stays and can come back. It never runs the task.
- "Run" gives the task to the main session of its project, which works through threads. It needs a project that is already linked and a confirmation.
- The console follows the run: queued, running, has a question, did not finish, done. Only a real end is done. A running or done task is locked on the server.
- A done task stays in the list until the owner archives it.

## Capabilities

### New Capabilities

None: the rules join `console`.

### Modified Capabilities

- `console`: adds CON-574 to CON-595; changes CON-154 (five places) and CON-381 (a task's files are not cleaned up).

## Impact

- New: one optional key `tasks` in the store (no new store version), one C# file for the tasks and one for their runs, `GET /api/tasks`, `GET /api/task`, `POST /api/tasks/*`, one page script.
- Touched: `Chat.cs` (one marker, one hook at the end of a main turn), `Threads.cs` (a `run` field, one hook when a thread's task changes), `Files.cs` (prune), `ProjectRename`, the page's composer, dictation and navigation.
- Unchanged: the AI Gateway, `docs/CONSOLE-CONTRACT.md`, chats, threads and archives that no task uses.
