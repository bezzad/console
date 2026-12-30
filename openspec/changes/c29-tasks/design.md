# Design

Checked on 2026-12-30: `main` at 4179177, no open pull request; change number c29 and the IDs from CON-574 were free.
This file is the contract between the phases. The tests use exactly these names; change it here first, then the test, then the code.

## 1. What the approved design says, and what changed

The approved pictures and prototype are the look. These owner decisions win over them:

| Prototype | Now |
|---|---|
| The run sheet lets the owner pick a project | Run is off until the task is linked; the sheet only names the project (CON-582) |
| "I did it myself" | Not there: only a real run makes a task done (CON-588) |
| "Run again" on a done task | Only on a failed one; a done task is locked for ever (CON-586) |
| Project icon opens the run at once | It opens the project picker, and saves the link |

## 2. The store

One optional key `tasks` in the sealed store: an object by task id. `Store.Version` stays 1. `Migrate` keeps keys it does not know, so an older console keeps the tasks. Every change is one `Store.Update`; the check and the change are in the same call. The word "task" is already used inside `Threads`; the new class is `OwnerTasks` (`OwnerTasks.cs`, runs in `OwnerTasks.Runs.cs`).

```json
"tasks": {"w0123456789abcdef": {
  "rev": 7, "title": "Fix the login", "titled": true, "project": "work", "created": 1767052800.0, "updated": 1767052900.0, "archived": false,
  "next_n": 3,
  "entries": [{"id": "e…", "text": "…", "voice": false, "at": 0.0, "files": [{"id": "<16 hex of the upload>", "n": 1}]}],
  "prompt": {"text": "…", "at": 0.0, "use": true, "covers": ["e…"], "unread": [2]},
  "runs": [{"id": "r…", "press": "…", "state": "running", "project": "work", "sid": "<main session>", "at": 0.0, "started": 0.0, "ended": 0.0,
            "sent": true, "asked_end": false, "why": "", "ask": null, "result": null, "threads": [{"id": "<thread>", "title": "…", "sid": "…"}]}]
}}
```

Ids are made by the server from a safe random source: `w`, `r` + 16 hex. An entry's id is made by the page: `e` + 16 hex (it is what makes a repeated Send one entry). At most `task_runs_max` (10) runs are kept, the newest.

## 3. The endpoints

All on the console's own port, behind `Gate`; a POST also needs the origin and `X-CSRF`, as every other one. None is on the gateway's port. None is in `docs/CONSOLE-CONTRACT.md`: Dalan needs no change.

| Call | Body | Notes |
|---|---|---|
| `GET /api/tasks` | | `{tasks: [Summary], refresh, max}`; archived ones too, the page filters |
| `GET /api/task?id=` | | `{task: Task}` |
| `POST /api/tasks/entry` | `{task?, new?, entry, text, files: [id], voice?, title?, project?}` | No `task`: makes one; `new` (8 to 64 of `[A-Za-z0-9-]`) is the page's own name of the new task and makes a repeat the same task. No `rev`: two devices may both add |
| `POST /api/tasks/entry/edit` | `{task, rev, entry, text, files}` | |
| `POST /api/tasks/entry/remove` | `{task, rev, entry}` | The last entry may go: the task stays, `empty` |
| `POST /api/tasks/edit` | `{task, rev, title?, project?}` | `""` as title: from the text again; `""` as project: no project |
| `POST /api/tasks/rewrite` | `{task, rev}` | Answers at once with `rewriting: true` |
| `POST /api/tasks/rewrite/cancel` | `{task}` | |
| `POST /api/tasks/prompt` | `{task, rev, text?, use?}` | `use`: `true` or `false` (Restore); `text`: the owner's own edit |
| `POST /api/tasks/run` | `{task, rev, project, press, confirm: true}` | `press`: 8 to 64 of `[A-Za-z0-9-]`, made when the sheet opens |
| `POST /api/tasks/withdraw` | `{task, run}` | Only a queued run |
| `POST /api/tasks/archive` | `{task}` | Only done |
| `POST /api/tasks/remove` | `{task, rev}` | `{ok: true}`; a draft, a failed or an archived task |

Every other POST answers `{task: Task}`.

**Summary**: `id, rev, title, project (null when none), state, why, wait, ask, created, updated, archived, entry_count, file_count, rewritten (bool), rewriting (bool), rewrite_error, can_run: {ok, why}, search` (the text in lower case, at most `task_search_max` characters).
**Task**: Summary without `search`, and `entries`, `prompt`, `runs`. A file is `{id, n, name, size, kind, mime, link}`. A run is as in the store without `press`, `sent` and `asked_end`; its threads also have their `state` now. `result` is `{text, at, seconds, prs: [{url, state}]}`.

