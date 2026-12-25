# m280: A plugin's own buttons and switches; auto reindex after threads

## Why
The owner: plugins need their own actions. Codebase Memory on a project should have a Reindex button, and the console
should index a project again by itself once its threads are done, with a switch to turn that off. The project's own
settings should lead to its plugins, with the same ask before turning one off.

## What changes
- CON-268: a project tool may have its own buttons (`actions`, each with its job) on its card in Settings › Plugins.
  Codebase Memory, on for the project, has Reindex: one `index_repository` run per folder, never two at once for a
  project; a failure is one line on the card.
- CON-269: a project tool may have its own switches (`options`). Codebase Memory has "Auto reindex after threads
  finish", on by default, kept per project (`reindex_auto_off`). The CON-115 run waits until no thread of the project
  works, and is skipped when the switch is off.
- CON-270: the plugins row of a project in Settings › Projects turns a plugin off only after the same ask as the
  Plugins page (CON-267), and has a "Manage plugins" button that opens Settings › Plugins on that project.

New setting: `reindex_auto_off` (list of project names, default empty). A project rename keeps it and `reindex_off`.
