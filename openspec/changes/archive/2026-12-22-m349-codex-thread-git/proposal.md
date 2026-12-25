# m349: A Codex thread works with git and hands over its files

## Why
The owner (2026-12-22): a Codex thread could not push its branch or open a pull request, though Claude threads in the same
folder can, and the console then refused the patch it left ("the upload belongs to a different chat").

- Codex ran with `-s workspace-write`: no network, and every `.git` read-only, also when added with `--add-dir`. With the
  network on, git over ssh still fails in its sandbox ("Bad owner or permissions" on the system's ssh files).
- The thread wrote its patch in the console's files folder, one of the few it could write. The console took any file there
  for an upload of another chat. A file in the thread's own worktree (often in `/tmp`) was refused too, and the main session
  could not read what a thread gave. A stored file's path in a task was cut to its name before the thread got it.

## What changes
- CON-422: a Codex thread starts with a permission profile: workspace-write, the network and the git folders of its project,
  without the console's folder and the sign-in files. Other Codex chats are unchanged. No new setting: `codex_sandbox` other
  than `workspace-write` turns it off.
- CON-423: a thread's file reaches the owner and its main session: from the project's worktrees and from the files folder,
  with a working copy for the main session.
- CON-383 (changed): the allowed places. Secrets, symlink escapes and other projects' chats stay refused.