**Errors**: `{error: "<words>", code, task?}`.

| Status | `code` |
|---|---|
| 400 | `bad`, `too_big`, `too_many`, `bad_file`, `no_such_project`, `not_confirmed` |
| 404 | `no_task`, `no_entry` |
| 409 | `changed` (with `task`), `locked`, `rewriting`, `covered` (an entry whose prompt is in use), `no_project`, `project_gone`, `no_main`, `empty`, `other_project` (the request's project is not the task's), `running_before` (a thread of an older run works), `not_queued`, `not_done`, `not_archived` |

`rev` grows with what the owner changes (content, title, project, prompt, a finished rewrite, run, withdraw, archive). What a run does by itself never changes it.
A title of the console's own is the first line of the text, cut to `task_title_max`, else the first file's name. A file taken out of a task goes at once, unless a chat has it.
Removing a done task that is not archived is `not_archived`; every other change of it is `locked`. `ask` is the oldest open question.

The order of the checks is: exists, same press, locked, `rewriting`, `rev`, the rest. The page asks nothing twice: `can_run.why` has the same codes (`locked`, `rewriting`, `empty`, `no_project`, `project_gone`, `no_main`, `running_before`).

Settings (`Config.cs`, and `/api/settings` with these ranges):

| Setting | Default | Range | What |
|---|---|---|---|
| `tasks_max` | 500 | 1 to 10000 | tasks, archived ones too |
| `task_title_max` | 120 | 10 to 500 | characters of a title |
| `task_text_max` | 100000 | 100 to 1000000 | characters of a task's entries, and of its prompt |
| `task_files_max` | 30 | 1 to 200 | files of a task |
| `task_result_max` | 20000 | 100 to 200000 | characters of a result |
| `task_runs_max` | 10 | 1 to 100 | runs kept of a task |
| `task_search_max` | 2000 | 0 to 100000 | characters of a task's text in the list |
| `task_rewrite_timeout` | 180 | 5 to 3600 | seconds |
| `task_rewrite_file_kb` | 200 | 1 to 10000 | a bigger text file is not read |
| `tasks_refresh` | 3 | 1 to 3600 | seconds; the page reads the list again while Tasks shows |
| `task_rewrite_model` | "" | a model that is on | "": the router picks, as `auto` of the gateway |

## 4. The life of a task

```
open ──run──▶ queued ──sent──▶ running ◀──▶ question
 ▲              │                 │  └──────────┤
 └──withdraw────┘                 ▼             ▼
 (edit) failed ◀── anything but a real end     done ──archive──▶ archived
          └──run again──▶ queued
```

`state` is that of the newest run, `open` without one or after a withdraw. `wait` of a queued task: `{why: "tasks" | "main_busy" | "limit" | "account", ahead: n}`. `why` of a failed one: `interrupted`, `stopped`, `cancelled`, `reported` (the main session said it failed), `error`, `unclear`, `project_gone`. `ask`: `{text, where: "main" | "thread", sid, title}`.

**Sending.** When the main session is free and no earlier run of the project is open: bind the files to the main session, set `running` and `sent` in one `Store.Update` that checks `queued`, then `Chat.Tell`. A crash after the update means an unknown delivery: the run ends as `interrupted`, and is never sent again. A crash before it leaves a queued run that starts by itself. When the console knows that nothing was delivered (`NotSent`), the run goes back to `queued`.

**The message** starts with `[Console task] ` and has the run id, the title, the visible text, and for each file a line `File N (name):` followed by the line of `Files.AttachedLine`. It is plain text, not JSON. It tells the main session to hand the work to threads with `"run": "r…"` in their `[[console:thread]]` line, and to end with a line of its own:

```
[[console:task]] {"run": "r0123456789abcdef", "state": "done", "text": "what was done"}
```

`state` is `done`, `failed` or `question`. The marker is taken out of the shown text. It counts only from the run's own main session (also after it was carried to a new id) and with the id of the task's open run. In the chat the message shows as a bubble with a small mark "From Tasks · title" that opens the task.

**Threads.** A hand with `run` is linked when it comes from the run's main session; one without it only when it is made in the turn that starts the run. A replacement (`Title (2)`, CON-324) takes the place of the one before it. Each change of a thread's task calls one hook, `OwnerTasks.ThreadChanged(id)`.

**The end**, judged after each turn of the main session and each change of a linked thread, off the chat's lock:

