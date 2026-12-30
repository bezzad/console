# Design

Checked on 2026-12-31: `main` at 88396e2, no open pull request; change number c30 and the IDs from CON-596 were free.
This file is the contract. What it does not name is as in `archive/2026-12-30-c29-tasks/design.md`: how a run is sent, judged and ended, the settings, the safety.

## 1. The store

`Store.Version` stays 1. A task is still in `tasks`, and its words and files are still in `entries`, so the console before starts on this store and finds them. New: there is one entry, and it is the description.

| Key | What |
|---|---|
| `entries` | one entry: `text` is the description, `files` all files |
| `status` | `todo`, `doing` or `done`, set by the owner; not there: it follows the runs |
| `before` | the earlier descriptions, the newest last; together at most `task_text_max` characters, the oldest go first and the last one always stays |
| `ai` | the description is an unchanged answer of the AI |
| `run.was` | the status before that run |

A task of c29 is read as one description and written in the new way by its first change: a look changes nothing.
The description is the ready prompt when it is in use, with the entries it does not cover after it, else all entries; one empty line between two. An own title (`titled`) leaves the words alone. For a title the console made, the first line goes only when it is equal to the title. An unused prompt goes to `before`; the notes behind a used one too.

## 2. The endpoints

As before, behind `Gate`, the origin and `X-CSRF`.

| Call | Body | Notes |
|---|---|---|
| `GET /api/tasks` | | `{tasks: [Summary], refresh, max}` |
| `GET /api/task?id=` | | `{task: Task}` |
| `POST /api/tasks/add` | `{new, title, text, files, project?, status?}` | the same `new` gives the same task, unchanged |
| `POST /api/tasks/edit` | `{task, rev, title?, text?, files?, project?, status?}` | only what is named changes; `""` as project: none |
| `POST /api/tasks/undo` | `{task, rev}` | the earlier description; the one it replaces is kept too |
| `rewrite`, `rewrite/cancel`, `run`, `withdraw`, `archive`, `remove` | as before | `remove`: every task that is not at work |

Gone: `entry`, `entry/edit`, `entry/remove`, `prompt`.

**Summary**: `id, rev, title, project, status, state, why, wait, ask, created, updated, archived, file_count, rewriting, rewrite_error, can_run: {ok, why}, search` (title and description, lower case, cut).
**Task**: Summary without `search`, and `text`, `files`, `previous` (there is an earlier description), `runs`.

`status` is the owner's word; `state` is what the runs say: `open`, `queued`, `running`, `question`, `failed`, `done`. At work (`queued`, `running`, `question`) the status is `doing`. A status set by hand ends the word of an older run: `state` is `open` again, and the run stays in `runs`.

New codes: 400 `no_title`; 409 `done` (a run of a done task), `no_previous`. Gone: `no_entry`, `covered`, `not_archived`; `empty` is only for a rewrite of nothing.

## 3. The page

| Part | Selector |
|---|---|
| List | `.task-group[data-group="open|done"]`, `.task-item[data-task][data-status][data-state]`, `.task-check` (`role="checkbox"`, `aria-checked`, `aria-disabled` at work), `.task-open`, `.task-state`; filters `all`, `todo`, `doing`, `done`, `archived` |
| A task | `#task-title`, `#task-status [data-status]` (`role="radio"`), `#task-text`, `#btn-task-mic`, `#task-saved`, `#task-now` (a run at work), `#task-conflict` with `#task-mine` and `#task-other` |
| Lower | `#task-files .task-file`, `.task-file-drop`, `#btn-task-attach`, `#task-project`, `#btn-rewrite`, `#btn-rewrite-cancel`, `#btn-undo`, `#btn-run`, `#task-why`, `#task-runs` (runs that are over) |
| New | `#btn-task-add`, `#task-need` (`role="alert"`) |

Saving: a change goes into the device's copy at once (`ac.task.draft.<task or new>`, the key of c29) and to the console when its field is left, when the page is left, and with each reading of the list (`tasks_refresh`), so there is no new time. `changed` sends it again on top of the new `rev`, but a description only when the console still has the one it was typed on; else the page asks. An unsent note of c29's message box is put at the end of the description.

A row that is ticked keeps its place until the list is opened again, so the finger never hits another task.

## 4. Old tests that changed

The owner rejected the behaviour they proved. Each changed with its rule:

| c29 test | Why |
|---|---|
| the title from the text (CON-575) | the title is the owner's, and is never copied |
| entries: add, edit, remove, the same Send twice (CON-576) | there are no notes; now `add` and `edit`, and the same Add twice |
| the ready prompt beside the text, `[[file:N]]` added at its end, "not read" (CON-580, CON-581) | a rewrite changes the description; files are listed on the page and always go with a run |
| a done task is locked and stays so, only an archived one is removed (CON-586, CON-591) | the owner changes and removes every task that is not at work |
| four groups, the lightning, Archive in a row (CON-592) | a todo list |
| the chat's message box, the note's menu, its place over the phone keyboard (CON-593) | a title and a description; the test of the keyboard is now about them |

Runs, queue, lock at work, done of a run, results and every door (CON-582 to CON-590, CON-594) keep their tests with the new way to make a task.

## 5. Rules and tests

"server" is `tests/console/tasks_test.py`, "page" is `tests/browser/consoleTasks.spec.ts`; `OwnerTaskRulesTests.cs` has the joining of old notes (CON-597).

| Rule | Tests |
|---|---|
| CON-575, 576, 577, 579 | server: kill, title needed, same Add twice, files, two devices, limits |
| CON-580, 581 | server: what the engine got, failure, undo; page: rewrite, cancel, previous text |
| CON-582, 585, 586, 588 | server and page: run |
| CON-591, 596, 597 | server: archive, each status both ways, two devices at once, after a cut run, a store of c29 |
| CON-592, 593, 598 | page: the way of a person on a phone and a computer, both languages; tick, status, reload, no connection, two devices |

## 6. Test evidence

The rules and the tests alone, on the code of c29: [run 52845942676](https://github.com/bezzad/console/actions/runs/52845942676).

| Test | Expected | Received |
|---|---|---|
| page, "the list is a todo list" (CON-592) | the done task last: `6 5 4 3 2 1 9 7` | a done task in the middle, by the state of a run: `6 5 4 3 9 2 1 7` |
| page, "a person keeps a todo list" (CON-575, CON-593) | New task: the title has the focus | `inactive`: the message box has it |
| page, "a tick is at once" (CON-596) | no Archive filter while nothing is archived | 1 |
| page, "an edit saves by itself" (CON-598) | the description field holds "The words of One" | there is no such field |

54 page tests of the tasks failed so, 269 others passed. The .NET test of the joined notes could not be built there: its function is new.
