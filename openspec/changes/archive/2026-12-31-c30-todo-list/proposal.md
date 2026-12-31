# Proposal

## Why

The owner tried the Tasks tab of v2.259.0 and rejects it: it is built like a chat, not like a todo list. The circle of a row looks like a check box but opens the task. A new task shows its words twice, as the title and as a note. A task is a list of notes and has no description. Its state cannot be changed by hand.

## What Changes

- **The list**: one row per task: a real check box and the title. The circle ticks the task done, or to do again, at once and never opens it. The rest of the row opens it. Small grey details only when there are any.
- **A task** is one title, one description and one status: To do, In progress, Done. The owner changes the status at any time, also back from Done. A done task can be edited.
- **New task**: the same page, empty, with one button Add. The title is needed, the description is not, and the title is never copied into it.
- Edits save by themselves, with a sign, and nothing typed is lost.
- Files, project, Rewrite with AI and Run stand lower on the page. A rewrite changes the description itself and can be undone. Only while a run is at work the task cannot be changed.
- **Removed**: the notes of a task, the message box "Add to this task", the ready prompt beside the text, the groups of the list and the lightning on a row.
- Older tasks open with all their words, joined in their order, and all their files. The store's version stays.

## Capabilities

### New Capabilities

None: the rules join `console`.

### Modified Capabilities

- `console`: adds CON-596 to CON-598; changes CON-575 to CON-577, CON-579 to CON-582, CON-585, CON-586, CON-588 and CON-591 to CON-593.

## Impact

- `OwnerTasks*.cs`, `web/tasks.js`, the page's HTML, CSS and words. Fewer endpoints: `add`, `edit` and `undo` in place of `entry`, `entry/edit`, `entry/remove` and `prompt`.
- Unchanged: the AI Gateway, `docs/CONSOLE-CONTRACT.md`, the settings, how a run is sent and judged.