1. The main session or a linked thread asks, or waits for a permission: `question`. Its next turn or the answer: `running`.
2. `done` from the main session, at least one linked thread, and the last task of each is `done`: `done`. A `done` that is said while a linked thread is at work is dropped, so only one said after it counts.
3. `done` otherwise: ask once with the reason (`asked_end`; a `[Console task] ` message with the run id, never with the task's words again); the second time: `failed`, `unclear`.
4. `failed` from the main session: `failed`, `reported`.
5. A linked thread works, waits for a place, a limit or CI, or the main session answers, or is limited: still `running`.
6. The owner stopped the main turn, or its chat was closed, and nothing of 5: `failed`, `stopped`. The turn ended with an engine error: `failed`, `error`. Every linked thread was cancelled: `failed`, `cancelled`.
7. Nothing of these: ask once, then `failed`, `unclear`.

After a restart: `queued` waits on; `running` and `question` go through 1 to 7 with what `Threads.Recover` left; with nothing at work they are `failed`, `interrupted`. News for a run that is over changes nothing; only when its own thread is continued by the owner, and the task has no newer run and was not edited, is that run `running` again.

## 5. Rewrite

`TextOnly` as the gateway uses it, with the same proof that no tool is there, in memory only: no session in the list, no transcript the Sessions page shows. The prompt has the entries' visible text as plain text, the owner's own words marked as data, and the files numbered. Photos go as the engine's own image input. The answer is the prompt; it names files as `[[file:N]]`. The console drops numbers the task has not and adds the missing ones at the end. A rewrite counts as work for a waiting update (CON-67, CON-134). `rewrite_error` is `limit`, `signed_out`, `text_only`, `timeout` or `failed`, in memory, gone with the next change. A file that was not read is in `prompt.unread`; the page says so.

A second rewrite reads the prompt and the entries after it, and covers all of them. Restore sets `use: false` and keeps the prompt, so it can be used again until an entry it covers changes; then it goes.

## 6. The page

New script `web/tasks.js`. The composer, uploads and dictation are the chat's own helpers with the box as a parameter, not copies. Icons `tasks`, `bolt`, `sparkle`, `undo`.

| Part | Selector |
|---|---|
| Tab | `nav.tabs [data-view="tasks"]`, third of five |
| List | `#view-tasks`, `#task-search`, `#task-filters .segment[data-filter="all|open|running|done|archived"]`, `#tasks`, `.task-group[data-group="needs|running|open|done"]`, `.task-item[data-task][data-state]` (a row, not a button), `.task-open` (the button with the title), `.task-state` (icon and word), `.task-check` (only done), `.task-bolt`, `.tasks-none`, `#btn-new-task` |
| A task | `#view-task`, `#btn-task-back`, `#task-title`, `#task-project` (the picker button), `.task-entry[data-entry]`, `.task-entry .files`, `.task-prompt`, `#task-original`, `#task-restore`, `#btn-rewrite`, `#btn-rewrite-cancel`, `#btn-run`, `#task-why` (why Run is off, `aria-describedby` of it), `#btn-withdraw`, `#btn-task-archive`, `#btn-task-remove`, `.task-run[data-run][data-state]`, `.task-result`, `.task-go-main`, `.task-go-thread[data-sid]`, `#task-live` (`role="status"`) |
| Its box | `#task-composer`, `#task-input`, `#task-file`, `#task-attach .tile`, `#btn-task-attach`, `#btn-task-mic`, `#btn-task-send` |
| Project picker | `dialog.modal.task-projects`, a `[data-project]` button for each, `[data-project=""]` for none |
| Run sheet | `dialog.modal.task-sheet`, `#run-ok`, `#run-cancel`; `press` is made when the sheet opens and stays the same until it closes |

`#btn-run` and `.task-bolt` use `aria-disabled="true"` when off, so they can have the focus and say why; a press then only shows the reason. On a done or running task the box, Rewrite and Run are not there.

Groups: `needs` has failed and question, `running` has queued and running, `open` and `done` their own. Filters: `open` has open and failed, `running` has queued, running and question; `archived` is the only one that shows archived tasks.

Words (en / fa): Tasks / کارها; New task / کار جدید; Needs you / نیاز به شما; To do / پیش‌رو; Running / در اجرا; Done / تمام‌شده; Archived / بایگانی; states Has a question / سؤال دارد, Running / در حال اجرا, Queued / در صف, Did not finish / ناتمام ماند, Done / تمام شد; Write the task… / کار را بنویسید…; Add to this task… / به این کار اضافه کنید…; Rewrite with AI / بازنویسی با هوش مصنوعی; Run in {p} / اجرا در {p}; Run again / اجرای دوباره; Run this task? / این کار اجرا شود؟; Your original text / متن اصلی; Restore / برگرداندن; Take it out / بیرون آوردن از صف; Link a project first / اول یک پروژه وصل کنید; Keep your next tasks here / کارهای بعدی را اینجا نگه دارید.

The box that is not sent is kept in `localStorage` as `ac.task.draft.<task or new>`: only the text and the ids of files that are up.

## 7. Safety

- The gate, the origin and the CSRF token are the ones of every endpoint; the tests try each door.
- The words of a task are the owner's. The rewrite has no tool, so a sentence inside a file can change a text at most, and the owner reads it before a run.
- The run uses the project's own permission mode and allowed folders; a task gives no new right.
- The marker of the main session can only end its own open run.
- The audit log has the action and the id.

## 8. Rules and tests

"server" is `tests/console/tasks_test.py` (the real program, fake engines), "page" is `tests/browser/consoleTasks.spec.ts`.

| Rule | Tests |
|---|---|
| CON-154, CON-574 | page: five places, routes, Back; `console.spec.ts` |
| CON-575 | server: kill and restart, title from the text, unknown key kept |
| CON-576 | server: no engine, no session, the same entry twice |
| CON-577, CON-381 | server: prune, foreign file, limit, removal |
| CON-578 | server: link, unlink, unknown, rename, removed |
| CON-579 | server: two devices at once, each limit |
| CON-580, CON-581 | server: what the engine got, no tool, limit, cancel, restart, references, restore |
| CON-582 | server: no project, other project, no `confirm`, no main session, empty; page: sheet, button off |
| CON-583 | server: eight at once, the same press, kill |
| CON-584 | server: two tasks, order, withdraw, restart |
| CON-585 | server: text, file, thread, unrelated thread |
| CON-586 | server: each endpoint in each locked state; page: read-only |
| CON-587 | server: question of the main session and of a thread |
| CON-588 | server: done, too early, while a thread works, no thread, other marker |
| CON-589 | server: kill, stop, failed thread, engine error, run again |
| CON-590 | server: result after restart; page: links |
| CON-591 | server: archive, remove, chats stay |
| CON-592, CON-593, CON-595 | page: both languages, 320, 390 and 1280 px, keyboard, names, dictation, failed Send |
| CON-594 | server: each endpoint without cookie, origin, token, and on the gateway's port; audit |

The fake main session: `fake-claude` plays `plays/main-<session>.json`, a list of turns (`on`, `say`, `wait`, `error`); `RUN` in `say` is the run id it last got. `test_the_fake_main_session_plays_its_turns` proves this fake without any task code: it is green from the start.

## 9. Test evidence

The red run: https://github.com/bezzad/console/actions/runs/52753038438 (commit a7d74b7, no code of the feature).

| Job | Tests | Expected | Actual |
|---|---|---|---|
| console (linux-x64) | 27 of the 28 rule tests of `tasks_test.py` | `200` from `POST /api/tasks/entry` | `404 {"error": "not found"}` |
| console (linux-x64) | `test_the_same_send_twice_is_one_entry` | six times `200` | six times `404` |
| Page and browser tests (3/3) | CON-154 CON-574, `consoleTasks.spec.ts` | 5 `nav.tabs > button` | 4 |
| Page and browser tests (3/3) | CON-592 CON-595, the list | 4 `#tasks .task-group` | 0 |
| Page and browser tests (3/3) | the other tests of `consoleTasks.spec.ts` (34 red with the two rows above) | the part of the page (`.tasks-none`, `#btn-run`, `#btn-rewrite`, `.task-run`, `#task-input`, `.task-open`) | not found |
| Page and browser tests (1/3) | CON-154, `console.spec.ts`, en and fa | 5 `nav.tabs > button` | 4 |
| Page and browser tests (1/3) | CON-127 CON-592, `alignment.spec.ts`, en and fa, 375 and 1280 | 5 `#tasks .task-item` | 0 |

Everything else was green in that run: the .NET tests, the seven Python suites before the tasks, the big suite (240 tests, with the changed fakes) and the other 663 browser tests of the two red shards.

Corrected after that run, no rule changed:
- `test_the_fake_main_session_plays_its_turns` was red for a fault of the test: all tests had one session id, and an engine of a test before still held it. Each test has its own id now. Its green result is in the pull request.
- Five browser tests ended by the 30 seconds of a click or a focus. They look for the part first now, so they fail with an assertion.

A red test stops at its first missing part: the steps after it have not run against real code. When a later step disagrees with the rule, the rule wins: correct the test in the same commit and say why. Never make an assertion weaker to get a green.
